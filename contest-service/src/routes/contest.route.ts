import { Router, Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { requireAdmin, requireUser } from '../middlewares/userContext.middleware';
import Contest from '../models/contest.model';
import { z } from 'zod';
import logger from '../config/logger';
import { ContestError, join, listForUser, liveContest, phaseOf, question, room, setProject, summary } from '../domain/contests';
import { gradingOf, judgingEntry, judgingOf, publishResults, resultsFor, saveScore, setGrading } from '../domain/grading';
import { deleteContest } from '../domain/deletion';
import { entriesCsv, entriesOf, entryOf } from '../domain/entries';

const contestRouter = Router();
contestRouter.use(requireUser);

const date = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'Must be a valid date');

const createContestSchema = z.object({
    title: z.string().min(1, 'Title is required'),
    rules: z.string().trim().max(5000, 'Rules can be at most 5000 characters').optional(),
    startTime: date,
    endTime: date,
    imageUrl: z.string().url('Must be a valid URL').optional().or(z.literal('')),
    html: z.string().optional(),
    css: z.string().optional(),
    js: z.string().optional(),
    maxStrikes: z.number().int('The strike limit must be a whole number').min(1, 'The strike limit must be at least 1').max(20, 'The strike limit can be at most 20').optional(),
    allowExternalFiles: z.boolean().optional(),
}).refine((c) => Date.parse(c.endTime) > Date.parse(c.startTime), { message: 'The end must be after the start', path: ['endTime'] });

const updateStatusSchema = z.object({
    status: z.enum(['pending', 'active', 'ended']),
});

// Runs a handler for one contest (`:id`), turning ContestError into its HTTP status
const forContest = <T>(handler: (contestId: string, req: Request) => Promise<T>, send = (res: Response, body: T) => void res.json(body)) =>
    async (req: Request, res: Response) => {
        const contestId = String(req.params.id);
        if (!isValidObjectId(contestId)) {
            res.status(404).json({ message: 'Contest not found' });
            return;
        }
        try {
            send(res, await handler(contestId, req));
        } catch (error) {
            if (error instanceof ContestError) {
                res.status(error.status).json({ message: error.message });
                return;
            }
            logger.error(`[${req.method} /contest/${contestId}${req.path}] Error:`, error);
            res.status(500).json({ message: 'Server error' });
        }
    };

// GET /contest/list - Published contests (live, upcoming, past) with the user's standing in each
contestRouter.get('/list', async (req: Request, res: Response) => {
    res.json(await listForUser(req.userContext!.id));
});

// GET /contest/:id/room - Schedule, server time, participant count and the user's place
contestRouter.get('/:id/room', forContest((id, req) => room(id, req.userContext!.id)));

// POST /contest/:id/join - Enter the room (before or during the contest)
contestRouter.post('/:id/join', forContest((id, req) => join(id, req.userContext!)));

// GET /contest/:id/question - The target to build, once the contest has started
contestRouter.get('/:id/question', forContest((id, req) => question(id, req.userContext!.id)));

// PUT /contest/:id/project - Link the project the user works in during the contest
const projectSchema = z.object({ projectId: z.string().refine(isValidObjectId, 'projectId must be a project id') });
contestRouter.put('/:id/project', forContest(async (id, req) => {
    const parsed = projectSchema.safeParse(req.body);
    if (!parsed.success) throw new ContestError(400, 'projectId must be a project id');
    return setProject(id, req.userContext!.id, parsed.data.projectId);
}));

// GET /contest/active - The contest live now, without the question (participants get it from /question)
contestRouter.get('/active', async (req: Request, res: Response): Promise<any> => {
    try {
        const activeContest = await liveContest();
        if (!activeContest) {
            return res.status(404).json({ message: 'No active contest' });
        }
        res.json(summary(activeContest));
    } catch (error) {
        logger.error('[GET /api/v1/contest/active] Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// GET /contest/all - Get all contests (Admin)
contestRouter.get('/all', requireAdmin, async (req: Request, res: Response): Promise<any> => {
    try {
        const contests = await Contest.find().sort({ createdAt: -1 });
        res.json(contests);
    } catch (error) {
        logger.error('[GET /api/v1/contest/all] Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// GET /contest/:id/entries - Everyone who joined, with their entry's numbers but no code (Admin)
contestRouter.get('/:id/entries', requireAdmin, forContest((id) => entriesOf(id)));

// GET /contest/:id/entries.csv - The same list as a spreadsheet, with names and emails (Admin)
contestRouter.get('/:id/entries.csv', requireAdmin, forContest(async (id, req) => {
    const { entries, rubric } = await entriesOf(id);
    logger.info(`Entries of contest ${id} exported by ${req.userContext!.id}`);
    return { id, csv: entriesCsv(entries, rubric) };
}, (res, { id, csv }) => {
    res.type('text/csv').attachment(`contest-${id}-entries.csv`).send(csv);
}));

// GET /contest/:id/entries/:submissionId - One entry with its code and review evidence (Admin)
contestRouter.get('/:id/entries/:submissionId', requireAdmin, forContest((id, req) => entryOf(id, String(req.params.submissionId))));

// A body that must match `schema`; its first problem becomes the 400's message
const parseBody = <T extends z.ZodTypeAny>(schema: T, req: Request): z.infer<T> => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new ContestError(400, parsed.error.errors[0].message);
    return parsed.data;
};

const gradingSchema = z.object({
    rubric: z.array(z.object({
        title: z.string().trim().min(1, 'Every criterion needs a name').max(100),
        maxPoints: z.number().int('Points must be whole numbers').min(1, 'Points must be at least 1').max(100, 'Points can be at most 100'),
    })).max(20, 'A rubric can have at most 20 criteria'),
    judges: z.array(z.object({ userId: z.string().min(1).max(100), name: z.string().trim().min(1).max(200) })).max(50, 'A contest can have at most 50 judges')
        .refine((judges) => new Set(judges.map((j) => j.userId)).size === judges.length, 'A judge is listed twice'),
    judgesPerEntry: z.number().int().min(1).max(2),
});
const scoreSchema = z.object({
    points: z.array(z.number().min(0, 'Points can\'t be negative').multipleOf(0.5, 'Points go in steps of 0.5')).max(20),
    comment: z.string().trim().max(2000, 'Comments can be at most 2000 characters').default(''),
});
const resultsSchema = z.object({ published: z.boolean() });

// GET /contest/:id/grading - Rubric, judges and progress (Admin)
contestRouter.get('/:id/grading', requireAdmin, forContest((id) => gradingOf(id)));

// PUT /contest/:id/grading - Set the rubric (until scoring starts) and judges (Admin)
contestRouter.put('/:id/grading', requireAdmin, forContest((id, req) => setGrading(id, parseBody(gradingSchema, req))));

// PUT /contest/:id/results - Publish the results, or take them back (Admin)
contestRouter.put('/:id/results', requireAdmin, forContest(async (id, req) => {
    const { published } = parseBody(resultsSchema, req);
    const grading = await publishResults(id, published);
    logger.info(`Results of contest ${id} ${published ? 'published' : 'unpublished'} by ${req.userContext!.id}`);
    return grading;
}));

// GET /contest/:id/results - Leaderboard and the user's own marks, once published (participants)
contestRouter.get('/:id/results', forContest((id, req) => resultsFor(id, req.userContext!)));

// GET /contest/:id/judging - The grading screen's data (the contest's judges, and admins)
contestRouter.get('/:id/judging', forContest((id, req) => judgingOf(id, req.userContext!)));

// GET /contest/:id/judging/:submissionId - One entry's code (the contest's judges, and admins)
contestRouter.get('/:id/judging/:submissionId', forContest((id, req) => judgingEntry(id, String(req.params.submissionId), req.userContext!)));

// PUT /contest/:id/judging/:submissionId - Save the judge's marks for an entry
contestRouter.put('/:id/judging/:submissionId', forContest((id, req) =>
    saveScore(id, String(req.params.submissionId), req.userContext!, parseBody(scoreSchema, req))));

// POST /contest - Create a new contest (Admin)
contestRouter.post('/', requireAdmin, async (req: Request, res: Response): Promise<any> => {
    try {
        const data = createContestSchema.parse(req.body);
        const newContest = await Contest.create({
            title: data.title,
            rules: data.rules,
            startTime: new Date(data.startTime),
            endTime: new Date(data.endTime),
            imageUrl: data.imageUrl,
            html: data.html,
            css: data.css,
            js: data.js,
            maxStrikes: data.maxStrikes,
            allowExternalFiles: data.allowExternalFiles,
            status: 'pending' // default
        });
        res.status(201).json(newContest);
    } catch (error) {
        logger.error('[POST /api/v1/contest] Error:', error);
        if (error instanceof z.ZodError) {
            return res.status(400).json({ message: error.errors[0].message, errors: error.errors });
        }
        res.status(500).json({ message: 'Server error' });
    }
});

// PATCH /contest/:id/status - Update contest status (Admin)
contestRouter.patch('/:id/status', requireAdmin, async (req: Request, res: Response): Promise<any> => {
    try {
        const { id } = req.params;
        const { status } = updateStatusSchema.parse(req.body);

        const contest = await Contest.findByIdAndUpdate(
            id,
            { status },
            { new: true }
        );

        if (!contest) {
            return res.status(404).json({ message: 'Contest not found' });
        }

        res.json(contest);
    } catch (error) {
        logger.error(`[PATCH /api/v1/contest/${req.params.id}/status] Error:`, error);
        if (error instanceof z.ZodError) {
            return res.status(400).json({ message: error.errors[0].message, errors: error.errors });
        }
        res.status(500).json({ message: 'Server error' });
    }
});

// PUT /contest/:id - Update contest details (Admin)
contestRouter.put('/:id', requireAdmin, async (req: Request, res: Response): Promise<any> => {
    try {
        const { id } = req.params;
        const data = createContestSchema.parse(req.body);

        const current = await Contest.findById(id);
        if (!current) {
            return res.status(404).json({ message: 'Contest not found' });
        }
        // Everyone plays by the limit they started with
        const started = ['live', 'ended'].includes(phaseOf(current));
        if (started && data.maxStrikes !== undefined && data.maxStrikes !== current.maxStrikes) {
            return res.status(409).json({ message: 'The strike limit can\'t change once the contest has started' });
        }

        const contest = await Contest.findByIdAndUpdate(
            id,
            {
                title: data.title,
                startTime: new Date(data.startTime),
                endTime: new Date(data.endTime),
                // Left out means empty: otherwise a cleared image link would stay
                rules: data.rules ?? '',
                imageUrl: data.imageUrl ?? '',
                html: data.html ?? '',
                css: data.css ?? '',
                js: data.js ?? '',
                // These two stay as they are when left out
                maxStrikes: data.maxStrikes,
                allowExternalFiles: data.allowExternalFiles,
            },
            { new: true }
        );

        if (!contest) {
            return res.status(404).json({ message: 'Contest not found' });
        }

        res.json(contest);
    } catch (error) {
        logger.error(`[PUT /api/v1/contest/${req.params.id}] Error:`, error);
        if (error instanceof z.ZodError) {
            return res.status(400).json({ message: error.errors[0].message, errors: error.errors });
        }
        res.status(500).json({ message: 'Server error' });
    }
});

// DELETE /contest/:id - Delete a contest and everything recorded in it, unless it is live (Admin)
contestRouter.delete('/:id', requireAdmin, forContest(async (id, req) => {
    const deleted = await deleteContest(id);
    logger.info(`Contest ${id} deleted by ${req.userContext!.id}: ${JSON.stringify(deleted)}`);
    return { message: 'Contest deleted successfully', deleted };
}));

export { contestRouter };
