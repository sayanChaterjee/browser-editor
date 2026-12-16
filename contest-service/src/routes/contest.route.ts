import { Router, Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { requireAdmin, requireUser } from '../middlewares/userContext.middleware';
import Contest from '../models/contest.model';
import { z } from 'zod';
import logger from '../config/logger';
import { ContestError, join, listForUser, liveContest, question, room, setProject, summary } from '../domain/contests';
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
    const { entries } = await entriesOf(id);
    logger.info(`Entries of contest ${id} exported by ${req.userContext!.id}`);
    return { id, csv: entriesCsv(entries) };
}, (res, { id, csv }) => {
    res.type('text/csv').attachment(`contest-${id}-entries.csv`).send(csv);
}));

// GET /contest/:id/entries/:submissionId - One entry with its code and review evidence (Admin)
contestRouter.get('/:id/entries/:submissionId', requireAdmin, forContest((id, req) => entryOf(id, String(req.params.submissionId))));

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

// DELETE /contest/:id - Delete a contest (Admin)
contestRouter.delete('/:id', requireAdmin, async (req: Request, res: Response): Promise<any> => {
    try {
        const { id } = req.params;
        const contest = await Contest.findByIdAndDelete(id);

        if (!contest) {
            return res.status(404).json({ message: 'Contest not found' });
        }

        res.json({ message: 'Contest deleted successfully' });
    } catch (error) {
        logger.error(`[DELETE /api/v1/contest/${req.params.id}] Error:`, error);
        res.status(500).json({ message: 'Server error' });
    }
});

export { contestRouter };
