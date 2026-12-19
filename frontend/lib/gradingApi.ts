import type { Submission } from './adminApi';
import { request } from './api';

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

const contest = <T>(path: string, fallback: string, put?: unknown) =>
    request<T>(`/contest/${path}`, { fallback, ...(put !== undefined && { method: 'PUT', json: put }) });

export const fetchGrading = (contestId: string) =>
    contest<Grading>(`${contestId}/grading`, 'Could not load the grading setup');
export const saveGrading = (contestId: string, settings: GradingSettings) =>
    contest<Grading>(`${contestId}/grading`, 'Could not save the grading setup', settings);
export const publishResults = (contestId: string, published: boolean) =>
    contest<Grading>(`${contestId}/results`, 'Could not change the results', { published });
export const fetchResults = (contestId: string) =>
    contest<Results>(`${contestId}/results`, 'Could not load the results');
export const fetchJudging = (contestId: string) =>
    contest<Judging>(`${contestId}/judging`, 'Could not load the entries');
export const fetchJudgingEntry = (contestId: string, submissionId: string) =>
    contest<Submission>(`${contestId}/judging/${submissionId}`, 'Could not load the entry');
export const saveMarks = (contestId: string, submissionId: string, marks: Marks) =>
    contest<{ scoreCount: number; mine: Marks }>(`${contestId}/judging/${submissionId}`, 'Could not save the score', marks);
