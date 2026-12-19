import { userTokenFor } from '../test/env';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import logger from '../config/logger';
import { errorHandler } from '@ceditor/common';
import type { AddressInfo } from 'node:net';
import express from 'express';
import mongoose from 'mongoose';
import Attempt from '../models/attempt.model';
import Contest from '../models/contest.model';
import Participant from '../models/participant.model';
import Score from '../models/score.model';
import Snapshot from '../models/snapshot.model';
import Submission from '../models/submission.model';
import { contestRouter } from '../routes/contest.route';
import { ContestError } from './contests';
import { deleteContest, deletedContestsWithData, removeContestData } from './deletion';

// Needs a real MongoDB (a replica set), like contests.test.ts
const url = process.env.MONGO_TEST_URL;
const skip = url ? false : 'MONGO_TEST_URL not set';

const app = express();
app.use(express.json());
app.use('/contest', contestRouter);
app.use(errorHandler(logger));
const server = app.listen(0);

before(async () => {
  if (url) await mongoose.connect(url.replace(/\/[^/]*$/, '/contest_deletion_test'));
});
beforeEach(async () => {
  if (url) for (const model of MODELS) await model.deleteMany({});
});
after(async () => {
  server.close();
  if (url) await mongoose.disconnect();
});

const MODELS = [Contest, Participant, Submission, Score, Attempt, Snapshot] as mongoose.Model<any>[];
const newId = () => new mongoose.Types.ObjectId().toString();
const HOUR = 3600_000;
const ended = { startTime: new Date(Date.now() - 2 * HOUR), endTime: new Date(Date.now() - HOUR) };
const counts = async () => Object.fromEntries(await Promise.all(MODELS.map(async (m) => [m.modelName, await m.countDocuments()])));

/** A finished contest in which each user has an entry, a score, an attempt and two snapshots. */
async function contestWith(users: string[], projectOf: (user: string) => string = newId) {
  const contestId = String((await Contest.create({ title: 'Old', status: 'active', ...ended }))._id);
  for (const userId of users) {
    const projectId = projectOf(userId);
    await Participant.create({ contestId, userId, projectId, joinedAt: ended.startTime });
    const entry = await Submission.create({ contestId, userId, projectId });
    await Score.create({ contestId, submissionId: String(entry._id), judgeId: 'jo', judgeName: 'Jo', points: [1] });
    await Attempt.updateOne({ userId, projectId }, { strikeCount: 1 }, { upsert: true });
    for (const html of ['a', 'ab']) await Snapshot.create({ userId, projectId, at: new Date(), html, chars: html.length });
  }
  return contestId;
}

test('deleting a contest deletes its data and nothing else', { skip }, async () => {
  const gone = await contestWith(['amy', 'bob']);
  const kept = await contestWith(['amy']);
  await Submission.create({ contestId: null, userId: 'old', projectId: newId() }); // before contests were recorded

  assert.deepEqual(await deleteContest(gone), { snapshots: 4, attempts: 2, scores: 2, submissions: 2, participants: 2 });
  assert.deepEqual(await counts(), { Contest: 1, Participant: 1, Submission: 2, Score: 1, Attempt: 1, Snapshot: 2 });
  assert.equal(await Submission.countDocuments({ contestId: kept }), 1);
  await assert.rejects(deleteContest(gone), (err: unknown) => err instanceof ContestError && err.status === 404);
});

test('strikes and snapshots stay if the project was used in another contest, or belong to someone else', { skip }, async () => {
  const shared = newId();
  const first = await contestWith(['amy'], () => shared);
  await contestWith(['amy'], () => shared);
  await Attempt.create({ userId: 'bob', projectId: shared, strikeCount: 3 });
  const deleted = await deleteContest(first);
  assert.deepEqual([deleted.attempts, deleted.snapshots, deleted.submissions], [0, 0, 1]);

  const own = newId();
  const contest = await contestWith(['cat'], () => own);
  await Attempt.create({ userId: 'dan', projectId: own, strikeCount: 1 });
  assert.equal((await deleteContest(contest)).attempts, 1);
  assert.ok(await Attempt.findOne({ userId: 'dan', projectId: own }));
});

test("a live contest can't be deleted; drafts and upcoming ones can", { skip }, async () => {
  const running = { startTime: new Date(Date.now() - HOUR), endTime: new Date(Date.now() + HOUR) };
  const live = await Contest.create({ title: 'Live', status: 'active', ...running });
  await Participant.create({ contestId: String(live._id), userId: 'amy', joinedAt: new Date() });
  const call = async (id: unknown) =>
    (
      await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/contest/${id}`, {
        method: 'DELETE',
        headers: { 'x-user-token': userTokenFor('boss', 'contest-service', 'admin') },
      })
    ).status;
  assert.equal(await call(live._id), 409);
  assert.equal(await Participant.countDocuments(), 1, 'nothing was deleted');
  assert.equal(await call((await Contest.create({ title: 'Draft', status: 'pending', ...running }))._id), 200);
  await Contest.updateOne({ _id: live._id }, { status: 'ended' });
  assert.equal(await call(live._id), 200);
  assert.equal(await Participant.countDocuments(), 0);
  assert.equal(await call(live._id), 404);
});

test('data of contests deleted earlier is found, counted, then deleted', { skip }, async () => {
  const orphan = await contestWith(['amy', 'bob']);
  await contestWith(['cat']);
  await Submission.create({ contestId: null, userId: 'old', projectId: newId() });
  await Contest.deleteOne({ _id: orphan }); // how deleting used to work

  assert.deepEqual(await deletedContestsWithData(), [orphan]);
  const before = await counts();
  const expected = { snapshots: 4, attempts: 2, scores: 2, submissions: 2, participants: 2 };
  assert.deepEqual(await removeContestData([orphan], false), expected);
  assert.deepEqual(await counts(), before, 'counting changes nothing');
  assert.deepEqual(await removeContestData([orphan], true), expected);
  assert.deepEqual(await deletedContestsWithData(), []);
  assert.deepEqual(await counts(), { Contest: 1, Participant: 1, Submission: 2, Score: 1, Attempt: 1, Snapshot: 2 });
  assert.deepEqual(await removeContestData([], true), { snapshots: 0, attempts: 0, scores: 0, submissions: 0, participants: 0 });
});

test('the strike limit is fixed once the contest starts; outside files are off unless allowed', { skip }, async () => {
  const call = async (method: string, path: string, body: object) => {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/contest${path}`, {
      method,
      headers: { 'x-user-token': userTokenFor('boss', 'contest-service', 'admin'), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  const base = {
    title: 'Limits',
    startTime: new Date(Date.now() + HOUR).toISOString(),
    endTime: new Date(Date.now() + 2 * HOUR).toISOString(),
  };
  const { body: created } = await call('POST', '/', base);
  assert.deepEqual([created.maxStrikes, created.allowExternalFiles], [4, false]);
  for (const maxStrikes of [0, 21, 2.5]) assert.equal((await call('POST', '/', { ...base, maxStrikes })).status, 400);

  const path = `/${created._id}`;
  await call('PATCH', `${path}/status`, { status: 'active' });
  assert.equal((await call('PUT', path, { ...base, maxStrikes: 6, allowExternalFiles: true })).body.maxStrikes, 6);
  const started = { ...base, startTime: new Date(Date.now() - HOUR).toISOString() };
  assert.equal((await call('PUT', path, started)).status, 200);
  assert.equal((await call('PUT', path, { ...started, maxStrikes: 2 })).status, 409);
  const same = await call('PUT', path, { ...started, title: 'Renamed', maxStrikes: 6 });
  assert.deepEqual([same.status, same.body.title, same.body.maxStrikes, same.body.allowExternalFiles], [200, 'Renamed', 6, true]);
});
