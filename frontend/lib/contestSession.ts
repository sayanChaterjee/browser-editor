import { isTemporary } from "./api";
import { fetchQuestion, linkProject, submitEntry, type Entry, type Question } from "./contestApi";
import { getLocalProject } from "./indexedDB";
import { fetchProject, saveProject, type Code } from "./projectsApi";
import { fetchProfile } from "./userApi";
import { INITIAL_CSS, INITIAL_HTML, INITIAL_JS } from "../utils/constants";

// Submitting: temporary failures are retried for this long. The server accepts entries until
// 2 minutes after the end, and returns the stored one if a retry arrives twice.
const SUBMIT_RETRY_MS = 105_000;

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Sends the entry until it is stored, the server refuses it, or time is up for retrying. */
export async function submitUntilStored(entry: Entry, onRetry: () => void): Promise<void> {
  const giveUpAt = Date.now() + SUBMIT_RETRY_MS;
  for (let attempt = 0; ; attempt++) {
    try {
      return await submitEntry(entry);
    } catch (err) {
      // 1, 2, 4, 8, then 10 s, each with some randomness so retries don't arrive together either
      const wait = Math.min(10_000, 1000 * 2 ** attempt) * (0.75 + Math.random() / 2);
      if (!isTemporary(err) || Date.now() + wait > giveUpAt) throw err;
      onRetry();
      await sleep(wait);
    }
  }
}

/**
 * The id of the participant's contest project: the one already linked, or a new one linked now
 * (the server keeps the first link, so two tabs end up in the same project).
 */
async function contestProject(contest: { _id: string; title: string }, linked: string | null): Promise<string> {
  if (linked) return linked;
  // Saved by name, so the name carries the contest id: it can never overwrite a practice
  // project. lib/session's isContestProject recognises it.
  const name = `${contest.title} · contest ${contest._id.slice(-4)}`;
  const created = await saveProject({ name, html: INITIAL_HTML, css: INITIAL_CSS, js: INITIAL_JS });
  return (await linkProject(contest._id, created._id)).projectId;
}

export interface ContestSetup {
  userId: string;
  projectId: string;
  projectName: string;
  code: Code;
  question: Question;
  strikes: number;
}

/** Everything the workspace needs: who I am, my contest project with its code, and the question. */
export async function setUpContest(contest: { _id: string; title: string }, linked: string | null): Promise<ContestSetup> {
  const profile = await fetchProfile();
  const userId = profile.id || profile.email;
  const projectId = await contestProject(contest, linked);
  const [project, question] = await Promise.all([fetchProject(projectId), fetchQuestion(contest._id)]);
  // A newer copy in this browser (it saves more often) wins
  const local = await getLocalProject(projectId, userId);
  const newer = local && new Date(local.updatedAt) > new Date(project.updatedAt);
  return {
    userId,
    projectId,
    projectName: project.name,
    code: newer
      ? { html: local.html, css: local.css, js: local.js }
      : { html: project.html || INITIAL_HTML, css: project.css || INITIAL_CSS, js: project.js || INITIAL_JS },
    question,
    strikes: project.warningCount ?? 0,
  };
}
