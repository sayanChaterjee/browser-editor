import { Request, Response, NextFunction } from 'express';
import type { ZodIssue } from 'zod';
import { getCorrelationId } from './context';
import type { Logger } from './logger';

/**
 * Every error the API answers with has this shape. `message` is for the person using the app: the
 * reason, when it is something they can act on. Our own failures only say so, with the
 * `requestId` that finds the real reason in the logs.
 */
export interface ErrorBody {
  message: string;
  /** Stable, for code: the message may be reworded */
  code: string;
  /** What is wrong with the request's body, field by field */
  errors?: ZodIssue[];
  /** On 5xx: the correlation ID in the logs */
  requestId?: string;
}

const CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'TOO_LARGE',
  429: 'RATE_LIMITED',
  503: 'UNAVAILABLE',
};
const codeFor = (status: number) => CODES[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST');

export const OUR_FAULT = 'Something went wrong on our side. Please try again.';

export const errorBody = (status: number, message: string, more: Partial<ErrorBody> = {}): ErrorBody => ({
  message,
  code: codeFor(status),
  ...more,
});

/** Thrown to refuse a request: its message is shown to the user. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly more: Partial<ErrorBody> = {},
  ) {
    super(message);
  }
}

// By name: every workspace may load its own copy of zod, so instanceof isn't reliable
const zodIssues = (err: unknown): ZodIssue[] | undefined =>
  err instanceof Error && err.name === 'ZodError' ? (err as Error & { issues: ZodIssue[] }).issues : undefined;

// zod's own wording ("Required", "Expected string, ...") doesn't say which field it is about
const GENERIC = /^(Required|Expected|Invalid|Unrecognized|String must|Number must|Array must)/;
const reasonOf = ({ path, message }: ZodIssue) => (GENERIC.test(message) && path.length ? `${path.join('.')}: ${message}` : message);

/** A body that doesn't match its schema; the first problem is the message. */
export const invalidBody = (issues: ZodIssue[], status = 400) =>
  new HttpError(status, reasonOf(issues[0]), { code: status === 413 ? 'TOO_LARGE' : 'VALIDATION_ERROR', errors: issues });

function refusal(err: unknown): HttpError | undefined {
  if (err instanceof HttpError) return err;
  const issues = zodIssues(err);
  if (issues) return invalidBody(issues);
  // express.json()
  const { type, name, kind } = (err ?? {}) as { type?: string; name?: string; kind?: string };
  if (type === 'entity.too.large') return new HttpError(413, 'That is too much to send at once');
  if (type === 'entity.parse.failed') return new HttpError(400, "The request isn't valid JSON");
  // Mongoose, for an id in the path that can't be one
  if (name === 'CastError' && kind === 'ObjectId') return new HttpError(404, 'Not found');
  return undefined;
}

/** The services' last middleware: turns whatever a route threw into an ErrorBody. */
export const errorHandler = (logger: Logger) => (err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);
  const where = `${req.method} ${req.originalUrl}`;
  const refused = refusal(err);
  if (refused) {
    logger.info(`${where} refused (${refused.status}): ${refused.message}`);
    return void res.status(refused.status).json(errorBody(refused.status, refused.message, refused.more));
  }
  const requestId = getCorrelationId() ?? (req.headers['x-correlation-id'] as string | undefined);
  logger.error(`${where} failed [${requestId}]: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
  res.status(500).json(errorBody(500, OUR_FAULT, { requestId }));
};
