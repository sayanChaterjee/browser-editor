import type { Submission } from './adminApi';

export interface Criterion {
    title: string;
    maxPoints: number;
}

export interface Judge {
    userId: string;
    name: string;
}

export interface GradingSettings {
    rubric: Criterion[];
    judges: Judge[];
    judgesPerEntry: number;
}

export interface Grading extends GradingSettings {
    // Once there are scores
    rubricLocked: boolean;
    resultsPublishedAt: string | null;
    entries: number;
    graded: number;
}

export interface Marks {
    points: number[];
    comment: string;
}

export interface JudgingEntry {
    submissionId: string;
    userId: string;
    name: string | null;
    timeTaken: number | null;
    strikes: number;
    auto: boolean;
    scoreCount: number;
    mine: Marks | null;
}

export interface Judging {
    contest: { _id: string; title: string; rules: string; resultsPublished: boolean; maxStrikes: number; allowExternalFiles: boolean };
    target: { imageUrl: string; html: string; css: string; js: string };
    rubric: Criterion[];
    judgesPerEntry: number;
    judgeIndex: number;
    judgeCount: number;
    entries: JudgingEntry[];
}

export interface Results {
    maxScore: number;
    leaderboard: { rank: number; name: string; score: number; timeTaken: number | null; me: boolean }[];
    mine: { rank: number; score: number; criteria: (Criterion & { points: number })[]; comments: string[] } | null;
}

async function request<T>(path: string, fallback: string, put?: unknown): Promise<T> {
    const res = await fetch(`/api/v1/contest/${path}`, {
        credentials: 'include',
        ...(put !== undefined && { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(put) }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body) throw new Error(body?.message || `${fallback} (${res.status})`);
    return body;
}

export const fetchGrading = (contestId: string) =>
    request<Grading>(`${contestId}/grading`, 'Could not load the grading setup');
export const saveGrading = (contestId: string, settings: GradingSettings) =>
    request<Grading>(`${contestId}/grading`, 'Could not save the grading setup', settings);
export const publishResults = (contestId: string, published: boolean) =>
    request<Grading>(`${contestId}/results`, 'Could not change the results', { published });
export const fetchResults = (contestId: string) =>
    request<Results>(`${contestId}/results`, 'Could not load the results');
export const fetchJudging = (contestId: string) =>
    request<Judging>(`${contestId}/judging`, 'Could not load the entries');
export const fetchJudgingEntry = (contestId: string, submissionId: string) =>
    request<Submission>(`${contestId}/judging/${submissionId}`, 'Could not load the entry');
export const saveMarks = (contestId: string, submissionId: string, marks: Marks) =>
    request<{ scoreCount: number; mine: Marks }>(`${contestId}/judging/${submissionId}`, 'Could not save the score', marks);

/** 75 -> "1m 15s" */
export function duration(seconds: number) {
    const [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
    return h ? `${h}h ${m}m ${s}s` : m ? `${m}m ${s}s` : `${s}s`;
}
