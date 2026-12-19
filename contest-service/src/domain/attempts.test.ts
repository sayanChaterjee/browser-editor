import '../test/env';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { publishContestEvent, type PublishContestEvent } from '../events/publisher';
import Contest, { DEFAULT_MAX_STRIKES as MAX_STRIKES } from '../models/contest.model';
import Participant from '../models/participant.model';
import Submission from '../models/submission.model';
import Attempt from '../models/attempt.model';
import { createSubmission, recordStrike, setDisqualified, STRIKE_GRACE_MS, submitEntry } from './attempts';
import { submitMissingEntries } from './finalize';
import { ContestError, SUBMIT_GRACE_MS } from './contests';
import { saveSnapshot } from './replay';
import { ActivityDelta, assessSubmission, recordActivity } from './activity';

// Needs a real MongoDB: CI provides one; locally e.g.
// MONGO_TEST_URL=mongodb://localhost:27017/contest_test npm test -w contest-service
const url = process.env.MONGO_TEST_URL;
const skip = url ? false : 'MONGO_TEST_URL not set';

before(async () => {
  if (!url) return;
  await mongoose.connect(url);
  await mongoose.connection.dropDatabase();
  await mongoose.model('Attempt').syncIndexes();
});

after(async () => {
  if (url) await mongoose.disconnect();
});

function collector() {
  const events: { type: string; data: any }[] = [];
  const publish: PublishContestEvent = async (type, data) => void events.push({ type, data });
  return { events, publish };
}

const newId = () => new mongoose.Types.ObjectId().toString();

// A contest that started `minutesAgo` and runs an hour
const runningContest = (extra: object = {}, minutesAgo = 10) =>
  Contest.create({
    title: 'Test contest',
    startTime: new Date(Date.now() - minutesAgo * 60_000),
    endTime: new Date(Date.now() + (60 - minutesAgo) * 60_000),
    status: 'active',
    ...extra,
  });

// `userId` is in the contest, working on `projectId` since `secondsAgo`
const enter = (contest: { _id: unknown }, userId: string, projectId: string, secondsAgo = 60) =>
  Participant.create({
    contestId: String(contest._id),
    userId,
    projectId,
    joinedAt: new Date(Date.now() - secondsAgo * 1000),
    startedAt: new Date(Date.now() - secondsAgo * 1000),
  });

const projectA = new mongoose.Types.ObjectId().toString();
const projectB = new mongoose.Types.ObjectId().toString();

test('strikes count per user and project, and each one is announced', { skip }, async () => {
  const { events, publish } = collector();

  assert.equal(await recordStrike('alice', projectA, publish), 1);
  assert.equal(await recordStrike('alice', projectA, publish), 2);
  assert.equal(await recordStrike('alice', projectB, publish), 1);
  assert.equal(await recordStrike('bob', projectA, publish), 1);

  assert.deepEqual(
    events.map((e) => [e.type, e.data.userId, e.data.projectId, e.data.strikeCount]),
    [
      ['strike.recorded.v1', 'alice', projectA, 1],
      ['strike.recorded.v1', 'alice', projectA, 2],
      ['strike.recorded.v1', 'alice', projectB, 1],
      ['strike.recorded.v1', 'bob', projectA, 1],
    ],
  );
});

test('a submission records the strikes, the contest and the time, measured by the server', { skip }, async () => {
  const { events, publish } = collector();
  const contest = await runningContest();
  await enter(contest, 'alice', projectA, 120);

  const submission = await createSubmission(
    { userId: 'alice', projectId: projectA, contestId: String(contest._id), html: '<h1>done</h1>' },
    publish,
  );

  assert.equal(submission.warningCount, 2);
  assert.equal(submission.contestId, String(contest._id));
  assert.ok(Math.abs(submission.timeTaken - 120) <= 2, `about 120 s, got ${submission.timeTaken}`);
  assert.ok(Math.abs(submission.timeLeft - 3000) <= 2, `about 50 min left, got ${submission.timeLeft}`);
  assert.equal(submission.auto, false);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'submission.created.v1');
  assert.equal(events[0].data.submissionId, String(submission._id));
  assert.equal(events[0].data.strikeCount, 2);
});

test('one entry per participant: sent again or twice at once, the first one stays', { skip }, async () => {
  const { events, publish } = collector();
  const contest = await runningContest();
  const contestId = String(contest._id);
  await enter(contest, 'carol', projectB);
  const send = (html: string) => submitEntry({ userId: 'carol', projectId: projectB, contestId, html }, publish);

  const results = await Promise.all([send('one'), send('two'), send('three')]);
  assert.equal(results.filter((r) => r.created).length, 1);
  assert.equal(new Set(results.map((r) => String(r.submission._id))).size, 1, 'everyone gets the same entry back');
  assert.equal((await send('late edit')).created, false);
  assert.equal(await Submission.countDocuments({ userId: 'carol' }), 1);
  assert.ok(!(await Submission.findOne({ userId: 'carol' }).lean())!.html.includes('late'));
  assert.equal(events.filter((e) => e.type === 'submission.created.v1').length >= 1, true);
});

test('only the linked project can be submitted (strikes are kept per project)', { skip }, async () => {
  const { publish } = collector();
  const contest = await runningContest();
  await enter(contest, 'hank', projectA);
  await assert.rejects(
    createSubmission({ userId: 'hank', projectId: projectB, contestId: String(contest._id) }, publish),
    (err: unknown) => err instanceof ContestError && err.status === 409,
  );
});

test('ban disqualifies only that user, entries still to come included; unban reinstates', { skip }, async () => {
  const { publish } = collector();
  const contest = await runningContest();
  await enter(contest, 'bob', projectA);
  await createSubmission({ userId: 'bob', projectId: projectA, contestId: String(contest._id) }, publish);

  assert.equal(await setDisqualified('alice', true), 1);
  assert.equal((await Submission.find({ userId: 'alice', disqualified: true })).length, 1);
  assert.equal((await Submission.find({ userId: 'bob', disqualified: true })).length, 0);
  assert.ok((await Participant.find({ userId: 'alice' }).lean()).every((p) => p.disqualified));

  // Repeating it (a redelivered event) changes nothing
  assert.equal(await setDisqualified('alice', true), 0);

  assert.equal(await setDisqualified('alice', false), 1);
  assert.equal((await Submission.find({ disqualified: true })).length, 0);
});

// --- The server submits when the browser didn't (domain/finalize) ---

test('out of strikes: later code is ignored, what was saved by then is submitted', { skip }, async () => {
  const { publish } = collector();
  const contest = await runningContest();
  const project = newId();
  await enter(contest, 'ivan', project, 600);
  const limitAt = new Date(Date.now() - STRIKE_GRACE_MS - 5_000);
  await saveSnapshot('ivan', project, { html: 'before the limit', css: '', js: '' }, new Date(limitAt.getTime() - 10_000));
  for (let i = 0; i < MAX_STRIKES; i++) await recordStrike('ivan', project, publish, limitAt);
  await saveSnapshot('ivan', project, { html: 'kept working', css: '', js: '' }, new Date());

  // A browser that ignored the limit sends its newer code
  const entry = await createSubmission(
    { userId: 'ivan', projectId: project, contestId: String(contest._id), html: 'kept working' },
    publish,
  );
  assert.equal(entry.html, 'before the limit');
  assert.equal(entry.auto, true);
  assert.equal(entry.warningCount, MAX_STRIKES);
});

test('out of strikes and nothing sent: submitted by the server, others carry on', { skip }, async () => {
  await Promise.all([Contest.deleteMany({}), Participant.deleteMany({})]);
  const { publish } = collector();
  const contest = await runningContest();
  const [struck, fine] = [newId(), newId()];
  await enter(contest, 'jane', struck);
  await enter(contest, 'kate', fine);
  for (const [user, project] of [
    ['jane', struck],
    ['kate', fine],
  ]) {
    await saveSnapshot(user, project, { html: user, css: '', js: '' }, new Date(Date.now() - 100_000));
  }
  for (let i = 0; i < MAX_STRIKES; i++) await recordStrike('jane', struck, publish, new Date(Date.now() - STRIKE_GRACE_MS - 1000));

  assert.equal(await submitMissingEntries(publish), 1);
  assert.equal((await Submission.findOne({ userId: 'jane' }).lean())!.html, 'jane');
  assert.equal(await Submission.countDocuments({ userId: 'kate' }), 0);
});

test('after the contest, missing entries are submitted once from the last saved code', { skip }, async () => {
  await Promise.all([Contest.deleteMany({}), Participant.deleteMany({})]);
  const { events, publish } = collector();
  const contest = await runningContest();
  const contestId = String(contest._id);
  const end = contest.endTime.getTime();
  const [closedTab, submitted, idle] = [newId(), newId(), newId()];
  await enter(contest, 'liam', closedTab, 300);
  await enter(contest, 'mona', submitted, 300);
  await enter(contest, 'nina', idle, 300); // never sent any code
  await saveSnapshot('liam', closedTab, { html: 'first', css: '', js: '' }, new Date(end - 120_000));
  await saveSnapshot('liam', closedTab, { html: 'last', css: '', js: '' }, new Date(end - 60_000));
  await saveSnapshot('liam', closedTab, { html: 'way too late', css: '', js: '' }, new Date(end + SUBMIT_GRACE_MS + 60_000));
  await createSubmission({ userId: 'mona', projectId: submitted, contestId, html: 'mine' }, publish);
  events.length = 0;

  assert.equal(await submitMissingEntries(publish, new Date(end + SUBMIT_GRACE_MS - 1000)), 0, 'the editors still have time');
  const after = new Date(end + SUBMIT_GRACE_MS + 120_000);
  // Two instances at once
  const counts = await Promise.all([submitMissingEntries(publish, after), submitMissingEntries(publish, after)]);
  assert.equal(counts[0] + counts[1], 1);
  assert.equal(await submitMissingEntries(publish, after), 0);

  const entry = await Submission.findOne({ userId: 'liam' }).lean();
  assert.equal(entry!.html, 'last');
  assert.equal(entry!.auto, true);
  assert.equal(await Submission.countDocuments({ contestId }), 2);

  // A browser's retry that arrives afterwards gets that entry back
  const retry = await submitEntry({ userId: 'liam', projectId: closedTab, contestId, html: 'retry' }, publish, after);
  assert.equal(retry.created, false);
  assert.equal(String(retry.submission._id), String(entry!._id));
});

// --- Activity signals (heartbeats, typing vs pasting, similarity) ---

const activityProject = new mongoose.Types.ObjectId().toString();
const at = (seconds: number) => new Date(Date.UTC(2026, 0, 1, 10, 0, seconds));
const beat = (typedChars = 0, extra: Partial<ActivityDelta> = {}) => ({
  typedChars,
  pastedChars: 0,
  pasteCount: 0,
  largestPaste: 0,
  ...extra,
});

test('heartbeats add up; a long silence counts as a gap with its offline time', { skip }, async () => {
  await recordActivity('dana', activityProject, beat(0, { startChars: 120 }), at(0));
  await recordActivity('dana', activityProject, beat(40, { startChars: 999 }), at(15));
  await recordActivity('dana', activityProject, beat(60, { pastedChars: 350, pasteCount: 1, largestPaste: 350 }), at(30));
  const activity = await recordActivity('dana', activityProject, beat(10, { pastedChars: 20, pasteCount: 1, largestPaste: 20 }), at(150));

  assert.equal(activity.heartbeats, 4);
  assert.equal(activity.startChars, 120, 'set by the first heartbeat only');
  assert.equal(activity.typedChars, 110);
  assert.equal(activity.pastedChars, 370);
  assert.equal(activity.pasteCount, 2);
  assert.equal(activity.largestPaste, 350);
  assert.equal(activity.gaps, 1);
  assert.equal(activity.offlineSeconds, 105, '120 s of silence minus the expected 15 s');

  // Strikes and activity live on the same attempt without overwriting each other
  assert.equal(await recordStrike('dana', activityProject, collector().publish), 1);
  assert.equal((await Attempt.findOne({ userId: 'dana', projectId: activityProject }).lean())!.activity!.heartbeats, 4);
});

test('assessSubmission: clean work raises no flags', () => {
  const { signals, flags } = assessSubmission({
    activity: {
      heartbeats: 40,
      lastHeartbeatAt: null,
      gaps: 0,
      offlineSeconds: 0,
      startChars: 100,
      typedChars: 3000,
      pastedChars: 0,
      pasteCount: 0,
      largestPaste: 0,
    },
    timeTakenSeconds: 600,
    finalChars: 2500,
    similarity: { score: 0.3, submissionId: 's', userId: 'u' },
    targetSimilarity: 0.2,
  });
  assert.deepEqual(flags, []);
  assert.equal(signals.expectedHeartbeats, 40);
  assert.equal(signals.unexplainedChars, 0);
});

test('assessSubmission: each signal raises its flag', () => {
  const { signals, flags } = assessSubmission({
    activity: {
      heartbeats: 10,
      lastHeartbeatAt: null,
      gaps: 3,
      offlineSeconds: 300,
      startChars: 100,
      typedChars: 200,
      pastedChars: 900,
      pasteCount: 2,
      largestPaste: 800,
    },
    timeTakenSeconds: 600,
    finalChars: 2000, // 100 + 200 + 900 = 1200 explained
    similarity: { score: 0.93, submissionId: 's', userId: 'u' },
    targetSimilarity: 0.88,
  });
  assert.equal(signals.unexplainedChars, 800);
  assert.deepEqual(flags.sort(), [
    'code-without-typing',
    'large-paste',
    'matches-target',
    'missing-heartbeats',
    'offline',
    'similar-submission',
  ]);
});

test('assessSubmission: no heartbeats at all is flagged, not excused', () => {
  const { flags, signals } = assessSubmission({
    activity: null,
    timeTakenSeconds: 900,
    finalChars: 4000,
    similarity: null,
    targetSimilarity: 0,
  });
  assert.deepEqual(flags, ['missing-heartbeats']);
  assert.equal(signals.heartbeats, 0);
});

const solution = (name: string) => `
<section class="profile"><img id="avatar" src="a.png"><h2 id="name">${name}</h2><p class="bio">Front-end developer</p>
<button id="follow">Follow</button></section>
.profile { display: grid; place-items: center; gap: 8px; padding: 32px; background: #f5f5f5; border-radius: 12px; }
#avatar { width: 96px; height: 96px; border-radius: 50%; object-fit: cover; }
.bio { color: #666; font-size: 14px; }
let following = false;
document.getElementById('follow').addEventListener('click', () => {
  following = !following;
  document.getElementById('follow').textContent = following ? 'Following' : 'Follow';
});
`;

test('copied entries in a contest are flagged on both sides; a copied target is flagged', { skip }, async () => {
  const { publish } = collector();
  const contest = await Contest.create({
    title: 'Similarity contest',
    startTime: new Date(Date.now() - 60_000),
    endTime: new Date(Date.now() + 3600_000),
    status: 'active',
    html: '<main class="target"><h1>Pricing</h1><ul class="plans"><li>Free</li><li>Pro</li><li>Team</li></ul></main>',
    css: '.target { font-family: sans-serif; max-width: 720px; margin: auto; } .plans { display: flex; gap: 16px; list-style: none; } .plans li { flex: 1; padding: 24px; border: 1px solid #ddd; border-radius: 8px; }',
    js: "document.querySelectorAll('.plans li').forEach((li) => li.addEventListener('click', () => li.classList.toggle('picked')));",
  });

  const contestId = String(contest._id);
  await enter(contest, 'erin', projectA);
  await enter(contest, 'finn', projectB);
  await enter(contest, 'gus', projectB);
  const original = await createSubmission({ userId: 'erin', projectId: projectA, contestId, html: solution('Erin') }, publish);
  assert.deepEqual(original.flags, []);

  // Same code, reformatted, by someone else
  const copy = await createSubmission(
    { userId: 'finn', projectId: projectB, contestId, html: solution('Finn').replace(/\n/g, ' ') },
    publish,
  );
  assert.ok(copy.flags.includes('similar-submission'));
  assert.equal(copy.signals!.similarity!.submissionId, String(original._id));
  assert.ok(copy.signals!.similarity!.score >= 0.8);

  const originalNow = await Submission.findById(original._id).lean();
  assert.ok(originalNow!.flags.includes('similar-submission'), 'the earlier entry is flagged too');
  assert.equal(originalNow!.signals!.similarity!.submissionId, String(copy._id));

  // Lifting the target's code from the page
  const lifted = await createSubmission(
    { userId: 'gus', projectId: projectB, contestId, html: contest.html, css: contest.css, js: contest.js },
    publish,
  );
  assert.ok(lifted.flags.includes('matches-target'));
  assert.equal((await Submission.findById(lifted._id).select('fingerprint').lean())!.fingerprint.length > 0, true);

  await Contest.deleteMany({});
});

// --- Transactional outbox: the change and its event are saved together ---

test('a strike and its event are saved together in the outbox', { skip }, async () => {
  const project = new mongoose.Types.ObjectId().toString();
  const count = await recordStrike('olga', project, publishContestEvent);
  const saved = await mongoose.connection.db!.collection('outbox').find({ key: 'olga' }).toArray();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].type, 'strike.recorded.v1');
  assert.equal(JSON.parse(saved[0].value).data.strikeCount, count);
  assert.equal(saved[0].publishedAt, null, 'waiting for the relay');
});

test("if the event can't be saved, the strike isn't either", { skip }, async () => {
  const project = new mongoose.Types.ObjectId().toString();
  const failing: PublishContestEvent = async () => {
    throw new Error('outbox write failed');
  };
  await assert.rejects(recordStrike('pete', project, failing), /outbox write failed/);
  assert.equal(await Attempt.countDocuments({ userId: 'pete' }), 0, 'rolled back with the event');
});

test('a submission, its "submitted" mark and its event commit together', { skip }, async () => {
  const project = newId();
  const contest = await runningContest();
  await enter(contest, 'quinn', project);
  const input = { userId: 'quinn', projectId: project, contestId: String(contest._id) };
  const failing: PublishContestEvent = async () => {
    throw new Error('outbox write failed');
  };
  await assert.rejects(createSubmission(input, failing), /outbox write failed/);
  assert.equal(await Submission.countDocuments({ userId: 'quinn' }), 0);
  assert.equal((await Participant.findOne({ userId: 'quinn' }).lean())!.submittedAt, null, 'can submit again');

  await createSubmission(input, publishContestEvent);
  assert.ok((await Participant.findOne({ userId: 'quinn' }).lean())!.submittedAt);
  const saved = await mongoose.connection.db!.collection('outbox').findOne({ key: 'quinn', type: 'submission.created.v1' });
  assert.ok(saved);
});

test('each contest has its own strike limit', { skip }, async () => {
  const [strict, lenient] = [await runningContest({ maxStrikes: 1 }), await runningContest({ maxStrikes: 6 })];
  const [strictProject, lenientProject] = [newId(), newId()];
  await enter(strict, 'quinn', strictProject);
  await enter(lenient, 'quinn', lenientProject);
  const endedAfter = async (projectId: string, strikes: number) => {
    for (let i = 0; i < strikes; i++) await recordStrike('quinn', projectId, collector().publish);
    return !!(await Attempt.findOne({ userId: 'quinn', projectId }))!.limitReachedAt;
  };
  assert.equal(await endedAfter(strictProject, 1), true);
  assert.equal(await endedAfter(lenientProject, 5), false);
  assert.equal(await endedAfter(lenientProject, 1), true);
});
