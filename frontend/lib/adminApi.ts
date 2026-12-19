import { request, send } from './api';

export interface User {
    _id: string;
    id: string;
    name: string;
    warningCount: number;
    createdAt: string;
    email?: string;
    isAdmin?: boolean;
    banned?: boolean;
    // "admin" users reach the admin pages; owners (identity-service ADMIN_EMAILS) always are
    role?: 'user' | 'admin';
    isOwner?: boolean;
}

export interface Submission {
    _id: string;
    userId: string;
    projectId: string;
    html: string;
    css: string;
    js: string;
    timeLeft: number;
    timeTaken?: number;
    // Submitted by the server from the last saved code, not by the user
    auto?: boolean;
    warningCount?: number;
    // Set while the user is banned
    disqualified?: boolean;
    // Its contest's rule (only in a user's submission list)
    allowExternalFiles?: boolean;
    // Review evidence from contest-service (absent on submissions made before it existed)
    signals?: SubmissionSignals | null;
    flags?: SubmissionFlag[];
    createdAt: string;
    updatedAt: string;
}

export type SubmissionFlag =
    | 'missing-heartbeats'
    | 'offline'
    | 'large-paste'
    | 'code-without-typing'
    | 'similar-submission'
    | 'matches-target';

export interface SubmissionSignals {
    heartbeats: number;
    expectedHeartbeats: number;
    gaps: number;
    offlineSeconds: number;
    typedChars: number;
    pastedChars: number;
    pasteCount: number;
    largestPaste: number;
    unexplainedChars: number;
    similarity: { score: number; submissionId: string; userId: string } | null;
    targetSimilarity: number;
}

export interface Project {
    _id: string;
    userId: string;
    name: string;
    html: string;
    css: string;
    js: string;
    timeLeft: number;
    warningCount?: number;
    createdAt: string;
    updatedAt: string;
}

export const fetchAllUsers = () =>
    request<User[]>('/user/all', { fallback: 'Failed to fetch users' });

// Ban signs the user out everywhere immediately and blocks sign-in; unban lifts the block.
export const setUserBanned = (userId: string, banned: boolean) =>
    request<User>(`/user/admin/${userId}/${banned ? 'ban' : 'unban'}`, { method: 'POST', fallback: `Failed to ${banned ? 'ban' : 'unban'} user` });

// Promote or demote; takes effect at the user's next request (the role is in their token)
export const setUserRole = (userId: string, role: 'user' | 'admin') =>
    request<User>(`/user/admin/${userId}/role`, { method: 'POST', json: { role }, fallback: 'Failed to change role' });

export interface ReplayPoint {
    at: string;
    typed: number;
    pasted: number;
    largestPaste: number;
    chars: number | null;
}

/** How a submission came about (contest-service domain/replay): no code, just the outline. */
export interface Replay {
    submission: { _id: string; submittedAt: string; timeTaken: number; chars: number; flags: string[] };
    contest: { title: string; startTime: string; endTime: string; allowExternalFiles: boolean } | null;
    timeline: ReplayPoint[];
    snapshots: { _id: string; at: string; chars: number }[];
}

export const fetchReplay = (submissionId: string) =>
    request<Replay>(`/contest/admin/replay/${submissionId}`, { fallback: 'Failed to load the replay' });

export const fetchSnapshotCode = (submissionId: string, snapshotId: string) =>
    request<{ html: string; css: string; js: string }>(`/contest/admin/replay/${submissionId}/snapshots/${snapshotId}`, { fallback: 'Failed to load the snapshot' });

export const fetchUserProjectsAdmin = (userId: string) =>
    request<Project[]>(`/code/admin/projects/${userId}`, { fallback: 'Failed to fetch projects' });

export const fetchUserSubmissionsAdmin = (userId: string) =>
    request<Submission[]>(`/contest/admin/submissions/${userId}`, { fallback: 'Failed to fetch submissions' });

export interface Contest {
    _id: string;
    title: string;
    rules?: string;
    startTime: string;
    endTime: string;
    imageUrl?: string;
    html?: string;
    css?: string;
    js?: string;
    // The strike that ends the contest for a participant
    maxStrikes: number;
    allowExternalFiles: boolean;
    status: 'pending' | 'active' | 'ended';
    createdAt: string;
    updatedAt: string;
}

/** What the contest form sends; an empty field is cleared. */
export type ContestInput = Pick<Contest, 'title' | 'rules' | 'startTime' | 'endTime' | 'imageUrl' | 'html' | 'css' | 'js' | 'maxStrikes' | 'allowExternalFiles'>;

/** Someone in a contest, with the numbers of their entry if they have one (no code). */
export interface ContestEntry {
    userId: string;
    name: string | null;
    email: string | null;
    state: 'joined' | 'started' | 'submitted';
    submissionId: string | null;
    joinedAt: string | null;
    submittedAt: string | null;
    timeTaken: number | null;
    strikes: number;
    flags: SubmissionFlag[];
    auto: boolean;
    disqualified: boolean;
    // The judges' average; the rank once the entry has all the scores it needs
    scoreCount: number;
    score: number | null;
    rank: number | null;
}

export const fetchContestEntries = async (contestId: string): Promise<ContestEntry[]> =>
    (await request<{ entries: ContestEntry[] }>(`/contest/${contestId}/entries`, { fallback: 'Failed to load the entries' })).entries;

export const fetchContestEntry = (contestId: string, submissionId: string) =>
    request<Submission>(`/contest/${contestId}/entries/${submissionId}`, { fallback: 'Failed to load the entry' });

/** Saves the entry list as a file. Fetched first, so a failure shows an error, not a broken file. */
export async function downloadEntriesCsv(contest: Contest): Promise<void> {
    const res = await send(`/contest/${contest._id}/entries.csv`, { fallback: 'Failed to export the entries' });
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = `${contest.title} entries.csv`;
    link.click();
    URL.revokeObjectURL(url);
}

export const fetchAllContests = () =>
    request<Contest[]>('/contest/all', { fallback: 'Failed to fetch contests' });

export const createContest = (data: ContestInput) =>
    request<Contest>('/contest', { method: 'POST', json: data, fallback: 'Failed to create contest' });

export const updateContest = (id: string, data: ContestInput) =>
    request<Contest>(`/contest/${id}`, { method: 'PUT', json: data, fallback: 'Failed to update contest' });

export const updateContestStatus = (id: string, status: 'pending' | 'active' | 'ended') =>
    request<Contest>(`/contest/${id}/status`, { method: 'PATCH', json: { status }, fallback: 'Failed to update contest status' });

export const deleteContest = (id: string) =>
    request<{ message: string }>(`/contest/${id}`, { method: 'DELETE', fallback: 'Failed to delete contest' });
