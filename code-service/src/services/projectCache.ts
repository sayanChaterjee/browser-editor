import redis, { redisUp } from '../config/redis';
import logger from '../config/logger';
import { redisFallbacks } from '../config/metrics';

/**
 * What Redis holds about projects: the write-behind buffer of unflushed edits, cached reads and
 * name -> id lookups. MongoDB is the source of truth; everything here works without Redis.
 */

/** A project as the API returns it: from MongoDB, or from JSON in a cache. */
export interface ProjectRecord {
  _id: unknown;
  userId: string;
  name: string;
  html: string;
  css: string;
  js: string;
  updatedAt: Date | string;
  contentUpdatedAt?: Date | string;
}

/** The full content of a project after an edit. */
export interface Content {
  html: string;
  css: string;
  js: string;
  updatedAt: string; // ISO time of the edit
}

const LIST_TTL = 300; // the list is more dynamic
const PROJECT_TTL = 3600;
const PROJECT_ID_TTL = 3600;
const BUFFER_TTL = 3600;
const SNAPSHOTS_KEPT = 5;

const listKey = (userId: string) => `user:projects:${userId}`;
const projectKey = (projectId: string) => `project:${projectId}`;
const bufferKey = (projectId: string) => `project:buffer:${projectId}`;
const snapshotsKey = (projectId: string) => `project:${projectId}:snapshots`;
const idsKey = (userId: string) => `user:project-ids:${userId}`;
const DIRTY = 'dirty_projects'; // picked up by the flusher worker

// Redis is a cache for reads: when it's down, or a call fails, reads use MongoDB alone.
async function fromRedis<T>(op: () => Promise<T>): Promise<T | null> {
  if (!redisUp()) return null;
  try {
    return await op();
  } catch (err) {
    logger.warn(`Redis call failed, using MongoDB: ${(err as Error).message}`);
    return null;
  }
}

async function cached(key: string): Promise<unknown> {
  const json = await fromRedis(() => redis.get(key));
  return json ? JSON.parse(json) : null;
}

async function cache(key: string, value: unknown, ttl: number): Promise<void> {
  if (!(await fromRedis(() => redis.set(key, JSON.stringify(value), 'EX', ttl)))) {
    redisFallbacks.inc({ operation: 'read' });
  }
}

export async function cachedList(userId: string): Promise<ProjectRecord[] | null> {
  const list = await cached(listKey(userId));
  if (!list) return null;
  if (Array.isArray(list)) return list;
  logger.warn('Cached project list is not an array, discarding it');
  await fromRedis(() => redis.del(listKey(userId)));
  return null;
}

export const cacheList = (userId: string, projects: unknown[]) => cache(listKey(userId), projects, LIST_TTL);

/** The cached project, if it is this user's. */
export async function cachedProject(projectId: string, userId: string): Promise<ProjectRecord | null> {
  const project = (await cached(projectKey(projectId))) as ProjectRecord | null;
  if (!project) return null;
  if (project.userId === userId) return project;
  logger.warn(`Cached project ${projectId} belongs to someone else, discarding it`);
  await fromRedis(() => redis.del(projectKey(projectId)));
  return null;
}

export const cacheProject = (projectId: string, project: unknown) => cache(projectKey(projectId), project, PROJECT_TTL);

export const cachedProjectId = (userId: string, name: string) => fromRedis(() => redis.hget(idsKey(userId), name));

/** The unflushed edit of a project: its full content and owner. */
export async function bufferedEdit(projectId: string): Promise<Record<string, string> | null> {
  const buffer = await fromRedis(() => redis.hgetall(bufferKey(projectId)));
  return buffer && Object.keys(buffer).length > 0 ? buffer : null;
}

const BUFFER_FIELDS = ['html', 'css', 'js', 'updatedAt'] as const;

// MongoDB (and the project caches built from it) lags behind the write-behind buffer until
// the flusher runs, so reads overlay the buffered content on top.
export async function withLatestEdits<T extends ProjectRecord>(projects: T[]): Promise<T[]> {
  if (projects.length === 0) return projects;

  const pipeline = redis.pipeline();
  projects.forEach((p) => pipeline.hgetall(bufferKey(String(p._id))));
  const results = await fromRedis(() => pipeline.exec());
  if (!results) return projects;

  return projects.map((project, i) => {
    const [err, buffer] = results[i] as [Error | null, Record<string, string>];
    if (err || !buffer || buffer.userId !== project.userId) return project;
    // A buffer no newer than MongoDB's content predates a save written straight to MongoDB
    if (project.contentUpdatedAt && new Date(buffer.updatedAt) <= new Date(project.contentUpdatedAt)) return project;

    const merged = { ...project };
    for (const field of BUFFER_FIELDS) {
      if (buffer[field] !== undefined) merged[field] = buffer[field];
    }
    return merged;
  });
}

/**
 * Buffers an edit, marks the project dirty for the flusher and keeps a snapshot, in one atomic
 * round trip. `name` is given by saves, which find their project by it: they also refresh its id
 * and drop the cached list. False when Redis couldn't take it (save to MongoDB instead).
 */
export async function bufferEdit(projectId: string, userId: string, content: Content, name?: string): Promise<boolean> {
  if (!redisUp()) return false;
  const { html, css, js, updatedAt } = content;
  const writes = redis
    .multi()
    .hset(bufferKey(projectId), { html, css, js, updatedAt, userId })
    .sadd(DIRTY, projectId)
    .lpush(snapshotsKey(projectId), JSON.stringify({ html, css, js, timestamp: updatedAt }))
    .ltrim(snapshotsKey(projectId), 0, SNAPSHOTS_KEPT - 1);
  if (name !== undefined) {
    writes
      .expire(bufferKey(projectId), BUFFER_TTL)
      .hset(idsKey(userId), name, projectId)
      .expire(idsKey(userId), PROJECT_ID_TTL)
      .del(listKey(userId));
  }
  try {
    await writes.exec();
    return true;
  } catch (err) {
    logger.warn(`Redis unavailable, saving to MongoDB: ${(err as Error).message}`);
    return false;
  }
}

/** Drops every copy of a deleted project (while Redis is down it can't serve any). */
export const forgetProject = (projectId: string, userId: string, name: string) =>
  fromRedis(() =>
    redis
      .multi()
      .del(projectKey(projectId), bufferKey(projectId), listKey(userId))
      .srem(DIRTY, projectId)
      .hdel(idsKey(userId), name)
      .exec(),
  );
