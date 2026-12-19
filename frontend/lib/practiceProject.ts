import { fetchProject, fetchProjects, type Code, type Project } from "./projectsApi";
import { getAllLocalProjects, getLocalProject, type LocalProject } from "./indexedDB";
import { isContestProject } from "./session";
import { INITIAL_CSS, INITIAL_HTML, INITIAL_JS } from "../utils/constants";

/** Which project practice opens, and which copy of its code. */

export const STARTER: Code = { html: INITIAL_HTML, css: INITIAL_CSS, js: INITIAL_JS };

// A new user's starter project is created asynchronously after sign-up (code-service handles
// the user.registered.v1 event), and on Render's free tier a sleeping code-service can take up
// to a minute to wake up and process it. So for a brand-new account an empty project list is
// re-checked for up to a minute before the user is asked to create a project; older accounts
// with no projects get the dialog straight away.
const NEW_ACCOUNT_MS = 5 * 60 * 1000;
const STARTER_PROJECT_WAIT_MS = 60_000;
const STARTER_PROJECT_POLL_MS = 2_000;

export const isNewAccount = (createdAt?: string) =>
  !!createdAt && Date.now() - new Date(createdAt).getTime() < NEW_ACCOUNT_MS;

export async function listProjects(waitForStarterProject: boolean, onWaiting: () => void): Promise<Project[]> {
  let projects = await fetchProjects();
  // Counted from the first answer: on a cold start that request alone can take most of a minute
  const deadline = Date.now() + STARTER_PROJECT_WAIT_MS;
  while (waitForStarterProject && projects.length === 0 && Date.now() < deadline) {
    onWaiting();
    await new Promise((resolve) => setTimeout(resolve, STARTER_PROJECT_POLL_MS));
    projects = await fetchProjects();
  }
  return projects;
}

/** This browser's copy of the project to open, if it has one: the newest practice project. */
export async function localProjectToOpen(userId: string, requestedId: string | null): Promise<LocalProject | undefined> {
  const local = (await getAllLocalProjects(userId)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (requestedId) return local.find((p) => p.id === requestedId);
  return local.find((p) => !isContestProject(p.name)) ?? local[0];
}

/**
 * The project to open from the server's list: the requested one (fetched by itself), or the one
 * already open, or the newest practice project (a finished contest's only if that's all).
 */
export async function projectToOpen(projects: Project[], requestedId: string | null, openId?: string): Promise<Project> {
  const requested = requestedId && projects.find((p) => p._id === requestedId);
  if (requested) {
    return fetchProject(requested._id).catch((err) => {
      console.error("Failed to fetch full project details", err);
      return requested;
    });
  }
  return projects.find((p) => p._id === openId) ?? projects.find((p) => !isContestProject(p.name)) ?? projects[0];
}

/** The project's code: this browser's copy when that is newer, else the server's. */
export async function latestCode(project: Project, userId: string): Promise<Code> {
  const local = await getLocalProject(project._id, userId);
  if (local && new Date(local.updatedAt) > new Date(project.updatedAt)) return local;
  return {
    html: project.html?.trim() ? project.html : STARTER.html,
    css: project.css || STARTER.css,
    js: project.js || STARTER.js,
  };
}
