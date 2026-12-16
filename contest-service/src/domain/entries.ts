import { isValidObjectId } from 'mongoose';
import Attempt from '../models/attempt.model';
import Contest from '../models/contest.model';
import Participant from '../models/participant.model';
import Submission, { Flag, ISubmission } from '../models/submission.model';
import { ContestError, summary } from './contests';

/** Where a participant got to: in the room only, working (or never submitted), or entered. */
export type EntryState = 'joined' | 'started' | 'submitted';

export interface EntryRow {
  userId: string;
  // As of joining; null for people who joined before these were recorded
  name: string | null;
  email: string | null;
  state: EntryState;
  submissionId: string | null;
  joinedAt: string | null;
  submittedAt: string | null;
  timeTaken: number | null;
  strikes: number;
  flags: Flag[];
  auto: boolean;
  disqualified: boolean;
}

/** Everyone in a contest, with their entry if they have one, for admins. The code isn't included. */
export async function entriesOf(contestId: string, now = new Date()) {
  const contest = await Contest.findById(contestId);
  if (!contest) throw new ContestError(404, 'Contest not found');
  const [participants, submissions] = await Promise.all([
    Participant.find({ contestId }).sort({ joinedAt: 1 }).lean(),
    Submission.find({ contestId }).select('-html -css -js -signals').sort({ createdAt: 1 }).lean(),
  ]);
  // Strikes of people without an entry are still on their attempt
  const projects = participants.flatMap((p) => (p.projectId ? [p.projectId] : []));
  const attempts = await Attempt.find({ projectId: { $in: projects } }, { userId: 1, projectId: 1, strikeCount: 1 }).lean();
  const strikes = new Map(attempts.map((a) => [`${a.userId}:${a.projectId}`, a.strikeCount]));

  // The first one counts, as in submitEntry
  const entries = new Map<string, (typeof submissions)[number]>();
  for (const submission of submissions) {
    if (!entries.has(submission.userId)) entries.set(submission.userId, submission);
  }
  const people = new Map(participants.map((p) => [p.userId, p]));

  // Contests from before rooms have entries without participants
  const userIds = [...new Set([...people.keys(), ...entries.keys()])];
  const rows = userIds.map((userId): EntryRow => {
    const person = people.get(userId);
    const entry = entries.get(userId);
    return {
      userId,
      name: person?.name ?? null,
      email: person?.email ?? null,
      state: entry ? 'submitted' : person?.projectId ? 'started' : 'joined',
      submissionId: entry ? String(entry._id) : null,
      joinedAt: person?.joinedAt.toISOString() ?? null,
      submittedAt: entry?.createdAt.toISOString() ?? null,
      timeTaken: entry?.timeTaken ?? null,
      strikes: entry?.warningCount ?? strikes.get(`${userId}:${person?.projectId}`) ?? 0,
      flags: entry?.flags ?? [],
      auto: entry?.auto ?? false,
      disqualified: entry?.disqualified ?? person?.disqualified ?? false,
    };
  });
  return { contest: summary(contest, now), entries: rows };
}

/** One entry of the contest, with its code and review evidence. */
export async function entryOf(contestId: string, submissionId: string): Promise<ISubmission> {
  const entry = isValidObjectId(submissionId) ? await Submission.findOne({ _id: submissionId, contestId }) : null;
  if (!entry) throw new ContestError(404, 'Entry not found');
  return entry;
}

/**
 * One CSV cell. Names are chosen by users, and a spreadsheet runs a cell starting with = + - @
 * (also full-width, or after spaces) as a formula: a leading apostrophe makes it plain text.
 */
export function csvCell(value: string | number | null): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const text = /^(\s*[=+\-@＝＋－＠]|[\t\r\n])/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const COLUMNS: [string, (row: EntryRow) => string | number | null][] = [
  ['Name', (r) => r.name],
  ['Email', (r) => r.email],
  ['State', (r) => r.state],
  ['Time taken (seconds)', (r) => r.timeTaken],
  ['Strikes', (r) => r.strikes],
  ['Flags', (r) => r.flags.join('; ')],
  ['Submitted automatically', (r) => (r.auto ? 'yes' : 'no')],
  ['Disqualified', (r) => (r.disqualified ? 'yes' : 'no')],
  ['Joined at (UTC)', (r) => r.joinedAt],
  ['Submitted at (UTC)', (r) => r.submittedAt],
  ['User ID', (r) => r.userId],
  ['Entry ID', (r) => r.submissionId],
];

export function entriesCsv(rows: EntryRow[]): string {
  const lines = [COLUMNS.map(([title]) => title), ...rows.map((row) => COLUMNS.map(([, value]) => csvCell(value(row))))];
  // The byte-order mark makes Excel read it as UTF-8 (names with accents, other scripts)
  return `\uFEFF${lines.map((line) => line.join(',')).join('\r\n')}\r\n`;
}
