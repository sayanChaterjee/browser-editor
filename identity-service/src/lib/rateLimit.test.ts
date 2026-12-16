import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'crypto';

Object.assign(process.env, {
  NODE_ENV: 'test', LOG_LEVEL: 'error', INTERNAL_GATEWAY_SECRET: 'test-internal-secret',
  USER_TOKEN_PUBLIC_KEY: generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), DATABASE_URL: 'mongodb://127.0.0.1:1/x', BETTER_AUTH_SECRET: 'x'.repeat(32),
  BETTER_AUTH_URL: 'https://example.test', KAFKA_BROKER: '127.0.0.1:1', FRONTEND_URL: 'https://example.test',
});
// Loaded after the environment is set: config is read on import
const { betterAuth } = require('better-auth') as typeof import('better-auth');
const { ipAddress, rateLimit, trustGatewayClientIp } = require('./rateLimit') as typeof import('./rateLimit');

const ORIGIN = 'https://example.test';
const auth = betterAuth({
  baseURL: ORIGIN,
  secret: 'x'.repeat(32),
  logger: { level: 'error' },
  emailAndPassword: { enabled: true },
  socialProviders: { google: { clientId: 'id', clientSecret: 'secret' } },
  rateLimit: { ...rateLimit, enabled: true }, // as in production
  advanced: { ipAddress },
});

async function statuses(count: number, path: string, ip: string, body?: object) {
  const seen: Record<number, number> = {};
  for (let i = 0; i < count; i++) {
    const res = await auth.handler(new Request(`${ORIGIN}/api/auth${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-client-ip': ip, origin: ORIGIN, ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
    }));
    seen[res.status] = (seen[res.status] ?? 0) + 1;
  }
  return seen;
}

test('a class behind one IP can all sign in with Google and check sessions at once', async () => {
  assert.deepEqual(await statuses(150, '/sign-in/social', '203.0.113.1', { provider: 'google', callbackURL: '/' }), { 200: 150 });
  assert.deepEqual(await statuses(300, '/get-session', '203.0.113.1'), { 200: 300 });
});

test('other sign-in paths keep the strict limit, per client IP', async () => {
  const attempt = { email: 'a@example.test', password: 'wrong-password' };
  assert.equal((await statuses(5, '/sign-in/email', '203.0.113.2', attempt))[429], 2);
  assert.equal((await statuses(1, '/sign-in/email', '203.0.113.3', attempt))[429], undefined, 'another IP has its own count');
});

test('x-client-ip counts only next to the gateway\'s secret', () => {
  const after = (headers: Record<string, string>) => {
    const req = { headers: { 'x-client-ip': '203.0.113.9', ...headers } } as any;
    trustGatewayClientIp(req, {} as any, () => {});
    return req.headers['x-client-ip'];
  };
  assert.equal(after({ 'x-internal-secret': 'test-internal-secret' }), '203.0.113.9');
  assert.equal(after({ 'x-internal-secret': 'guess' }), undefined);
  assert.equal(after({}), undefined);
});
