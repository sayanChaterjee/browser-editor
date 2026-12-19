import { Request, Response, NextFunction } from 'express';
import logger from '../config/logger';
import { errorBody, getCorrelationId, getOrigin, OUR_FAULT } from '@ceditor/common';
import { config } from '../config';

/**
 * Normalize origin for CORS header setting
 */
function normalizeOrigin(origin: string): string {
  if (!origin) return '';
  return origin.replace(/\/$/, '').toLowerCase();
}

/**
 * Check if origin is allowed
 */
function isAllowedOrigin(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin) return false;

  const normalized = normalizeOrigin(origin);
  return allowedOrigins.some((allowed) => normalizeOrigin(allowed) === normalized);
}

/**
 * Global error handler middleware
 * Ensures CORS headers are included even on errors
 * Formats error responses consistently
 */
export function errorHandler(err: Error & { status?: number; statusCode?: number }, req: Request, res: Response, _next: NextFunction) {
  // Get origin from request context or  headers
  const origin = getOrigin() || (req.headers.origin as string);
  const allowedOrigins = config.ALLOWED_ORIGINS.split(',').map((o) => o.trim());

  // Always set CORS headers on error responses
  if (origin && isAllowedOrigin(origin, allowedOrigins)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }

  // Log the error with context
  logger.error(`Error occurred: ${err.message}`, {
    stack: err.stack,
    url: req.url,
    method: req.method,
  });

  // Determine status code
  const statusCode = err.statusCode || err.status || 500;

  // A refusal says why; our own failures stay in the log
  const body = statusCode < 500 ? errorBody(statusCode, err.message) : errorBody(statusCode, OUR_FAULT, { requestId: getCorrelationId() });
  res.status(statusCode).json({ error: statusCode < 500 ? err.name : 'Error', ...body });
}
