import { randomUUID } from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { errorBody } from '@ceditor/common';
import redis, { redisUp } from '../config/redis';
import logger from '../config/logger';

// Longer than any save takes; frees the project if the service stops while holding its lock
const LOCK_SECONDS = 15;
// A save takes milliseconds, so one that meets another (the Save button during an autosave)
// waits for it rather than failing
const WAIT_MS = 1000;
const POLL_MS = 50;

// Deletes the lock only if it is still ours: after LOCK_SECONDS someone else may hold it
const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0`;

/**
 * One save per project at a time, whichever route it comes through: a sync reads the current
 * code, changes part of it and writes it all back, so another save in between would be lost.
 *
 * `projectIdOf` finds the project's id (kept in res.locals.projectId). A project that doesn't
 * exist yet is locked by its name. Keys include the user, so nobody can block someone else's.
 */
export const conflictLock =
  (projectIdOf: (req: Request) => string | undefined | Promise<string | undefined>) =>
  async (req: Request, res: Response, next: NextFunction) => {
    // Without Redis there is no lock to take; saves go straight to MongoDB meanwhile
    if (!redisUp()) return next();

    try {
      const projectId = await projectIdOf(req);
      res.locals.projectId = projectId;
      const lockKey = `lock:${req.userId}:${projectId ? `project:${projectId}` : `name:${req.body?.name}`}`;
      const owner = randomUUID();
      const take = () => redis.set(lockKey, owner, 'EX', LOCK_SECONDS, 'NX');

      const giveUpAt = Date.now() + WAIT_MS;
      let acquired = await take();
      while (!acquired && Date.now() < giveUpAt) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        acquired = await take();
      }
      if (!acquired) {
        logger.warn(`Conflict detected: ${lockKey} is still being saved by another request.`);
        return res.status(409).json(errorBody(409, 'This project is being saved somewhere else right now. Wait a moment and try again.'));
      }

      // 'close' follows every response, finished or not. Never throws: a rejected release would
      // be an unhandled rejection (process exit); without Redis the lock simply expires.
      const release = () => void redis.eval(RELEASE, 1, lockKey, owner).catch(() => {});
      if (res.destroyed)
        release(); // the client left while waiting
      else res.on('close', release);

      next();
    } catch (error) {
      logger.error('Locking middleware failed:', error);
      next(); // Fallback to allowing save if redis fails
    }
  };
