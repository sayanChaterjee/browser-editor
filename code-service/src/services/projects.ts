import jsonpatch, { Operation } from 'fast-json-patch';
import { z } from 'zod';
import { HttpError } from '@ceditor/common';
import Project, { IProject } from '../models/project.model';
import logger from '../config/logger';
import { cacheLookups, redisFallbacks } from '../config/metrics';
import { MAX_FILE_CHARS } from '../middlewares/body.middleware';
import { CodeUtils } from '../utils/codeUtils';
import {
  bufferedEdit,
  bufferEdit,
  cachedList,
  cachedProject,
  cachedProjectId,
  cacheList,
  cacheProject,
  Content,
  forgetProject,
  ProjectRecord,
  withLatestEdits,
} from './projectCache';
import { contentUpdate, writeThrough } from './writeThrough';

/** Projects: reading, saving (write-behind), previewing and deleting them. Knows nothing of HTTP
 *  beyond the status of the HttpErrors it throws. */

const notFound = () => new HttpError(404, 'Project not found');

const TOO_LONG = `Each file can be at most ${MAX_FILE_CHARS / 1000} KB`;
const file = z.string().max(MAX_FILE_CHARS, TOO_LONG);
const files = { html: file.optional(), css: file.optional(), js: file.optional() };

export const saveSchema = z.object({
  name: z.string().min(1, 'Project name is required').optional(),
  ...files,
  timeLeft: z.number().optional(),
});
export const syncSchema = z.object({ ...files, patches: z.array(z.any()).optional() });
const filesSchema = z.object(files);

/** The user's projects, newest first. */
export async function listProjects(userId: string): Promise<ProjectRecord[]> {
  const fromCache = await cachedList(userId);
  cacheLookups.inc({ cache: 'list', result: fromCache ? 'hit' : 'miss' });
  if (fromCache) return withLatestEdits(fromCache);

  const projects = (await allProjectsOf(userId)).map((p) => p.toJSON());
  await cacheList(userId, projects);
  return withLatestEdits(projects);
}

/** Straight from MongoDB, for admins: without edits the flusher hasn't written yet. */
export const allProjectsOf = (userId: string): Promise<IProject[]> => Project.find({ userId }).sort({ updatedAt: -1 }).exec();

export async function getProject(projectId: string, userId: string): Promise<ProjectRecord> {
  const fromCache = await cachedProject(projectId, userId);
  cacheLookups.inc({ cache: 'project', result: fromCache ? 'hit' : 'miss' });
  if (fromCache) return (await withLatestEdits([fromCache]))[0];

  const project = (await ownProject(projectId, userId)).toJSON();
  await cacheProject(projectId, project);
  return (await withLatestEdits([project]))[0];
}

async function ownProject(projectId: string, userId: string): Promise<IProject> {
  const project = await Project.findById(projectId);
  if (!project || project.userId !== userId) throw notFound();
  return project;
}

/** Current content, checked to be the user's: the buffer if there is one, else MongoDB. */
async function currentContent(projectId: string, userId: string): Promise<Content> {
  const buffer = await bufferedEdit(projectId);
  if (buffer) {
    if (buffer.userId !== userId) {
      logger.warn(`Buffered project ${projectId} belongs to someone else, access denied`);
      throw notFound();
    }
    const { html, css, js, updatedAt } = buffer;
    return { html, css, js, updatedAt };
  }
  const { html, css, js, contentUpdatedAt, updatedAt } = await ownProject(projectId, userId);
  return { html, css, js, updatedAt: (contentUpdatedAt ?? updatedAt).toISOString() };
}

/** Resolves a project's id from its name without a MongoDB read on the hot save path. */
export async function findProjectId(userId: string, name: string): Promise<string | undefined> {
  const cachedId = await cachedProjectId(userId, name);
  if (cachedId) return cachedId;

  const project = await Project.findOne({ userId, name }, { _id: 1 }).lean();
  return project?._id.toString();
}

/**
 * Creates or updates the user's project of this name. `knownId` is its id when already looked up.
 * Call with the project locked (conflictLock).
 */
export async function saveProject(userId: string, { name, html, css, js, timeLeft }: z.infer<typeof saveSchema>, knownId?: string) {
  if (!name) throw new HttpError(400, 'Project name is required');

  // Unknown to the lock means new, or created by the save it waited for: look again
  let projectId = knownId ?? (await findProjectId(userId, name));
  const content: Content = { html: html || '', css: css || '', js: js || '', updatedAt: new Date().toISOString() };

  // A new project is created in MongoDB once, to get its id
  const created = !projectId;
  if (!projectId) {
    projectId = (await Project.create({ userId, name, ...contentUpdate(content), timeLeft }))._id.toString();
  }

  const buffered = await bufferEdit(projectId, userId, content, name);
  if (!buffered) {
    // Write-through while Redis is down (a project created just now already has this content)
    redisFallbacks.inc({ operation: 'save' });
    if (!created) await writeThrough(projectId, userId, content);
  }
  return { ...content, userId, name, _id: projectId, status: buffered ? 'saved_to_cache' : 'saved_to_db' };
}

function applyPatches(document: Content & { userId: string }, patches: Operation[]) {
  try {
    return jsonpatch.applyPatch(document, patches).newDocument;
  } catch {
    throw new HttpError(400, "The patches don't fit the project's current code");
  }
}

/**
 * Changes part of a project: whole files, or RFC 6902 patches. Answers with what changed.
 * Call with the project locked (conflictLock): it reads the current content and writes it back.
 */
export async function syncProject(projectId: string, userId: string, { patches, html, css, js }: z.infer<typeof syncSchema>) {
  const hasFiles = html !== undefined || css !== undefined || js !== undefined;
  if (!hasFiles && !patches) {
    throw new HttpError(400, 'Invalid sync data: either patches or fragments must be provided');
  }

  const current = await currentContent(projectId, userId);
  const updatedAt = new Date().toISOString();
  let next: Content;
  let changed: Partial<Content> & { userId?: string };
  if (hasFiles) {
    changed = {
      ...(html !== undefined && { html }),
      ...(css !== undefined && { css }),
      ...(js !== undefined && { js }),
      updatedAt,
    };
    next = { ...current, ...changed, updatedAt };
  } else {
    const patched = applyPatches({ ...current, userId }, patches as Operation[]);
    // Only the code can be patched: never the owner, and never into something other than text
    const code = filesSchema.parse({ html: patched.html, css: patched.css, js: patched.js });
    next = { html: code.html ?? '', css: code.css ?? '', js: code.js ?? '', updatedAt };
    changed = { ...next, userId };
  }
  if ([next.html, next.css, next.js].some((content) => (content?.length ?? 0) > MAX_FILE_CHARS)) {
    throw new HttpError(413, TOO_LONG);
  }

  const buffered = await bufferEdit(projectId, userId, next);
  if (!buffered) {
    // Write-through while Redis is down
    redisFallbacks.inc({ operation: 'save' });
    await writeThrough(projectId, userId, next);
  }
  return { ...changed, status: buffered ? 'synced_fragment' : 'synced_to_db' };
}

/** The project as one HTML page, for an iframe. */
export async function previewProject(projectId: string, userId: string): Promise<string> {
  const { html, css, js } = await currentContent(projectId, userId);
  return CodeUtils.generateFullPreview(html || '', css || '', js || '');
}

export async function deleteProject(projectId: string, userId: string): Promise<void> {
  const project = await Project.findOneAndDelete({ _id: projectId, userId });
  if (!project) throw notFound();
  await forgetProject(projectId, userId, project.name);
}
