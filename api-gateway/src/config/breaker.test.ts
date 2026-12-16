import { PORTS } from '../test/env';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { proxyServices } from './services';
import { listen } from '../test/http';

// code-service isn't running here, so the gateway's connections to it are refused.
const closers: (() => Promise<void>)[] = [];
after(async () => {
  for (const close of closers) await close();
});

test('a service that is down opens its breaker; it closes again once the service is back', async () => {
  const app = express();
  proxyServices(app);
  const gateway = await listen(app);
  closers.push(gateway.close);
  const save = () => fetch(`${gateway.base}/api/v1/code/save`, { method: 'POST' });

  for (let i = 0; i < 12; i++) assert.equal((await save()).status, 503, 'a save that failed never looks saved');

  // Back up, but the breaker is open: requests fail fast without reaching the service
  let reached = 0;
  const upstream = express();
  upstream.use((req, res) => {
    reached++;
    res.json({ ok: true });
  });
  closers.push((await listen(upstream, PORTS.code)).close);
  const refused = await save();
  assert.equal(refused.status, 503);
  assert.equal(refused.headers.get('retry-after'), '10');
  assert.equal(reached, 0);

  // After the reset time one request tries it, succeeds, and everything flows again
  await new Promise((resolve) => setTimeout(resolve, 10_200));
  for (let i = 0; i < 3; i++) assert.equal((await save()).status, 200);
  assert.equal(reached, 3);
});
