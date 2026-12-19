import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { HttpError, invalidBody } from '@ceditor/common';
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
  saveProject,
  saveSchema,
  syncProject,
  syncSchema,
} from '../services/projects';

// HTTP only: who is asking, what they sent, what they get back. The work is in services/projects.ts,
// and what goes wrong is answered by the shared errorHandler (app.ts).
const codeRouter = Router();

const projectIdOf = (req: Request) => String(req.params.projectId);

// GET / - The user's projects
codeRouter.get('/', verifyToken, async (req: Request, res: Response) => {
  const projects = await listProjects(req.userId!);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.json(projects);
});

// GET /:projectId - One project
codeRouter.get('/:projectId', verifyToken, async (req: Request, res: Response) => {
  res.json(await getProject(projectIdOf(req), req.userId!));
});

// The project being saved, by its name. Not a string: left to the route's validation
const namedProject = async (req: Request) =>
  typeof req.body?.name === 'string' && req.body.name ? findProjectId(req.userId!, req.body.name) : undefined;

// POST /save - Create or update a project by name
codeRouter.post('/save', verifyToken, conflictLock(namedProject), async (req: Request, res: Response) => {
  res.json(await saveProject(req.userId!, saveSchema.parse(req.body), res.locals.projectId));
});

// PATCH /sync/:projectId - Change part of a project
codeRouter.patch('/sync/:projectId', verifyToken, conflictLock(projectIdOf), async (req: Request, res: Response) => {
  try {
    res.json(await syncProject(projectIdOf(req), req.userId!, syncSchema.parse(req.body ?? {})));
  } catch (error) {
    // Too long a file is a 413 here
    if (error instanceof z.ZodError && error.issues.some((issue) => issue.code === 'too_big')) throw invalidBody(error.issues, 413);
    throw error;
  }
});

// GET /preview/:projectId - The project as one HTML page, for an iframe
codeRouter.get('/preview/:projectId', verifyToken, async (req: Request, res: Response) => {
  const page = await previewProject(projectIdOf(req), req.userId!);
  res.setHeader('Content-Type', 'text/html');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(page);
});

// DELETE /:projectId
codeRouter.delete('/:projectId', verifyToken, async (req: Request, res: Response) => {
  await deleteProject(projectIdOf(req), req.userId!);
  res.json({ message: 'Project deleted successfully' });
});

// GET /admin/projects/:userId - Any user's projects, for admins
codeRouter.get('/admin/projects/:userId', verifyToken, async (req: Request, res: Response) => {
  // The role comes from identity-service, signed into the token by the gateway
  if (req.userRole !== 'admin') {
    logger.warn(`Unauthorized access attempt to admin projects by user ${req.userId}`);
    throw new HttpError(403, 'Forbidden: Admin access required');
  }
  res.json(await allProjectsOf(String(req.params.userId)));
});

export { codeRouter };
