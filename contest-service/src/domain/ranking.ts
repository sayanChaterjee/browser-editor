/** Scores and ranks, worked out from the judges' marks each time: nothing to keep in step. */

const round = (value: number) => Math.round(value * 100) / 100;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** The judges' average: per criterion, and in total. Null without any marks. */
export function averageOf(marks: { points: number[] }[]): { points: number[]; score: number } | null {
  if (marks.length === 0) return null;
  return {
    points: marks[0].points.map((_, i) => round(mean(marks.map((m) => m.points[i])))),
    score: round(mean(marks.map((m) => m.points.reduce((sum, p) => sum + p, 0)))),
  };
}

interface Rankable {
  userId: string;
  score: number | null;
  timeTaken: number | null;
  scoreCount: number;
  disqualified: boolean;
}

/**
 * Ranks by score, then by the shorter time; equal in both share a rank (1, 2, 2, 4). Entries
 * that are disqualified or still need a judge have none.
 */
export function ranksOf(entries: Rankable[], judgesPerEntry: number): Map<string, number> {
  const time = (e: Rankable) => e.timeTaken ?? 0;
  const ranked = entries
    .filter((e) => !e.disqualified && e.score !== null && e.scoreCount >= judgesPerEntry)
    .sort((a, b) => b.score! - a.score! || time(a) - time(b));
  const ranks = new Map<string, number>();
  ranked.forEach((entry, i) => {
    const above = ranked[i - 1];
    const tied = above && above.score === entry.score && time(above) === time(entry);
    ranks.set(entry.userId, tied ? ranks.get(above.userId)! : i + 1);
  });
  return ranks;
}
