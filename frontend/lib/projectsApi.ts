import { request, send } from "./api";

export interface Code {
  html: string;
  css: string;
  js: string;
}

export interface Project extends Code {
  _id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  // Contest strikes recorded for this project (kept in step by the backend)
  warningCount?: number;
}

/** The signed-in user's projects, newest first. */
export async function fetchProjects(): Promise<Project[]> {
  const projects = await request<Project[]>("/code", { cache: "no-store" });
  if (!Array.isArray(projects)) throw new Error("Unexpected answer for the project list");
  return projects;
}

export const fetchProject = (id: string) => request<Project>(`/code/${id}`);

/** Creates the project of this name, or overwrites its code. */
export const saveProject = (project: Code & { name: string; timeLeft?: number }) =>
  request<Project>("/code/save", { method: "POST", json: project });

/** Autosave: only the files that changed. */
export const syncProject = async (id: string, changed: Partial<Code>): Promise<void> => {
  await send(`/code/sync/${id}`, { method: "PATCH", json: changed });
};

export const deleteProject = async (id: string): Promise<void> => {
  await send(`/code/${id}`, { method: "DELETE" });
};
