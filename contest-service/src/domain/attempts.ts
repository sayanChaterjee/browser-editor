import mongoose from 'mongoose';
import type { PublishContestEvent } from '../events/publisher';
import Attempt from '../models/attempt.model';
import Contest, { DEFAULT_MAX_STRIKES, IContest } from '../models/contest.model';
import Participant, { IParticipant } from '../models/participant.model';
import Snapshot from '../models/snapshot.model';
import Submission, { ISubmission } from '../models/submission.model';
import { assessSubmission, THRESHOLDS } from './activity';
import { AlreadySubmittedError, checkSubmission, ContestError, markSubmitted } from './contests';
import { fingerprint, similarity, submissionCode } from './similarity';

// After the strike that ends the contest for a participant (its maxStrikes), the editor has this long to submit; then the last code saved by then is the entry
export const STRIKE_GRACE_MS = 60_000;

/** The strike limit of the contest this project is used in. */
async function maxStrikesFor(userId: string, projectId: string): Promise<number> {
  const me = await Participant.findOne({ userId, projectId }, { contestId: 1 }).sort({ joinedAt: -1 }).lean();
  const contest = me && (await Contest.findById(me.contestId, { maxStrikes: 1 }));
  return contest?.maxStrikes ?? DEFAULT_MAX_STRIKES;
}

/**
 * Records an anti-cheat strike on the user's attempt and returns the new total. The strike and
 * its event are one transaction (transactional outbox): neither is saved without the other.
 */
export async function recordStrike(userId: string, projectId: string, publish: PublishContestEvent, now = new Date()): Promise<number> {
  const maxStrikes = await maxStrikesFor(userId, projectId);
  return mongoose.connection.transaction(async (session) => {
    const attempt = await Attempt.findOneAndUpdate(
      { userId, projectId },
      { $inc: { strikeCount: 1 } },
      { upsert: true, new: true, session },
    );
    if (attempt.strikeCount >= maxStrikes && !attempt.limitReachedAt) {
      attempt.limitReachedAt = now;
      await attempt.save({ session });
    }
    await publish(
      'strike.recorded.v1',
      {
        userId,
        projectId,
        strikeCount: attempt.strikeCount,
        recordedAt: now.toISOString(),
      },
      session,
    );
    return attempt.strikeCount;
  });
}

export interface SubmissionInput {
  userId: string;
  projectId: string;
  contestId: string;
  html?: string;
  css?: string;
  js?: string;
}

/** Seconds the participant worked: from opening the contest until `until` (at most its end). */
function secondsWorked(contest: IContest, me: IParticipant, until: Date): number {
  const from = me.startedAt ?? new Date(Math.max(me.joinedAt.getTime(), contest.startTime.getTime()));
  const to = Math.min(until.getTime(), contest.endTime.getTime());
  return Math.max(0, Math.round((to - from.getTime()) / 1000));
}

/** The code as last saved (with a heartbeat) up to `until`. */
export function lastSavedCode(userId: string, projectId: string, until: Date) {
  return Snapshot.findOne({ userId, projectId, at: { $lte: until } })
    .sort({ at: -1 })
    .lean();
}

/**
 * A participant's entry: stores it once. Sending it again (the response got lost, a second tab)
 * returns the stored one with `created: false`; it can't be replaced.
 */
export async function submitEntry(input: SubmissionInput, publish: PublishContestEvent, now = new Date()) {
  const { contestId, userId } = input;
  const existing = () => Submission.findOne({ contestId, userId }).sort({ createdAt: 1 });
  const before = await existing();
  if (before) return { submission: before, created: false };
  try {
    return { submission: await createSubmission(input, publish, now), created: true };
  } catch (err) {
    const other = err instanceof AlreadySubmittedError ? await existing() : null;
    if (!other) throw err;
    return { submission: other, created: false };
  }
}

/** Checks a submission against the contest's rules, then stores it. */
export async function createSubmission(input: SubmissionInput, publish: PublishContestEvent, now = new Date()): Promise<ISubmission> {
  const { contestId, userId, projectId } = input;
  const { contest, me } = await checkSubmission(contestId, userId, projectId, now);

  // Out of strikes: what was saved by then counts, whatever the browser sends later
  const attempt = await Attempt.findOne({ userId, projectId }, { limitReachedAt: 1 }).lean();
  const cutOff = attempt?.limitReachedAt ? new Date(attempt.limitReachedAt.getTime() + STRIKE_GRACE_MS) : null;
  if (cutOff && now > cutOff) {
    const saved = await lastSavedCode(userId, projectId, cutOff);
    if (!saved) throw new ContestError(409, 'Your contest ended when you ran out of strikes');
    return storeEntry(contest, me, saved, publish, { workedUntil: saved.at, now, auto: true });
  }
  return storeEntry(contest, me, input, publish, { workedUntil: now, now, auto: false });
}

/**
 * Stores an entry with the attempt's strike count and the evidence a reviewer needs: activity
 * signals, similarity to other entries and to the contest's target, and the flags they raise.
 * Nothing about it is taken from the browser except the code. Everything it needs is in this
 * service, so submitting works even if code-service is down.
 */
export async function storeEntry(
  contest: IContest,
  me: IParticipant,
  files: { html?: string; css?: string; js?: string },
  publish: PublishContestEvent,
  { workedUntil, now, auto }: { workedUntil: Date; now: Date; auto: boolean },
): Promise<ISubmission> {
  const contestId = String(contest._id);
  const { userId } = me;
  const projectId = me.projectId!;
  const attempt = await Attempt.findOne({ userId, projectId }).lean();
  const timeTaken = secondsWorked(contest, me, workedUntil);
  const code = submissionCode(files);
  const print = fingerprint(code);

  // Other users' entries in the same contest
  const others = print.length
    ? await Submission.find({ contestId, userId: { $ne: userId } })
        .select('userId signals fingerprint')
        .lean()
    : [];
  const scored = others
    .map((other) => ({ other, score: Math.round(similarity(print, other.fingerprint) * 100) / 100 }))
    .sort((a, b) => b.score - a.score);
  const closest =
    scored[0] && scored[0].score > 0
      ? { score: scored[0].score, submissionId: String(scored[0].other._id), userId: scored[0].other.userId }
      : null;

  const { signals, flags } = assessSubmission({
    activity: attempt?.activity,
    timeTakenSeconds: timeTaken,
    finalChars: code.length - 2, // without the two separators submissionCode adds
    similarity: closest,
    targetSimilarity: similarity(print, fingerprint(submissionCode(contest))),
  });

  // The participant's "submitted" mark, the submission and the event are one transaction
  const submission = await mongoose.connection.transaction(async (session) => {
    await markSubmitted(contestId, userId, now, session);
    const [created] = await Submission.create(
      [
        {
          userId,
          projectId,
          contestId,
          html: files.html,
          css: files.css,
          js: files.js,
          timeLeft: Math.max(0, Math.round((contest.endTime.getTime() - workedUntil.getTime()) / 1000)),
          timeTaken,
          auto,
          disqualified: me.disqualified ?? false,
          warningCount: attempt?.strikeCount ?? 0,
          signals,
          flags,
          fingerprint: print,
        },
      ],
      { session },
    );
    await publish(
      'submission.created.v1',
      {
        submissionId: String(created._id),
        userId: created.userId,
        projectId: created.projectId,
        contestId: created.contestId,
        timeTakenSeconds: created.timeTaken,
        strikeCount: created.warningCount,
        submittedAt: created.createdAt.toISOString(),
      },
      session,
    );
    return created;
  });

  // A copy implicates both entries: earlier ones it matches get the match too, unless they
  // already show a closer one
  const matches = scored.filter(({ other, score }) => score >= THRESHOLDS.similarity && score > (other.signals?.similarity?.score ?? 0));
  await Promise.all(
    matches.map(({ other, score }) =>
      Submission.updateOne(
        { _id: other._id },
        {
          $set: { 'signals.similarity': { score, submissionId: String(submission._id), userId: submission.userId } },
          $addToSet: { flags: 'similar-submission' },
        },
      ),
    ),
  );

  return submission;
}

/** Ban/unban (user.banned.v1 / user.unbanned.v1): flags or clears all of the user's submissions. */
export async function setDisqualified(userId: string, disqualified: boolean): Promise<number> {
  // Contests still open: an entry submitted for them later (domain/finalize) gets the flag too
  await Participant.updateMany({ userId }, { $set: { disqualified } });
  // Only submissions whose flag changes, so a redelivered event touches nothing
  const result = await Submission.updateMany({ userId, disqualified: { $ne: disqualified } }, { $set: { disqualified } });
  return result.modifiedCount;
}
