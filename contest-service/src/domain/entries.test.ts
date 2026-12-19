import { userTokenFor } from '../test/env';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import logger from '../config/logger';
import { errorHandler } from '@ceditor/common';
import type { AddressInfo } from 'node:net';
import express from 'express';
import mongoose from 'mongoose';
import Attempt from '../models/attempt.model';
import Contest from '../models/contest.model';
import Participant from '../models/participant.model';
import Submission from '../models/submission.model';
import { contestRouter } from '../routes/contest.route';
import { join } from './contests';
import { csvCell, entriesCsv, entriesOf } from './entries';

// Needs a real MongoDB, like contests.test.ts
const url = process.env.MONGO_TEST_URL;
const skip = url ? false : 'MONGO_TEST_URL not set';

const app = express();
app.use(express.json());
app.use('/contest', contestRouter);
app.use(errorHandler(logger));
const server = app.listen(0);

before(async () => {
  if (!url) return;
  await mongoose.connect(url.replace(/\/[^/]*$/, '/contest_entries_test'));
  await mongoose.connection.dropDatabase();
  await Participant.syncIndexes();
});

after(async () => {
  server.close();
  if (url) await mongoose.disconnect();
});

const call = (path: string, role: 'user' | 'admin', init: { method?: string; body?: unknown } = {}) =>
  fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/contest${path}`, {
    method: init.method,
    headers: { 'x-user-token': userTokenFor(`${role}-1`, 'contest-service', role), 'content-type': 'application/json' },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });

const newId = () => new mongoose.Types.ObjectId().toString();
const person = (id: string, name = id) => ({ id, name, email: `${id}@example.com` });
const schedule = { startTime: new Date(Date.now() - 600_000), endTime: new Date(Date.now() + 600_000) };

test('csv cells: quoted where needed, and never run as a formula', () => {
  assert.equal(csvCell('Amy'), 'Amy');
  assert.equal(csvCell('Roy, "Amy"'), '"Roy, ""Amy"""');
  assert.equal(csvCell('=HYPERLINK("http://x","y")'), `"'=HYPERLINK(""http://x"",""y"")"`);
  for (const start of ['=', '+', '-', '@', ' =', '\t', '＝']) assert.ok(/^"?'/.test(csvCell(`${start}1+1`)), JSON.stringify(start));
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(0), '0');
  assert.ok(entriesCsv([]).startsWith('﻿Name,Email,'));
});

test('the list has everyone who joined, with or without an entry', { skip }, async () => {
  const contest = await Contest.create({ title: 'List', status: 'active', ...schedule });
  const id = String(contest._id);
  const [amysProject, bobsProject] = [newId(), newId()];
  for (const who of ['amy', 'bob', 'cat']) await join(id, person(who));
  await join(id, person('cat', 'Cat Renamed'));
  await Participant.updateOne({ contestId: id, userId: 'amy' }, { projectId: amysProject });
  await Participant.updateOne({ contestId: id, userId: 'bob' }, { projectId: bobsProject, disqualified: true });
  await Attempt.create({ userId: 'bob', projectId: bobsProject, strikeCount: 2 });
  const entry = { contestId: id, projectId: amysProject, html: '<p>secret</p>' };
  await Submission.create({ ...entry, userId: 'amy', timeTaken: 90, warningCount: 1, flags: ['offline'], auto: true });
  await Submission.create({ ...entry, userId: 'old', timeTaken: 5 }); // from before rooms
  await Submission.create({ ...entry, userId: 'else', contestId: newId() });

  const { entries } = await entriesOf(id);
  const brief = entries.map((e) => [e.userId, e.name, e.state, e.timeTaken, e.strikes, e.auto, e.disqualified]);
  assert.deepEqual(brief, [
    ['amy', 'amy', 'submitted', 90, 1, true, false],
    ['bob', 'bob', 'started', null, 2, false, true],
    ['cat', 'Cat Renamed', 'joined', null, 0, false, false],
    ['old', null, 'submitted', 5, 0, false, false],
  ]);
  assert.equal(entries[0].email, 'amy@example.com');
  assert.ok(!JSON.stringify(entries).includes('secret'), 'no code in the list');
});

test('entries are for admins, and only under their own contest', { skip }, async () => {
  const contest = await Contest.create({ title: 'Access', status: 'active', ...schedule });
  const id = String(contest._id);
  await join(id, person('eve', '=1+1'));
  const mine = await Submission.create({ contestId: id, userId: 'eve', projectId: newId(), html: '<p>mine</p>' });
  const other = await Submission.create({ contestId: newId(), userId: 'eve', projectId: newId() });

  for (const path of ['entries', 'entries.csv', `entries/${mine._id}`]) {
    assert.equal((await call(`/${id}/${path}`, 'user')).status, 403, path);
  }
  assert.equal(((await (await call(`/${id}/entries/${mine._id}`, 'admin')).json()) as any).html, '<p>mine</p>');
  for (const path of [`${id}/entries/${other._id}`, `${id}/entries/nope`, `${newId()}/entries`, 'nope/entries.csv']) {
    assert.equal((await call(`/${path}`, 'admin')).status, 404, path);
  }

  const res = await call(`/${id}/entries.csv`, 'admin');
  assert.match(res.headers.get('content-type')!, /^text\/csv/);
  assert.match(res.headers.get('content-disposition')!, /^attachment/);
  assert.match(await res.text(), /\r\n'=1\+1,eve@example\.com,submitted,/);
});

test('admins write the rules, and clearing a field in an edit empties it', { skip }, async () => {
  const body = { title: 'Rules', startTime: schedule.startTime.toISOString(), endTime: schedule.endTime.toISOString() };
  const created = (await (
    await call('/', 'admin', {
      method: 'POST',
      body: { ...body, rules: '  One page.\nNo frameworks. ', imageUrl: 'https://example.com/t.png', html: '<p>t</p>' },
    })
  ).json()) as any;
  assert.equal(created.rules, 'One page.\nNo frameworks.');

  const edited = (await (await call(`/${created._id}`, 'admin', { method: 'PUT', body: { ...body, html: '<p>t</p>' } })).json()) as any;
  assert.deepEqual([edited.rules, edited.imageUrl, edited.html], ['', '', '<p>t</p>']);
  assert.equal((await call('/', 'admin', { method: 'POST', body: { ...body, rules: 'x'.repeat(5001) } })).status, 400);
});
