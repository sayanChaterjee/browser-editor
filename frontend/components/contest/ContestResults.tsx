"use client";

import { useEffect, useState } from "react";
import { Spinner } from "../ui/spinner";
import { fetchResults, type Results } from "@/lib/gradingApi";
import { cn, duration } from "@/lib/utils";

/** A contest's published results: your own marks and comments, then the leaderboard. */
export default function ContestResults({ contestId }: { contestId: string }) {
  const [results, setResults] = useState<Results | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchResults(contestId)
      .then((data) => !cancelled && setResults(data))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Could not load the results"));
    return () => {
      cancelled = true;
    };
  }, [contestId]);

  if (error)
    return (
      <p role="alert" className="mt-8 text-sm text-muted-foreground">
        {error}
      </p>
    );
  if (!results)
    return (
      <div className="flex justify-center py-16">
        <Spinner className="size-5" />
      </div>
    );
  const { mine, maxScore, leaderboard } = results;

  return (
    <div className="mt-8 space-y-8">
      {mine && (
        <section className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-[11px] font-medium uppercase tracking-wider text-subtle-foreground">Your result</h2>
          <p className="mt-2 flex items-baseline gap-3">
            <span className="text-3xl font-semibold tabular-nums tracking-tight text-foreground">#{mine.rank}</span>
            <span className="text-sm tabular-nums text-muted-foreground">
              {mine.score} of {maxScore} points
            </span>
          </p>
          <dl className="mt-4 divide-y divide-border border-t border-border">
            {mine.criteria.map((c, i) => (
              <div key={i} className="flex justify-between gap-4 py-2 text-sm">
                <dt className="min-w-0 break-words text-muted-foreground">{c.title}</dt>
                <dd className="shrink-0 tabular-nums text-foreground">
                  {c.points} / {c.maxPoints}
                </dd>
              </div>
            ))}
          </dl>
          {mine.comments.length > 0 && (
            <div className="mt-4 space-y-3">
              <h3 className="text-[11px] font-medium uppercase tracking-wider text-subtle-foreground">From the judges</h3>
              {mine.comments.map((comment, i) => (
                <p key={i} className="whitespace-pre-wrap break-words border-l-2 border-border-strong pl-3 text-sm text-muted-foreground">
                  {comment}
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      <section>
        <h2 className="text-[11px] font-medium uppercase tracking-wider text-subtle-foreground">Leaderboard</h2>
        <table className="mt-3 w-full text-left text-sm">
          <thead className="text-[12px] text-subtle-foreground">
            <tr className="border-b border-border">
              <th className="w-12 py-2 pl-2 font-medium">#</th>
              <th className="py-2 font-medium">Name</th>
              <th className="py-2 text-right font-medium">Score</th>
              <th className="py-2 pr-2 text-right font-medium">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {leaderboard.map((row, i) => (
              <tr key={i} className={cn(row.me && "bg-secondary")}>
                <td className="py-2 pl-2 tabular-nums text-muted-foreground">{row.rank}</td>
                <td className="max-w-0 truncate py-2 text-foreground">
                  {row.name}
                  {row.me && <span className="text-muted-foreground"> (you)</span>}
                </td>
                <td className="w-24 py-2 text-right tabular-nums text-foreground">{row.score}</td>
                <td className="w-28 py-2 pr-2 text-right tabular-nums text-muted-foreground">
                  {row.timeTaken === null ? "—" : duration(row.timeTaken)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-[12px] text-subtle-foreground">Equal scores are ordered by the shorter time.</p>
      </section>
    </div>
  );
}
