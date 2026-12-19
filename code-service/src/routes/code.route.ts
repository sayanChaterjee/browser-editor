import { Router, Request, Response } from 'express';
import { z } from 'zod';
import logger from '../config/logger';
import { verifyToken } from '../middlewares/auth.middleware';
import { conflictLock } from '../middlewares/lock.middleware';
import {
  allProjectsOf,
  deleteProject,
  findProjectId,
  getProject,
  listProjects,
  previewProject,
  ProjectError,
  saveProject,
  saveSchema,
  syncProject,
  syncSchema,
} from '../services/projects';

// HTTP only: who is asking, what they sent, what they get back. The work is in services/projects.ts.
const codeRouter = Router();

const projectIdOf = (req: Request) => String(req.params.projectId);

/** Answers a ProjectError with its own status; anything else is logged and a 500. */
function fail(req: Request, res: Response, error: unknown, body: object = { message: 'Server error' }) {
  if (error instanceof ProjectError) {
    res.status(error.status).json({ message: error.message });
    return;
  }
  logger.error(`[${req.method} /api/v1/code${req.path}] Error:`, error);
  res.status(500).json(body);
}

// GET / - The user's projects
codeRouter.get('/', verifyToken, async (req: Request, res: Response) => {
  try {
    const projects = await listProjects(req.userId!);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json(projects);
  } catch (error) {
    fail(req, res, error);
  }
});

// GET /:projectId - One project
codeRouter.get('/:projectId', verifyToken, async (req: Request, res: Response) => {
  try {
    res.json(await getProject(projectIdOf(req), req.userId!));
  } catch (error) {
    fail(req, res, error);
  }
});

// The project being saved, by its name. Not a string: left to the route's validation
const namedProject = async (req: Request) =>
  typeof req.body?.name === 'string' && req.body.name ? findProjectId(req.userId!, req.body.name) : undefined;

// POST /save - Create or update a project by name
codeRouter.post('/save', verifyToken, conflictLock(namedProject), async (req: Request, res: Response) => {
  try {
    res.json(await saveProject(req.userId!, saveSchema.parse(req.body), res.locals.projectId));
  } catch (error) {
    if (error instanceof z.ZodError) {
      logger.warn(`[POST /api/v1/code/save] Invalid project: ${error.errors[0].message}`);
      res.status(400).json({ errors: error.errors });
      return;
    }
    fail(req, res, error);
  }
});

// PATCH /sync/:projectId - Change part of a project
codeRouter.patch('/sync/:projectId', verifyToken, conflictLock(projectIdOf), async (req: Request, res: Response) => {
  try {
    res.json(await syncProject(projectIdOf(req), req.userId!, syncSchema.parse(req.body ?? {})));
  } catch (error) {
    if (error instanceof z.ZodError) {
      const tooBig = error.errors.some((e) => e.code === 'too_big');
      res.status(tooBig ? 413 : 400).json({ message: error.errors[0].message, errors: error.errors });
      return;
    }
    fail(req, res, error, { message: 'Incremental sync failed', error: (error as Error).message });
  }
});

// GET /preview/:projectId - The project as one HTML page, for an iframe
codeRouter.get('/preview/:projectId', verifyToken, async (req: Request, res: Response) => {
  try {
    const page = await previewProject(projectIdOf(req), req.userId!);
    res.setHeader('Content-Type', 'text/html');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(page);
  } catch (error) {
    fail(req, res, error, { message: 'Failed to generate preview' });
  }
});

// DELETE /:projectId
codeRouter.delete('/:projectId', verifyToken, async (req: Request, res: Response) => {
  try {
    await deleteProject(projectIdOf(req), req.userId!);
    res.json({ message: 'Project deleted successfully' });
  } catch (error) {
    fail(req, res, error);
  }
});

// GET /admin/projects/:userId - Any user's projects, for admins
codeRouter.get('/admin/projects/:userId', verifyToken, async (req: Request, res: Response) => {
  try {
    // The role comes from identity-service, signed into the token by the gateway
    if (req.userRole !== 'admin') {
      logger.warn(`Unauthorized access attempt to admin projects by user ${req.userId}`);
      throw new ProjectError(403, 'Forbidden: Admin access required');
    }
    res.json(await allProjectsOf(String(req.params.userId)));
  } catch (error) {
    fail(req, res, error);
  }
});

export { codeRouter };
