import { request, send } from "./api";
import type { Code } from "./projectsApi";

type Phase = "upcoming" | "live" | "ended";

export interface ContestRow {
  _id: string;
  title: string;
  startTime: string;
  endTime: string;
  phase: Phase;
  joined: boolean;
  submitted: boolean;
  judging: boolean;
  resultsPublished: boolean;
}

export interface ContestLists {
  live: ContestRow[];
  upcoming: ContestRow[];
  past: ContestRow[];
  judging: ContestRow[];
}

export interface Room {
  contest: {
    _id: string;
    title: string;
    startTime: string;
    endTime: string;
    phase: Phase;
    rules?: string;
    resultsPublished?: boolean;
    maxStrikes: number;
    allowExternalFiles: boolean;
  };
  serverTime: string;
  participants: number;
  judging?: boolean;
  me: { joinedAt: string; projectId: string | null; strikeCount: number; submittedAt: string | null } | null;
}

export interface Question extends Code {
  imageUrl: string;
}

export interface Entry extends Code {
  contestId: string;
  projectId: string;
}

/** What was typed and pasted since the last report (hooks/useContestActivity). */
export interface ActivityReport {
  typedChars: number;
  pastedChars: number;
  pasteCount: number;
  largestPaste: number;
  startChars?: number;
  codeChars: number;
  snapshot?: Code;
}

export const fetchContests = () => request<ContestLists>("/contest/list", { fallback: "Could not load contests" });

const roomError = { fallback: "Could not load the contest" };
export const fetchRoom = (contestId: string) => request<Room>(`/contest/${contestId}/room`, roomError);
export const joinRoom = (contestId: string) => request<Room>(`/contest/${contestId}/join`, { method: "POST", ...roomError });

export const fetchQuestion = (contestId: string) => request<Question>(`/contest/${contestId}/question`);

/** Links the participant's project. The server keeps the first one linked, and answers with it. */
export const linkProject = (contestId: string, projectId: string) =>
  request<{ projectId: string }>(`/contest/${contestId}/project`, { method: "PUT", json: { projectId } });

/** Records a strike; answers with the server's total. */
export const recordStrike = (projectId: string) =>
  request<{ warningCount: number }>(`/contest/strikes/${projectId}`, {
    method: "POST",
    keepalive: true, // also when the strike is for leaving the page
  });

const activityPath = (projectId: string) => `/contest/activity/${projectId}`;
export const reportActivity = async (projectId: string, report: ActivityReport): Promise<void> => {
  await send(activityPath(projectId), { method: "POST", json: report });
};
/** For the window closing: a beacon outlives the page. */
export const beaconActivity = (projectId: string, report: ActivityReport) =>
  navigator.sendBeacon(`/api/v1${activityPath(projectId)}`, new Blob([JSON.stringify(report)], { type: "application/json" }));

/** Submits the entry. Sent twice, the server answers with the one it stored first. */
export const submitEntry = async (entry: Entry): Promise<void> => {
  await send("/contest/submissions", { method: "POST", json: entry });
};
