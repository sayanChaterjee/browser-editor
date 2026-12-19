import { test } from 'node:test';
import assert from 'node:assert/strict';
import { betterAuth } from 'better-auth';
import { ipAddress, rateLimit } from './rateLimit';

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
    const res = await auth.handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { 'x-client-ip': ip, origin: ORIGIN, ...(body && { 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body),
      }),
    );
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
