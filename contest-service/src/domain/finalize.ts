import type { PublishContestEvent } from '../events/publisher';
import logger from '../config/logger';
import Attempt from '../models/attempt.model';
import Contest, { IContest } from '../models/contest.model';
import Participant, { IParticipant } from '../models/participant.model';
import { lastSavedCode, storeEntry, STRIKE_GRACE_MS } from './attempts';
import { AlreadySubmittedError, SUBMIT_GRACE_MS } from './contests';

/**
 * Submits for participants whose browser didn't: the page was closed, the connection or the
 * server failed at time-up, or they ran out of strikes and never sent their code. Their entry is
 * the code last saved with a heartbeat (about once a minute, and when the page closes).
 */

// How far back to look for contests with entries missing (e.g. the service was down at the end)
const LOOK_BACK_MS = 24 * 3600_000;

const plus = (date: Date, ms: number) => new Date(date.getTime() + ms);

/** When a contest stopped taking work: its end, or earlier if an admin closed it. */
function closedAt(contest: IContest): Date {
  return contest.status === 'ended' && contest.updatedAt < contest.endTime ? contest.updatedAt : contest.endTime;
}

async function submitLastSaved(
  contest: IContest,
  me: IParticipant,
  cutOff: Date,
  publish: PublishContestEvent,
  now: Date,
): Promise<boolean> {
  try {
    const saved = await lastSavedCode(me.userId, me.projectId!, cutOff);
    if (!saved) return false; // never sent any code
    await storeEntry(contest, me, saved, publish, { workedUntil: saved.at, now, auto: true });
    return true;
  } catch (err) {
    // Theirs arrived at the same moment: that one counts
    if (!(err instanceof AlreadySubmittedError)) {
      logger.error(`Could not submit for user ${me.userId} in contest ${contest._id}: ${(err as Error).message}`);
    }
    return false;
  }
}

/** One pass over the open entries; returns how many it submitted. Safe to run in parallel. */
export async function submitMissingEntries(publish: PublishContestEvent, now = new Date()): Promise<number> {
  const since = plus(now, -LOOK_BACK_MS);
  const contests = await Contest.find({
    startTime: { $lte: now },
    $or: [
      { status: 'active', endTime: { $gte: since } },
      { status: 'ended', updatedAt: { $gte: since } },
    ],
  });

  let submitted = 0;
  for (const contest of contests) {
    const open = await Participant.find({ contestId: String(contest._id), projectId: { $ne: null }, submittedAt: null }).lean();
    if (open.length === 0) continue;

    const deadline = plus(closedAt(contest), SUBMIT_GRACE_MS);
    if (now > deadline) {
      for (const me of open) if (await submitLastSaved(contest, me, deadline, publish, now)) submitted++;
      continue;
    }

    // Still running: only those out of strikes
    const struckOut = await Attempt.find(
      { projectId: { $in: open.map((me) => me.projectId!) }, limitReachedAt: { $lt: plus(now, -STRIKE_GRACE_MS) } },
      { userId: 1, projectId: 1, limitReachedAt: 1 },
    ).lean();
    for (const { userId, projectId, limitReachedAt } of struckOut) {
      const me = open.find((p) => p.userId === userId && p.projectId === projectId);
      if (me && (await submitLastSaved(contest, me, plus(limitReachedAt!, STRIKE_GRACE_MS), publish, now))) submitted++;
    }
  }
  return submitted;
}

/** Runs submitMissingEntries every `everyMs`; returns a function that stops it. */
export function startSubmittingMissingEntries(publish: PublishContestEvent, onSubmitted: (count: number) => void, everyMs = 30_000) {
  let running: Promise<void> | null = null;
  const pass = async () => {
    try {
      const count = await submitMissingEntries(publish);
      if (count === 0) return;
      logger.info(`Submitted the last saved code of ${count} participant(s)`);
      onSubmitted(count);
    } catch (err) {
      logger.error(`Submitting missing entries failed: ${(err as Error).message}`);
    }
  };
  const timer = setInterval(() => {
    running ??= pass().finally(() => {
      running = null;
    });
  }, everyMs);
  return async () => {
    clearInterval(timer);
    await running;
  };
}
