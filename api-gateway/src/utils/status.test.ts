import { PORTS } from '../test/env';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { forgetStatus, serviceStatus } from './status';
import { listen } from '../test/http';

// Fake services: identity is ready, code still connecting to its database, contest hangs as a
// sleeping Render service does while it wakes
const readyChecks: Record<string, number> = {};
const servers: Awaited<ReturnType<typeof listen>>[] = [];
let contestWakes = false;

before(async () => {
  const fake = (name: string, answer: (res: express.Response) => void) => {
    const app = express();
    app.get('/ready', (req, res) => {
      readyChecks[name] = (readyChecks[name] ?? 0) + 1;
      answer(res);
    });
    app.get('/health', (req, res) => res.send('OK'));
    return app;
  };
  servers.push(
    await listen(
      fake('identity', (res) => res.json({ status: 'ready' })),
      PORTS.identity,
    ),
  );
  servers.push(
    await listen(
      fake('code', (res) => res.status(503).json({ status: 'not_ready' })),
      PORTS.code,
    ),
  );
  servers.push(
    await listen(
      fake('contest', (res) => {
        if (contestWakes) res.json({ status: 'ready' });
        // else: never answers
      }),
      PORTS.contest,
    ),
  );
});

after(async () => {
  await Promise.all(servers.map((s) => s.close()));
});

beforeEach(forgetStatus);

test('reports each service: ready, not ready yet, and still waking (no answer)', async () => {
  const started = Date.now();
  const status = await serviceStatus();
  assert.deepEqual(status, { ready: false, services: { gateway: 'ready', identity: 'ready', code: 'starting', contest: 'starting' } });
  assert.ok(Date.now() - started < 4_000, 'a hanging service is given up on after the timeout');
});

test('one round of checks however many ask at once', async () => {
  const before = readyChecks.identity ?? 0;
  const now = Date.now();
  await Promise.all(Array.from({ length: 20 }, () => serviceStatus(now)));
  assert.equal(readyChecks.identity - before, 1);
});

test('ready once every service answers', async () => {
  contestWakes = true;
  const status = await serviceStatus();
  assert.equal(status.services.contest, 'ready');
  assert.equal(status.ready, false, 'code is still not ready');
});
