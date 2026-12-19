import { Router, Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { recordStrike, submitEntry } from '../domain/attempts';
import { recordActivity } from '../domain/activity';
import { ContestError } from '../domain/contests';
import { replayFor, saveSnapshot, snapshotCode } from '../domain/replay';
import { outboxRelay, publishContestEvent } from '../events/publisher';
import Contest from '../models/contest.model';
import Submission from '../models/submission.model';
import logger from '../config/logger';
import { heartbeatsRecorded, strikesRecorded, submissionFlags, submissionsCreated } from '../config/metrics';
import { requireAdmin, requireUser } from '../middlewares/userContext.middleware';

// Submissions, anti-cheat strikes and contest heartbeats.

const attemptRouter = Router();
attemptRouter.use(requireUser);

// One file of code: bounded like a project's
const file = z.string().max(500_000);

const submissionSchema = z.object({
  projectId: z.string().refine(isValidObjectId, 'projectId must be a project id'),
  contestId: z.string().refine(isValidObjectId, 'contestId must be a contest id'),
  html: file.optional(),
  css: file.optional(),
  js: file.optional(),
});

// POST /submissions - Submit the contest entry (201). One per participant: sent again, it
// answers 200 with the stored one, so the editor can safely retry
attemptRouter.post('/submissions', async (req: Request, res: Response) => {
  const parsed = submissionSchema.safeParse(req.body);
  if (!parsed.success) {
    return void res.status(400).json({ errors: parsed.error.errors });
  }
  let submission, created;
  try {
    ({ submission, created } = await submitEntry({ ...parsed.data, userId: req.userContext!.id }, publishContestEvent));
    void outboxRelay.wake(); // committed: send the event now rather than at the next tick
  } catch (error) {
    if (error instanceof ContestError) return void res.status(error.status).json({ message: error.message });
    throw error;
  }
  if (created) {
    submissionsCreated.inc();
    for (const flag of submission.flags) submissionFlags.inc({ flag });
  }
  logger.info(
    `${created ? '' : 'Repeated: '}Submission ${submission._id} for project ${submission.projectId}${submission.flags.length ? ` flagged: ${submission.flags.join(', ')}` : ''}`,
  );
  // The review evidence is for admins: telling contestants which signals they tripped would
  // teach them what to avoid
  const receipt: Record<string, unknown> = submission.toObject();
  for (const reviewOnly of ['signals', 'flags', 'fingerprint']) delete receipt[reviewOnly];
  res.status(created ? 201 : 200).json(receipt);
});

// Bounds per heartbeat (15 s): far above what anyone types, small enough to keep totals sane
const MAX_CHARS_PER_BEAT = 200_000;
const count = z.number().int().min(0).max(MAX_CHARS_PER_BEAT).default(0);
const activitySchema = z.object({
  typedChars: count,
  pastedChars: count,
  pasteCount: count,
  largestPaste: count,
  startChars: z.number().int().min(0).max(5_000_000).optional(),
  codeChars: z.number().int().min(0).max(5_000_000).optional(),
  // The code itself, about once a minute
  snapshot: z.object({ html: file, css: file, js: file }).optional(),
});

// POST /activity/:projectId - Contest heartbeat: what was typed and pasted since the last one
attemptRouter.post('/activity/:projectId', async (req: Request, res: Response) => {
  const projectId = String(req.params.projectId);
  const parsed = activitySchema.safeParse(req.body ?? {});
  if (!isValidObjectId(projectId) || !parsed.success) {
    res.status(400).json({ message: 'Invalid activity report' });
    return;
  }
  const { snapshot, ...delta } = parsed.data;
  await recordActivity(req.userContext!.id, projectId, delta);
  if (snapshot) await saveSnapshot(req.userContext!.id, projectId, snapshot);
  heartbeatsRecorded.inc();
  res.status(204).end();
});

// POST /strikes/:projectId - Record an anti-cheat strike (e.g. the user left the contest tab)
attemptRouter.post('/strikes/:projectId', async (req: Request, res: Response) => {
  const projectId = String(req.params.projectId);
  if (!isValidObjectId(projectId)) {
    return void res.status(400).json({ message: 'Invalid project id' });
  }
  const strikeCount = await recordStrike(req.userContext!.id, projectId, publishContestEvent);
  void outboxRelay.wake();
  strikesRecorded.inc();
  logger.info(`Strike ${strikeCount} for project ${projectId}`);
  // Same response shape as the old code-service /warning route
  res.json({ warningCount: strikeCount });
});

// GET /admin/submissions/:userId - Every submission of a user (admin dashboard)
attemptRouter.get('/admin/submissions/:userId', requireAdmin, async (req: Request, res: Response) => {
  const submissions = await Submission.find({ userId: req.params.userId }).sort({ createdAt: -1 });
  // The preview shows an entry under its contest's rule on outside files
  const allowing = new Set((await Contest.distinct('_id', { allowExternalFiles: true })).map(String));
  res.json(submissions.map((s) => ({ ...s.toObject(), allowExternalFiles: allowing.has(String(s.contestId)) })));
});

// Turns ContestError into its status (404s for unknown submissions or snapshots)
const answer = (load: (req: Request) => Promise<unknown>) => async (req: Request, res: Response) => {
  try {
    res.json(await load(req));
  } catch (error) {
    if (!(error instanceof ContestError)) throw error;
    res.status(error.status).json({ message: error.message });
  }
};

// GET /admin/replay/:submissionId - How a submission came about: timeline and snapshot list
attemptRouter.get(
  '/admin/replay/:submissionId',
  requireAdmin,
  answer((req) => replayFor(String(req.params.submissionId))),
);

// GET /admin/replay/:submissionId/snapshots/:snapshotId - The code at one moment
attemptRouter.get(
  '/admin/replay/:submissionId/snapshots/:snapshotId',
  requireAdmin,
  answer((req) => snapshotCode(String(req.params.submissionId), String(req.params.snapshotId))),
);

export { attemptRouter };
