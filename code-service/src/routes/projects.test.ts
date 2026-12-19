import { skip, userTokenFor } from '../test/env';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AddressInfo } from 'net';
import express from 'express';
import { codeRouter } from './code.route';
import { errorHandler } from '@ceditor/common';
import logger from '../config/logger';
import { jsonBody } from '../middlewares/body.middleware';
import Project from '../models/project.model';
import redis from '../config/redis';
import { useTestDatabases } from '../test/setup';

// What each route answers: statuses, bodies, ownership and which copies it keeps in Redis.
// The save path's races and outages are in writeBehind.test.ts.
useTestDatabases();

const app = express();
app.use(jsonBody);
app.use(codeRouter);
app.use(errorHandler(logger));
let server: ReturnType<typeof app.listen>;
before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
});
after(() => server.close());

async function call(user: string, method: string, path: string, body?: unknown, role: 'user' | 'admin' = 'user') {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-user-token': userTokenFor(user, 'code-service', role) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status, json, text, headers: res.headers };
}
const create = async (user: string, name: string, html = '<p>hi</p>') =>
  (await call(user, 'POST', '/save', { name, html, css: 'p{}', js: 'let a' })).json;
const MISSING = '64b000000000000000000001';

test('save answers with the project, and creates it once', { skip }, async () => {
  const first = await call('amy', 'POST', '/save', { name: 'One', html: '<p>1</p>' });
  assert.equal(first.status, 200);
  assert.deepEqual(
    { ...first.json, _id: 'id', updatedAt: 'at' },
    { html: '<p>1</p>', css: '', js: '', updatedAt: 'at', userId: 'amy', name: 'One', _id: 'id', status: 'saved_to_cache' },
  );
  const second = await call('amy', 'POST', '/save', { name: 'One', html: '<p>2</p>' });
  assert.equal(second.json._id, first.json._id);
  assert.equal(await Project.countDocuments({ userId: 'amy', name: 'One' }), 1);
});

test('save refuses a missing, empty or non-text name', { skip }, async () => {
  const missing = await call('amy', 'POST', '/save', { html: 'x' });
  assert.deepEqual([missing.status, missing.json], [400, { message: 'Project name is required', code: 'BAD_REQUEST' }]);
  for (const name of ['', 5]) {
    const bad = await call('amy', 'POST', '/save', { name, html: 'x' });
    assert.equal(bad.status, 400);
    assert.ok(Array.isArray(bad.json.errors) && bad.json.message);
  }
});

test("the list has only the user's projects, newest first, with unflushed edits; never cached by the browser", { skip }, async () => {
  await create('lia', 'Older');
  await create('lia', 'Newer');
  await create('max', 'Not hers');
  for (const round of ['from MongoDB', 'from the cache']) {
    const list = await call('lia', 'GET', '/');
    assert.equal(list.status, 200);
    assert.deepEqual(
      list.json.map((p: { name: string }) => p.name),
      ['Newer', 'Older'],
      round,
    );
    assert.match(list.headers.get('cache-control')!, /no-store/);
  }
  const { _id } = (await call('lia', 'GET', '/')).json[1];
  await call('lia', 'PATCH', `/sync/${_id}`, { html: '<p>edited</p>' });
  assert.equal((await call('lia', 'GET', '/')).json[1].html, '<p>edited</p>');
});

test('a project opens for its owner only, also from the cache', { skip }, async () => {
  const { _id } = await create('ned', 'Mine');
  for (const round of ['from MongoDB', 'from the cache']) {
    const mine = await call('ned', 'GET', `/${_id}`);
    assert.deepEqual([mine.status, mine.json.name, mine.json.html], [200, 'Mine', '<p>hi</p>'], round);
    const theirs = await call('eve', 'GET', `/${_id}`);
    assert.deepEqual([theirs.status, theirs.json], [404, { message: 'Project not found', code: 'NOT_FOUND' }], round);
  }
  assert.equal((await call('ned', 'GET', `/${MISSING}`)).status, 404);
});

test('sync changes only what it is sent and answers with that', { skip }, async () => {
  const { _id } = await create('olu', 'Sync');
  const res = await call('olu', 'PATCH', `/sync/${_id}`, { css: 'p{color:red}' });
  assert.equal(res.status, 200);
  assert.deepEqual({ ...res.json, updatedAt: 'at' }, { css: 'p{color:red}', updatedAt: 'at', status: 'synced_fragment' });
  const { html, css, js } = (await call('olu', 'GET', `/${_id}`)).json;
  assert.deepEqual([html, css, js], ['<p>hi</p>', 'p{color:red}', 'let a']);
});

test('sync refuses nothing to sync, other people and unknown projects', { skip }, async () => {
  const { _id } = await create('pia', 'Guarded');
  assert.equal((await call('pia', 'PATCH', `/sync/${_id}`, {})).status, 400);
  assert.equal((await call('eve', 'PATCH', `/sync/${_id}`, { html: 'x' })).status, 404, 'buffered');
  await redis.del(`project:buffer:${_id}`);
  assert.equal((await call('eve', 'PATCH', `/sync/${_id}`, { html: 'x' })).status, 404, 'in MongoDB');
  assert.equal((await call('pia', 'PATCH', `/sync/${MISSING}`, { html: 'x' })).status, 404);
  const broken = await call('pia', 'PATCH', `/sync/${_id}`, { patches: [{ op: 'replace', path: '/nope/deep', value: 'x' }] });
  assert.deepEqual([broken.status, broken.json.message], [400, "The patches don't fit the project's current code"]);
});

test("the preview is the owner's page as HTML", { skip }, async () => {
  const { _id } = await create('quy', 'Shown', '<h1>Preview me</h1>');
  for (const round of ['buffered', 'from MongoDB']) {
    const page = await call('quy', 'GET', `/preview/${_id}`);
    assert.equal(page.status, 200, round);
    assert.match(page.headers.get('content-type')!, /^text\/html/);
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(page.text.includes('<h1>Preview me</h1>') && page.text.includes('let a'));
    assert.equal((await call('eve', 'GET', `/preview/${_id}`)).status, 404, round);
    await redis.del(`project:buffer:${_id}`);
  }
  assert.equal((await call('quy', 'GET', `/preview/${MISSING}`)).status, 404);
});

test('deleting removes the project and every copy of it; only for its owner', { skip }, async () => {
  const { _id } = await create('rae', 'Gone');
  await call('rae', 'GET', `/${_id}`);
  assert.equal((await call('eve', 'DELETE', `/${_id}`)).status, 404);
  const deleted = await call('rae', 'DELETE', `/${_id}`);
  assert.deepEqual([deleted.status, deleted.json], [200, { message: 'Project deleted successfully' }]);
  assert.equal(await redis.exists(`project:${_id}`, `project:buffer:${_id}`, 'user:projects:rae'), 0);
  assert.equal(await redis.sismember('dirty_projects', _id), 0);
  assert.equal(await redis.hget('user:project-ids:rae', 'Gone'), null);
  assert.equal((await call('rae', 'DELETE', `/${_id}`)).status, 404);
  assert.notEqual((await create('rae', 'Gone'))._id, _id, 'the name can be used again, for a new project');
});

test("any user's projects are listed for admins only", { skip }, async () => {
  await create('sam', 'Seen by admins');
  const list = await call('boss', 'GET', '/admin/projects/sam', undefined, 'admin');
  assert.deepEqual([list.status, list.json.map((p: { name: string }) => p.name)], [200, ['Seen by admins']]);
  const refused = await call('sam', 'GET', '/admin/projects/sam');
  assert.deepEqual([refused.status, refused.json], [403, { message: 'Forbidden: Admin access required', code: 'FORBIDDEN' }]);
});
