import mongoose from 'mongoose';
import Contest, { ICriterion, IContest, IJudge } from '../models/contest.model';
import Participant from '../models/participant.model';
import Score from '../models/score.model';
import { ContestError, isJudge, Person, phaseOf, SUBMIT_GRACE_MS, summary, targetOf } from './contests';
import { EntryRow, entriesOf, entryOf } from './entries';

/**
 * Manual grading. An admin sets a rubric and picks judges; once the contest is over, judges (and
 * admins) mark its entries, and an admin publishes the results when every entry has its marks.
 *
 * Changes to grading don't touch the contest's `updatedAt`: for a contest closed early, that is
 * when it ended (domain/finalize).
 */

const QUIET = { timestamps: false } as const;

// Entries the server submits itself arrive up to this long after the end
export const RESULTS_AFTER_MS = SUBMIT_GRACE_MS + 60_000;

async function contestOf(contestId: string): Promise<IContest> {
  const contest = await Contest.findById(contestId);
  if (!contest) throw new ContestError(404, 'Contest not found');
  return contest;
}

export const maxScoreOf = (rubric: ICriterion[]) => rubric.reduce((sum, c) => sum + c.maxPoints, 0);
const criteria = (rubric: ICriterion[]) => rubric.map(({ title, maxPoints }) => ({ title, maxPoints }));

/** Entries that count: with code, from someone who isn't disqualified. */
const counting = (entries: EntryRow[]) => entries.filter((e) => e.submissionId && !e.disqualified);
const isGraded = (entry: EntryRow, contest: IContest) => entry.scoreCount >= contest.judgesPerEntry;

export interface GradingSettings {
  rubric: ICriterion[];
  judges: IJudge[];
  judgesPerEntry: number;
}

/** The grading setup and how far it is, for admins. */
export async function gradingOf(contestId: string, now = new Date()) {
  const contest = await contestOf(contestId);
  const entries = counting((await entriesOf(contestId, now)).entries);
  return {
    rubric: criteria(contest.rubric),
    judges: contest.judges.map(({ userId, name }) => ({ userId, name })),
    judgesPerEntry: contest.judgesPerEntry,
    rubricLocked: contest.scoresSaved > 0,
    resultsPublishedAt: contest.resultsPublishedAt?.toISOString() ?? null,
    entries: entries.length,
    graded: entries.filter((e) => isGraded(e, contest)).length,
  };
}

export async function setGrading(contestId: string, settings: GradingSettings, now = new Date()) {
  const contest = await contestOf(contestId);
  if (contest.resultsPublishedAt) throw new ContestError(409, 'The results are published. Unpublish them first');

  // Someone who worked in the contest can't judge it
  const working = await Participant.find({
    contestId,
    projectId: { $ne: null },
    userId: { $in: settings.judges.map((j) => j.userId) },
  }).lean();
  if (working.length) {
    const names = settings.judges.filter((j) => working.some((p) => p.userId === j.userId)).map((j) => j.name);
    throw new ContestError(409, `Took part in this contest, so can't judge it: ${names.join(', ')}`);
  }

  const rubricChanged = JSON.stringify(criteria(contest.rubric)) !== JSON.stringify(criteria(settings.rubric));
  // Checked in the update itself: a first score saved meanwhile locks the rubric
  const updated = await Contest.updateOne(
    { _id: contestId, resultsPublishedAt: null, ...(rubricChanged && { scoresSaved: { $in: [0, null] } }) },
    { $set: settings },
    QUIET,
  );
  if (updated.matchedCount === 0) throw new ContestError(409, "The rubric can't change once scoring has started");
  return gradingOf(contestId, now);
}

/** Judges of the contest and admins, once it is over: before that, entries could leak. */
async function judging(contestId: string, judge: Person & { isAdmin: boolean }, now: Date): Promise<IContest> {
  const contest = await contestOf(contestId);
  if (!judge.isAdmin && !isJudge(contest, judge.id)) throw new ContestError(403, 'You are not a judge in this contest');
  if (phaseOf(contest, now) !== 'ended') throw new ContestError(409, 'Grading opens when the contest ends');
  return contest;
}

/** What the grading screen needs: the target, the rubric and the entries with the judge's own marks. */
export async function judgingOf(contestId: string, judge: Person & { isAdmin: boolean }, now = new Date()) {
  const contest = await judging(contestId, judge, now);
  const [{ entries }, mine] = await Promise.all([entriesOf(contestId, now), Score.find({ contestId, judgeId: judge.id }).lean()]);
  const marks = new Map(mine.map((s) => [s.submissionId, { points: s.points, comment: s.comment }]));
  return {
    contest: { ...summary(contest, now), rules: contest.rules ?? '' },
    target: targetOf(contest),
    rubric: criteria(contest.rubric),
    judgesPerEntry: contest.judgesPerEntry,
    // Where this judge starts, so several judges don't all begin with the same entry
    judgeIndex: Math.max(
      0,
      contest.judges.findIndex((j) => j.userId === judge.id),
    ),
    judgeCount: Math.max(1, contest.judges.length),
    // Names but no emails, and how many judges have marked an entry but not their marks: they
    // would sway the next one
    entries: counting(entries).map((e) => ({
      submissionId: e.submissionId!,
      name: e.name,
      userId: e.userId,
      timeTaken: e.timeTaken,
      strikes: e.strikes,
      auto: e.auto,
      scoreCount: e.scoreCount,
      mine: marks.get(e.submissionId!) ?? null,
    })),
  };
}

/** One entry's code and review signals, for a judge of its contest. */
export async function judgingEntry(contestId: string, submissionId: string, judge: Person & { isAdmin: boolean }, now = new Date()) {
  await judging(contestId, judge, now);
  return entryOf(contestId, submissionId);
}

/** Saves (or replaces) a judge's marks. The first one locks the rubric; publishing stops them all. */
export async function saveScore(
  contestId: string,
  submissionId: string,
  judge: Person & { isAdmin: boolean },
  { points, comment }: { points: number[]; comment: string },
  now = new Date(),
) {
  await judging(contestId, judge, now);
  const entry = await entryOf(contestId, submissionId);
  if (entry.userId === judge.id) throw new ContestError(403, "You can't score your own entry");

  await mongoose.connection.transaction(async (session) => {
    // Writing to the contest makes this conflict with a rubric change or publishing at the same time
    const contest = await Contest.findOneAndUpdate(
      { _id: contestId, resultsPublishedAt: null },
      { $inc: { scoresSaved: 1 } },
      { ...QUIET, session, returnDocument: 'after' },
    );
    if (!contest) throw new ContestError(409, "The results are published, so scores can't change");
    if (contest.rubric.length === 0) throw new ContestError(409, 'This contest has no rubric yet');
    if (points.length !== contest.rubric.length) throw new ContestError(400, 'Give points for every criterion');
    contest.rubric.forEach((criterion, i) => {
      if (points[i] > criterion.maxPoints) throw new ContestError(400, `${criterion.title}: at most ${criterion.maxPoints} points`);
    });
    await Score.updateOne(
      { submissionId, judgeId: judge.id },
      { $set: { contestId, judgeName: judge.name, points, comment } },
      { upsert: true, session },
    );
  });
  return { scoreCount: await Score.countDocuments({ submissionId }), mine: { points, comment } };
}

/** Shows the results to participants, or hides them again (to correct a score). */
export async function publishResults(contestId: string, published: boolean, now = new Date()) {
  const contest = await contestOf(contestId);
  if (published && !contest.resultsPublishedAt) {
    const { entries } = await entriesOf(contestId, now);
    const toGrade = counting(entries);
    const left = toGrade.filter((e) => !isGraded(e, contest)).length;
    if (phaseOf(contest, now) !== 'ended') throw new ContestError(409, 'The contest is still running');
    const closed = contest.status === 'ended' && contest.updatedAt < contest.endTime ? contest.updatedAt : contest.endTime;
    if (now.getTime() < closed.getTime() + RESULTS_AFTER_MS) {
      throw new ContestError(409, 'Last entries may still be arriving. Try again a few minutes after the end');
    }
    if (toGrade.length === 0) throw new ContestError(409, 'There are no entries to publish results for');
    if (left) throw new ContestError(409, `${left} ${left === 1 ? 'entry still needs' : 'entries still need'} grading`);
  }
  if (published !== !!contest.resultsPublishedAt) {
    await Contest.updateOne({ _id: contestId }, { $set: { resultsPublishedAt: published ? now : null } }, QUIET);
  }
  return gradingOf(contestId, now);
}

/** The leaderboard, and the user's own marks and comments. For participants, once published. */
export async function resultsFor(contestId: string, user: Person & { isAdmin: boolean }, now = new Date()) {
  const contest = await contestOf(contestId);
  if (!contest.resultsPublishedAt) throw new ContestError(404, "The results aren't published yet");
  const { entries } = await entriesOf(contestId, now);
  const me = entries.find((e) => e.userId === user.id);
  if (!me && !user.isAdmin && !isJudge(contest, user.id)) throw new ContestError(403, 'Results are for participants');
  return {
    maxScore: maxScoreOf(contest.rubric),
    leaderboard: entries
      .filter((e) => e.rank !== null)
      .sort((a, b) => a.rank! - b.rank!)
      .map((e) => ({ rank: e.rank!, name: e.name ?? 'Participant', score: e.score!, timeTaken: e.timeTaken, me: e.userId === user.id })),
    mine: me?.rank
      ? {
          rank: me.rank,
          score: me.score!,
          criteria: contest.rubric.map((c, i) => ({ title: c.title, maxPoints: c.maxPoints, points: me.points![i] })),
          // Without the judges' names
          comments: me.comments,
        }
      : null,
  };
}
