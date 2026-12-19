import mongoose, { ClientSession } from 'mongoose';
import Attempt from '../models/attempt.model';
import Contest from '../models/contest.model';
import Participant from '../models/participant.model';
import Score from '../models/score.model';
import Snapshot from '../models/snapshot.model';
import Submission from '../models/submission.model';
import { ContestError, phaseOf } from './contests';

/**
 * Deleting a contest deletes everything recorded in it: participants, entries, scores, and the
 * strikes, activity and code snapshots of the projects used in it. The projects themselves are
 * the students' own (code-service) and stay.
 */

// Models of different documents, used only for what they share
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModel = mongoose.Model<any>;

export interface ContestData {
  participants: number;
  submissions: number;
  scores: number;
  attempts: number;
  snapshots: number;
}

type Work = { userId: string; projectId: string };

/** The projects people used in these contests and in no other (strikes and snapshots are per project). */
async function workIn(contestIds: string[], session?: ClientSession): Promise<Work[]> {
  const fields = { _id: 0, userId: 1, projectId: 1 };
  const find = async (filter: object) =>
    [
      ...(await Participant.find({ ...filter, projectId: { $ne: null } }, fields, { session }).lean()),
      ...(await Submission.find(filter, fields, { session }).lean()),
    ].map(({ userId, projectId }): Work => ({ userId, projectId: projectId! }));
  const key = (work: Work) => `${work.userId}:${work.projectId}`;

  const mine = new Map((await find({ contestId: { $in: contestIds } })).map((work) => [key(work), work]));
  const projectIds = [...mine.values()].map((work) => work.projectId);
  // `$nin` also matches entries from before contests were recorded (contestId null)
  for (const other of await find({ contestId: { $nin: contestIds }, projectId: { $in: projectIds } })) mine.delete(key(other));
  return [...mine.values()];
}

/** What these contests left behind: deletes it, or only counts it (`write: false`). */
export async function removeContestData(contestIds: string[], write: boolean, session?: ClientSession): Promise<ContestData> {
  const work = await workIn(contestIds, session);
  const inContest = { contestId: { $in: contestIds } };
  // An empty $or is an error
  const ofWork = work.length ? { $or: work } : { _id: { $in: [] } };
  // One after the other: a transaction can't run operations in parallel
  const remove = async (model: AnyModel, filter: object) =>
    write ? (await model.deleteMany(filter, { session })).deletedCount : model.countDocuments(filter, { session });
  return {
    snapshots: await remove(Snapshot, ofWork),
    attempts: await remove(Attempt, ofWork),
    scores: await remove(Score, inContest),
    submissions: await remove(Submission, inContest),
    participants: await remove(Participant, inContest),
  };
}

/** Deletes a contest with all its data, in one transaction. Not while it is live. */
export async function deleteContest(contestId: string, now = new Date()): Promise<ContestData> {
  return mongoose.connection.transaction(async (session) => {
    const contest = await Contest.findById(contestId, null, { session });
    if (!contest) throw new ContestError(404, 'Contest not found');
    if (phaseOf(contest, now) === 'live') throw new ContestError(409, 'This contest is live. End it before deleting it');
    const deleted = await removeContestData([contestId], true, session);
    await contest.deleteOne({ session });
    return deleted;
  });
}

/** Contests that were deleted when deleting left their data behind (scripts/delete-orphaned-contest-data). */
export async function deletedContestsWithData(): Promise<string[]> {
  const named = new Set<string>();
  for (const model of [Participant, Submission, Score] as AnyModel[]) {
    for (const id of await model.distinct('contestId', { contestId: { $ne: null } })) named.add(String(id));
  }
  const existing = new Set((await Contest.distinct('_id')).map(String));
  return [...named].filter((id) => !existing.has(id));
}
