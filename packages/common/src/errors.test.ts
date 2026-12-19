import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AddressInfo } from 'net';
import express from 'express';
import { z } from 'zod';
import { errorHandler, HttpError } from './errors';
import { createLogger } from './logger';
import { correlationMiddleware } from './middleware';

const logged: string[] = [];
const logger = createLogger('test', 'error');
logger.error = ((message: string) => void logged.push(message)) as unknown as typeof logger.error;

async function answerTo(fail: () => unknown, init?: RequestInit) {
  const app = express();
  app.use(correlationMiddleware);
  app.use(express.json({ limit: 100 }));
  app.all('/', async () => {
    throw fail();
  });
  app.use(errorHandler(logger));
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-correlation-id': 'abc-123' },
    });
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
}
const problem = (schema: z.ZodTypeAny, value: unknown) => () => schema.safeParse(value).error;

test('a refusal says why', async () => {
  assert.deepEqual(await answerTo(() => new HttpError(409, 'This contest has ended')), {
    status: 409,
    body: { message: 'This contest has ended', code: 'CONFLICT' },
  });
});

test('an invalid body says what is wrong first, and lists everything', async () => {
  const schema = z.object({ title: z.string().min(1, 'Title is required'), size: z.number() });
  const custom = await answerTo(problem(schema, { title: '', size: 'x' }));
  assert.deepEqual([custom.status, custom.body.message, custom.body.code], [400, 'Title is required', 'VALIDATION_ERROR']);
  assert.equal(custom.body.errors.length, 2);
  const generic = await answerTo(problem(schema, { title: 'a' }));
  assert.equal(generic.body.message, 'size: Required', "zod's own wording gets the field's name");
});

test('an id that cannot exist is not found', async () => {
  const cast = Object.assign(new Error('Cast to ObjectId failed'), { name: 'CastError', kind: 'ObjectId' });
  assert.deepEqual(await answerTo(() => cast), { status: 404, body: { message: 'Not found', code: 'NOT_FOUND' } });
});

test('a body that is too big or not JSON says so', async () => {
  const big = await answerTo(() => null, { method: 'POST', body: JSON.stringify('x'.repeat(200)) });
  assert.deepEqual([big.status, big.body.code], [413, 'TOO_LARGE']);
  const broken = await answerTo(() => null, { method: 'POST', body: '{' });
  assert.deepEqual([broken.status, broken.body.message], [400, "The request isn't valid JSON"]);
});

test('our own failure stays in the logs, under the ID the user gets', async () => {
  const { status, body } = await answerTo(() => new Error('connect ECONNREFUSED mongodb://db.internal'));
  assert.equal(status, 500);
  assert.deepEqual(body, {
    message: 'Something went wrong on our side. Please try again.',
    code: 'INTERNAL_ERROR',
    requestId: 'abc-123',
  });
  assert.match(logged.at(-1)!, /abc-123.*ECONNREFUSED/s);
});
