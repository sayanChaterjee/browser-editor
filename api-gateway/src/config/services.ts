import { Application, NextFunction, Request, Response } from 'express';
import { createProxyMiddleware, Options } from 'http-proxy-middleware';
import { Socket } from 'net';
import CircuitBreaker from 'opossum';
import { config } from './index';
import logger from './logger';
import { errorBody, LEGACY_USER_HEADERS, USER_TOKEN_HEADER } from '@ceditor/common';
import { ServiceConfig } from '../types/index';
import { userTokenFor } from './userToken';

const BREAKER_RESET_MS = 10_000;
const UNAVAILABLE = 'This part of the app is not available right now. Please try again in a moment.';

class ServiceProxy {
  private static readonly serviceConfigs: ServiceConfig[] = [
    {
      path: '/api/auth',
      url: config.IDENTITY_SERVICE_URL,
      // Proxy strips '/api/auth' from the request, leaving the rest
      // We need to add '/api/auth' back for the auth service
      // Example: /api/auth/sign-in/google -> /sign-in/google (stripped) -> /api/auth/sign-in/google (rewritten)
      pathRewrite: { '^/': '/api/auth/' },
      name: 'identity-service',
      timeout: 60000,
    },
    {
      path: '/api/v1/user',
      url: config.IDENTITY_SERVICE_URL,
      // app.use strips '/api/v1/user'; identity-service serves these under /users
      pathRewrite: { '^/': '/users/' },
      name: 'identity-service-users',
      audience: 'identity-service',
      timeout: 60000,
    },
    {
      path: '/api/v1/code',
      url: config.CODE_SERVICE_URL || 'http://localhost:3003',
      pathRewrite: { '^/api/v1/code': '' },
      name: 'code-service',
      timeout: 60000,
    },
    {
      path: '/api/v1/contest',
      url: config.CONTEST_SERVICE_URL,
      // Proxy uses app.use which strips '/api/v1/contest', so req.url is '/'
      pathRewrite: { '^/': '/contest/' },
      name: 'contest-service',
      timeout: 60000,
    },
  ];

  // Map to store circuit breakers for each service
  private static breakers: Map<string, CircuitBreaker> = new Map();

  private static createProxyOptions(service: ServiceConfig): Options<Request, Response> {
    return {
      target: service.url,
      changeOrigin: true,
      pathRewrite: service.pathRewrite,
      timeout: service.timeout || config.DEFAULT_TIMEOUT,
      logger: logger,
      // CRITICAL: Preserve cookies for auth
      cookieDomainRewrite: false,
      preserveHeaderKeyCase: true,
      on: {
        error: ServiceProxy.handleProxyError,
        proxyReq: (proxyReq, req) => {
          // 1. Header Hydration: Strip Authorization, attach the user token and correlation ID
          proxyReq.removeHeader('Authorization');

          // Debug logging for auth service
          if (service.name === 'identity-service') {
            logger.info(`Auth proxy: ${req.method} ${req.url} -> ${proxyReq.path}`);
          }

          // The user goes only as a token signed for this service; any identity headers
          // copied from the incoming request are dropped
          for (const header of [...LEGACY_USER_HEADERS, USER_TOKEN_HEADER]) proxyReq.removeHeader(header);
          if (req.user) {
            proxyReq.setHeader(USER_TOKEN_HEADER, userTokenFor(req.user, service.audience ?? service.name));
          }
          if (req.headers['x-correlation-id']) {
            proxyReq.setHeader('x-correlation-id', req.headers['x-correlation-id']);
          }

          // Forward internal security secret
          const internalSecret = config.INTERNAL_GATEWAY_SECRET;
          if (internalSecret) {
            proxyReq.setHeader('x-internal-secret', internalSecret);
          }

          // Better Auth's own rate limits count by this address (identity-service trusts it only
          // next to the internal secret); without it every user would share one count
          if (service.name === 'identity-service' && req.clientIp) {
            proxyReq.setHeader('x-client-ip', req.clientIp);
          }

          // Forward cookies from client to auth service
          if (req.headers.cookie) {
            proxyReq.setHeader('cookie', req.headers.cookie);
          }
        },
        proxyRes: (proxyRes, _req, res) => {
          // Already answered (the breaker gave up waiting): nothing left to add headers to
          if (res.headersSent) return;
          // CRITICAL: Forward Set-Cookie headers from auth service to client
          // This is essential for OAuth session cookies to work
          const setCookieHeaders = proxyRes.headers['set-cookie'];
          if (setCookieHeaders) {
            res.setHeader('set-cookie', setCookieHeaders);
          }
        },
      },
    };
  }

  private static handleProxyError(err: Error, req: Request, res: Response | Socket): void {
    logger.error(`Proxy error for ${req.path}:`, err);
    // A bare socket is a WebSocket upgrade, which the services don't offer
    if (res instanceof Socket) return void res.destroy();
    // Tells the circuit breaker this request failed, although it gets a (503) response
    res.locals.upstreamError = err;

    // The service broke off mid-response: cut ours too, so it isn't taken for complete
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.status(503).json({
      ...errorBody(503, UNAVAILABLE),
      status: 503,
      timestamp: new Date().toISOString(),
    });
  }

  public static setupProxy(app: Application): void {
    ServiceProxy.serviceConfigs.forEach((service) => {
      const proxyOptions = ServiceProxy.createProxyOptions(service);
      const proxyMiddleware = createProxyMiddleware(proxyOptions);

      // 2. Circuit Breaker Integration
      const breaker = new CircuitBreaker(
        (req: Request, res: Response, _next: NextFunction) => {
          return new Promise((resolve, reject) => {
            const onEnd = () => {
              cleanup();
              // handleProxyError has answered already, but the breaker has to count the failure
              if (res.locals.upstreamError) reject(res.locals.upstreamError);
              else resolve(true);
            };

            const onError = (err: Error) => {
              cleanup();
              reject(err);
            };

            const cleanup = () => {
              res.removeListener('finish', onEnd);
              res.removeListener('close', onEnd);
              res.removeListener('error', onError);
            };

            res.on('finish', onEnd);
            res.on('close', onEnd);
            res.on('error', onError);

            proxyMiddleware(req, res, (err) => {
              if (err) {
                onError(err);
              }
            });
          });
        },
        {
          timeout: service.timeout || 5000,
          errorThresholdPercentage: 50,
          // A single failed request isn't an outage: at least this many in 10 s before it opens
          volumeThreshold: 10,
          // How long requests fail fast before one is let through to try the service again
          resetTimeout: BREAKER_RESET_MS,
        },
      );

      breaker.fallback((req: Request, res: Response) => {
        // Runs after every failure; handleProxyError has usually answered already
        if (res.headersSent) return;
        logger.warn(`${service.name} timed out or its circuit breaker is open; answering 503`);

        // Always an error: a save that didn't happen must not look like one that did
        return res
          .status(503)
          .set('Retry-After', String(BREAKER_RESET_MS / 1000))
          .json({
            ...errorBody(503, UNAVAILABLE),
            status: 503,
          });
      });

      this.breakers.set(service.name, breaker);

      // Wrapper middleware to use the breaker
      app.use(service.path, (req, res, next) => {
        breaker.fire(req, res, next).catch((err) => {
          if (!res.headersSent) {
            ServiceProxy.handleProxyError(err, req, res);
          }
        });
      });

      logger.info(`Configured proxy for ${service.name} at ${service.path} with Circuit Breaker`);
    });
  }
}

export const proxyServices = (app: Application): void => {
  ServiceProxy.setupProxy(app);
};
