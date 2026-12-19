import { userTokenFor } from '../test/env';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import logger from '../config/logger';
import { errorHandler } from '@ceditor/common';
import type { AddressInfo } from 'node:net';
import express from 'express';
import mongoose from 'mongoose';
import Contest from '../models/contest.model';
import Participant from '../models/participant.model';
import Score from '../models/score.model';
import Submission from '../models/submission.model';
import { contestRouter } from '../routes/contest.route';
import { ContestError, join, listForUser, room, setProject } from './contests';
import { entriesCsv, entriesOf } from './entries';
import { gradingOf, judgingEntry, judgingOf, publishResults, resultsFor, RESULTS_AFTER_MS, saveScore, setGrading } from './grading';
import { averageOf, ranksOf } from './ranking';

// Needs a real MongoDB (a replica set), like contests.test.ts
const url = process.env.MONGO_TEST_URL;
const skip = url ? false : 'MONGO_TEST_URL not set';

const app = express();
app.use(express.json());
app.use('/contest', contestRouter);
app.use(errorHandler(logger));
const server = app.listen(0);

before(async () => {
  if (!url) return;
  await mongoose.connect(url.replace(/\/[^/]*$/, '/contest_grading_test'));
  await mongoose.connection.dropDatabase();
  await Promise.all([Participant.syncIndexes(), Score.syncIndexes()]);
});

after(async () => {
  server.close();
  if (url) await mongoose.disconnect();
});

const T0 = new Date(Date.UTC(2026, 5, 1, 10, 0, 0));
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);
const AFTER = minutes(70); // the contest runs T0 to 60 minutes
const person = (id: string, isAdmin = false) => ({ id, name: `Name of ${id}`, email: `${id}@example.com`, isAdmin });
const newId = () => new mongoose.Types.ObjectId().toString();
const refused = (status: number, promise: Promise<unknown>) =>
  assert.rejects(promise, (err: unknown) => err instanceof ContestError && err.status === status);

const rubric = [
  { title: 'Layout', maxPoints: 10 },
  { title: 'Colours', maxPoints: 5 },
];
const judges = [
  { userId: 'jo', name: 'Jo' },
  { userId: 'kim', name: 'Kim' },
];
const marks = (...points: number[]) => ({ points, comment: '' });

/** A contest with an entry per [user, seconds]; returns its id and the entries' ids. */
async function contestWith(people: [string, number][], judgesPerEntry = 1) {
  const contest = await Contest.create({ title: 'Graded', status: 'active', startTime: T0, endTime: minutes(60), html: '<h1>t</h1>' });
  const id = String(contest._id);
  const entry: Record<string, string> = {};
  for (const [userId, timeTaken] of people) {
    await join(id, person(userId), T0);
    const { projectId } = await setProject(id, userId, newId(), minutes(1));
    entry[userId] = String(
      (await Submission.create({ contestId: id, userId, projectId: projectId!, timeTaken, html: `<p>${userId}</p>` }))._id,
    );
  }
  await setGrading(id, { rubric, judges, judgesPerEntry }, AFTER);
  return { id, entry };
}

test('averages and ranks: by score, then time; ties share; unmarked and disqualified have none', () => {
  assert.equal(averageOf([]), null);
  assert.deepEqual(averageOf([{ points: [10, 4] }, { points: [7, 5] }]), { points: [8.5, 4.5], score: 13 });
  const row = (userId: string, score: number | null, timeTaken: number, scoreCount = 1, disqualified = false) => ({
    userId,
    score,
    timeTaken,
    scoreCount,
    disqualified,
  });
  const ranks = ranksOf(
    [
      row('slow', 9, 300),
      row('fast', 9, 100),
      row('best', 12, 900),
      row('tied', 9, 300),
      row('last', 1, 1),
      row('none', null, 5, 0),
      row('banned', 15, 5, 1, true),
    ],
    1,
  );
  assert.deepEqual(Object.fromEntries(ranks), { best: 1, fast: 2, slow: 3, tied: 3, last: 5 });
  assert.equal(ranksOf([row('half', 9, 1)], 2).size, 0, 'one of two judges is not enough');
});

test('judges: only theirs, only after the end, and nobody who takes part', { skip }, async () => {
  const { id, entry } = await contestWith([['amy', 100]]);
  await refused(403, judgingOf(id, person('amy'), AFTER));
  await refused(403, judgingEntry(id, entry.amy, person('zed'), AFTER));
  await refused(409, judgingOf(id, person('jo'), minutes(30)));
  await refused(403, saveScore(id, entry.amy, person('amy', true), marks(10, 5), AFTER));
  await refused(409, join(id, person('jo'), minutes(30)));
  await refused(409, setGrading(id, { rubric, judges: [{ userId: 'amy', name: 'Amy' }], judgesPerEntry: 1 }, AFTER));

  const other = await contestWith([['bob', 100]]);
  await refused(404, judgingEntry(id, other.entry.bob, person('jo'), AFTER));
  await refused(404, saveScore(id, other.entry.bob, person('jo'), marks(1, 1), AFTER));

  const screen = await judgingOf(id, person('kim'), AFTER);
  assert.equal(screen.entries[0].name, 'Name of amy', 'judges see names');
  assert.ok(!JSON.stringify(screen).includes('@example.com'), 'but not emails');
  assert.equal(screen.judgeIndex, 1);
  assert.equal((await room(id, 'jo', AFTER)).judging, true);
  assert.ok((await listForUser('jo', AFTER)).judging.some((c) => c._id === id));
  assert.deepEqual((await listForUser('amy', AFTER)).judging, []);
});

test('scores: checked against the rubric, replaced by the same judge, and they lock the rubric', { skip }, async () => {
  const { id, entry } = await contestWith([['amy', 100]]);
  const before = (await Contest.findById(id))!.updatedAt.getTime();
  await setGrading(id, { rubric: [...rubric, { title: 'Extra', maxPoints: 1 }], judges, judgesPerEntry: 1 }, AFTER);
  await setGrading(id, { rubric, judges, judgesPerEntry: 1 }, AFTER);

  await refused(400, saveScore(id, entry.amy, person('jo'), marks(10), AFTER));
  await refused(400, saveScore(id, entry.amy, person('jo'), marks(10, 6), AFTER));
  assert.equal((await gradingOf(id, AFTER)).rubricLocked, false, 'a refused score locks nothing');
  await saveScore(id, entry.amy, person('jo'), marks(2, 2), AFTER);
  await saveScore(id, entry.amy, person('jo'), marks(8, 4.5), AFTER);
  const second = await judgingOf(id, person('kim'), AFTER);
  assert.deepEqual([second.entries[0].scoreCount, second.entries[0].mine], [1, null], 'another judge sees that, not what');
  const [row] = (await entriesOf(id, AFTER)).entries;
  assert.deepEqual([row.scoreCount, row.score, row.rank], [1, 12.5, 1]);

  await refused(409, setGrading(id, { rubric: [rubric[0]], judges, judgesPerEntry: 1 }, AFTER));
  // Judges can still change
  assert.equal((await setGrading(id, { rubric, judges: [judges[0]], judgesPerEntry: 1 }, AFTER)).judges.length, 1);
  assert.equal((await Contest.findById(id))!.updatedAt.getTime(), before, 'grading leaves updatedAt alone');
});

test('several judges scoring at once: every score is kept', { skip }, async () => {
  const { id, entry } = await contestWith([
    ['amy', 1],
    ['bob', 2],
    ['cat', 3],
  ]);
  await Promise.all(
    ['jo', 'kim'].flatMap((judge) =>
      Object.values(entry).map((submissionId) => saveScore(id, submissionId, person(judge), marks(5, 5), AFTER)),
    ),
  );
  assert.deepEqual(
    (await entriesOf(id, AFTER)).entries.map((e) => e.scoreCount),
    [2, 2, 2],
  );
});

test('results: published only when everything is graded, then participants see them', { skip }, async () => {
  const { id, entry } = await contestWith(
    [
      ['amy', 100],
      ['bob', 50],
      ['ban', 10],
    ],
    2,
  );
  await Submission.updateOne({ _id: entry.ban }, { disqualified: true });
  await join(id, person('cat'), T0); // joined, no entry
  const score = (judge: string, who: string, points: number[], comment = '') =>
    saveScore(id, entry[who], person(judge), { points, comment }, AFTER);
  await score('jo', 'amy', [10, 5], 'Lovely');
  await score('kim', 'amy', [9, 4]);
  await score('jo', 'bob', [5, 5]);

  await refused(404, resultsFor(id, person('amy'), AFTER));
  await refused(409, publishResults(id, true, AFTER)); // bob needs a second judge
  await score('kim', 'bob', [6, 5]);
  await refused(409, publishResults(id, true, minutes(30)));
  await refused(409, publishResults(id, true, new Date(minutes(60).getTime() + RESULTS_AFTER_MS - 1000)));
  const grading = await publishResults(id, true, AFTER);
  assert.deepEqual([grading.entries, grading.graded, !!grading.resultsPublishedAt], [2, 2, true]);

  const amy = await resultsFor(id, person('amy'), AFTER);
  assert.equal(amy.maxScore, 15);
  assert.deepEqual(
    amy.leaderboard.map((r) => [r.rank, r.name, r.score, r.me]),
    [
      [1, 'Name of amy', 14, true],
      [2, 'Name of bob', 10.5, false],
    ],
  );
  assert.deepEqual(amy.mine, {
    rank: 1,
    score: 14,
    comments: ['Lovely'],
    criteria: [
      { title: 'Layout', maxPoints: 10, points: 9.5 },
      { title: 'Colours', maxPoints: 5, points: 4.5 },
    ],
  });
  const bob = JSON.stringify(await resultsFor(id, person('bob'), AFTER));
  assert.ok(!bob.includes('Lovely') && !bob.includes('@example.com'), 'comments are private, emails never sent');
  assert.equal((await resultsFor(id, person('cat'), AFTER)).mine, null);
  await refused(403, resultsFor(id, person('zed'), AFTER));

  // Frozen while published; unpublishing allows corrections
  await refused(409, score('jo', 'amy', [1, 1]));
  await refused(409, setGrading(id, { rubric, judges, judgesPerEntry: 1 }, AFTER));
  await publishResults(id, false, AFTER);
  await refused(404, resultsFor(id, person('amy'), AFTER));
  await score('jo', 'amy', [1, 1], 'Second look');

  const { entries, rubric: lines } = await entriesOf(id, AFTER);
  const csv = entriesCsv(entries, [...lines, { title: '=evil', maxPoints: 1 }]).split('\r\n');
  assert.match(csv[0], /State,Rank,Score \(of 16\),Layout \(of 10\),Colours \(of 5\),'=evil \(of 1\),Judges,Comments,Time/);
  assert.match(csv[1], /^Name of amy,amy@example\.com,submitted,2,7\.5,5,2\.5,,2,Second look,100,/);
});

test('the routes: setup and publishing are for admins, judging for judges, input is checked', { skip }, async () => {
  const { id, entry } = await contestWith([['amy', 100]]);
  await Contest.updateOne({ _id: id }, { judges: [{ userId: 'jo', name: 'Jo' }] });
  const call = async (who: string, method: string, path: string, body?: unknown, role: 'user' | 'admin' = 'user') =>
    (
      await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/contest/${id}/${path}`, {
        method,
        headers: { 'x-user-token': userTokenFor(who, 'contest-service', role), 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
    ).status;
  // This contest ended long ago or not yet, depending on today: make it the past
  await Contest.updateOne({ _id: id }, { startTime: new Date(Date.now() - 7200_000), endTime: new Date(Date.now() - 3600_000) });

  for (const who of ['amy', 'jo']) {
    assert.equal(await call(who, 'GET', 'grading'), 403);
    assert.equal(await call(who, 'PUT', 'grading', { rubric, judges, judgesPerEntry: 1 }), 403);
    assert.equal(await call(who, 'PUT', 'results', { published: true }), 403);
    assert.equal(await call(who, 'GET', 'entries'), 403);
  }
  assert.equal(await call('amy', 'GET', `judging/${entry.amy}`), 403);
  assert.equal(await call('jo', 'GET', `judging/${entry.amy}`), 200);
  for (const points of [
    [-1, 0],
    [1.3, 0],
    ['5', 0],
    [11, 0],
  ]) {
    assert.equal(await call('jo', 'PUT', `judging/${entry.amy}`, { points }), 400, String(points));
  }
  assert.equal(await call('jo', 'PUT', `judging/${entry.amy}`, { points: [7.5, 5] }), 200);
  const setup = (over: object) => call('boss', 'PUT', 'grading', { rubric, judges, judgesPerEntry: 1, ...over }, 'admin');
  assert.equal(await setup({ judgesPerEntry: 3 }), 400);
  assert.equal(await setup({ judges: [judges[0], judges[0]] }), 400);
  assert.equal(await setup({}), 200);
  assert.equal(await call('boss', 'PUT', 'results', { published: true }, 'admin'), 200);
  assert.equal(await call('amy', 'GET', 'results'), 200);
});
