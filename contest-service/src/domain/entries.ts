import { isValidObjectId } from 'mongoose';
import Attempt from '../models/attempt.model';
import Contest, { ICriterion } from '../models/contest.model';
import Participant from '../models/participant.model';
import Score from '../models/score.model';
import Submission, { Flag, ISubmission } from '../models/submission.model';
import { ContestError, summary } from './contests';
import { averageOf, ranksOf } from './ranking';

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
  // Grading: how many judges marked it, their average (per criterion and in total), and the
  // rank once it has all the marks it needs
  scoreCount: number;
  points: number[] | null;
  score: number | null;
  rank: number | null;
  comments: string[];
}

/** Everyone in a contest, with their entry and its score if they have them, for admins. The code isn't included. */
export async function entriesOf(contestId: string, now = new Date()) {
  const contest = await Contest.findById(contestId);
  if (!contest) throw new ContestError(404, 'Contest not found');
  const [participants, submissions, scores] = await Promise.all([
    Participant.find({ contestId }).sort({ joinedAt: 1 }).lean(),
    Submission.find({ contestId }).select('-html -css -js -signals').sort({ createdAt: 1 }).lean(),
    Score.find({ contestId }).sort({ createdAt: 1 }).lean(),
  ]);
  const marksOf = new Map<string, typeof scores>();
  for (const score of scores) marksOf.set(score.submissionId, [...(marksOf.get(score.submissionId) ?? []), score]);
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
    const marks = (entry && marksOf.get(String(entry._id))) ?? [];
    const average = averageOf(marks);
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
      scoreCount: marks.length,
      points: average?.points ?? null,
      score: average?.score ?? null,
      rank: null,
      comments: marks.flatMap((m) => m.comment || []),
    };
  });
  const ranks = ranksOf(rows, contest.judgesPerEntry);
  for (const row of rows) row.rank = ranks.get(row.userId) ?? null;
  return { contest: summary(contest, now), rubric: contest.rubric, entries: rows };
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

type Column = [string, (row: EntryRow) => string | number | null];
const COLUMNS: Column[] = [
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

/** The entry list as CSV; a contest with a rubric gets ranks, scores and a column per criterion. */
export function entriesCsv(rows: EntryRow[], rubric: ICriterion[] = []): string {
  const grading: Column[] =
    rubric.length === 0
      ? []
      : [
          ['Rank', (r) => r.rank],
          [`Score (of ${rubric.reduce((sum, c) => sum + c.maxPoints, 0)})`, (r) => r.score],
          ...rubric.map((c, i): Column => [`${c.title} (of ${c.maxPoints})`, (r) => r.points?.[i] ?? null]),
          ['Judges', (r) => r.scoreCount],
          ['Comments', (r) => r.comments.join('\n')],
        ];
  const columns = [...COLUMNS.slice(0, 3), ...grading, ...COLUMNS.slice(3)];
  const lines = [columns.map(([title]) => csvCell(title)), ...rows.map((row) => columns.map(([, value]) => csvCell(value(row))))];
  // The byte-order mark makes Excel read it as UTF-8 (names with accents, other scripts)
  return `\uFEFF${lines.map((line) => line.join(',')).join('\r\n')}\r\n`;
}
