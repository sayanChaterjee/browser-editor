"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EyeOff, Gavel, Plus, Send, Trash2, X } from "lucide-react";
import type { User } from "@/lib/adminApi";
import { fetchGrading, publishResults, saveGrading, type Criterion, type Grading, type Judge } from "@/lib/gradingApi";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

const messageOf = (err: unknown) => (err instanceof Error && err.message) || "Something went wrong";

interface Props {
  contestId: string;
  users: User[];
  /** Results were published or hidden, or the setup changed: ranks may have too */
  onChanged: () => void;
}

/** A contest's rubric, judges, grading progress and the publish switch. */
export default function GradingSetup({ contestId, users, onChanged }: Props) {
  const [grading, setGrading] = useState<Grading | null>(null);
  const [rubric, setRubric] = useState<Criterion[]>([]);
  const [judges, setJudges] = useState<Judge[]>([]);
  const [judgesPerEntry, setJudgesPerEntry] = useState(1);
  const [search, setSearch] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const show = (data: Grading) => {
    setGrading(data);
    setRubric(data.rubric);
    setJudges(data.judges);
    setJudgesPerEntry(data.judgesPerEntry);
    setDirty(false);
  };

  useEffect(() => {
    let cancelled = false;
    fetchGrading(contestId)
      .then((data) => !cancelled && show(data))
      .catch((err) => !cancelled && setError(messageOf(err)));
    return () => {
      cancelled = true;
    };
  }, [contestId]);

  const act = async (change: () => Promise<Grading>) => {
    setBusy(true);
    setError(null);
    try {
      show(await change());
      onChanged();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const alert = error && (
    <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-[13px] text-destructive">
      {error}
    </div>
  );
  if (!grading)
    return (
      <div className="p-6">
        {alert || (
          <div className="flex justify-center py-16">
            <Spinner className="size-5" />
          </div>
        )}
      </div>
    );

  const published = !!grading.resultsPublishedAt;
  const rubricFixed = grading.rubricLocked || published;
  const editRubric = (next: Criterion[]) => {
    setRubric(next);
    setDirty(true);
  };
  const editJudges = (next: Judge[]) => {
    setJudges(next);
    setDirty(true);
  };

  const term = search.trim().toLowerCase();
  const found = term
    ? users
        .filter((u) => !u.banned && !judges.some((j) => j.userId === u._id) && `${u.name} ${u.email ?? ""}`.toLowerCase().includes(term))
        .slice(0, 6)
    : [];

  const publish = () => {
    if (!window.confirm("Publish the results? Everyone who joined sees the leaderboard with names, and their own scores and comments."))
      return;
    act(() => publishResults(contestId, true));
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-3xl space-y-8">
        {alert}

        <section className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-5">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
              {grading.graded} of {grading.entries} entries graded
              {published && <Badge tone="success">Results published</Badge>}
            </h3>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {published
                ? "Participants see the leaderboard. Scores are fixed until you hide the results."
                : "Grading opens when the contest ends. Publish once every entry is graded; disqualified entries don't count."}
            </p>
          </div>
          <Link href={`/judge/${contestId}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Gavel /> Grade entries
          </Link>
          {published ? (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => act(() => publishResults(contestId, false))}>
              <EyeOff /> Hide results
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              disabled={busy || dirty || !grading.entries || grading.graded < grading.entries}
              onClick={publish}
            >
              <Send /> Publish results
            </Button>
          )}
        </section>

        <form
          className="space-y-8"
          onSubmit={(e) => {
            e.preventDefault();
            act(() => saveGrading(contestId, { rubric, judges, judgesPerEntry }));
          }}
        >
          <section>
            <h3 className="text-sm font-medium text-foreground">Rubric</h3>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {grading.rubricLocked
                ? "Scoring has started, so the rubric can't change."
                : "What judges give points for. It locks with the first score, so check it before grading."}
            </p>
            <div className="mt-3 space-y-2">
              {rubric.map((criterion, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input
                    aria-label={`Criterion ${i + 1}`}
                    required
                    maxLength={100}
                    placeholder="Matches the layout"
                    disabled={rubricFixed}
                    value={criterion.title}
                    onChange={(e) => editRubric(rubric.map((c, j) => (j === i ? { ...c, title: e.target.value } : c)))}
                  />
                  <Input
                    aria-label={`Points for criterion ${i + 1}`}
                    type="number"
                    required
                    min={1}
                    max={100}
                    step={1}
                    className="w-24"
                    disabled={rubricFixed}
                    value={criterion.maxPoints || ""}
                    onChange={(e) => editRubric(rubric.map((c, j) => (j === i ? { ...c, maxPoints: Number(e.target.value) } : c)))}
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove criterion ${i + 1}`}
                    disabled={rubricFixed}
                    onClick={() => editRubric(rubric.filter((_, j) => j !== i))}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
              <div className="flex items-center justify-between">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={rubricFixed || rubric.length >= 20}
                  onClick={() => editRubric([...rubric, { title: "", maxPoints: 10 }])}
                >
                  <Plus /> Add criterion
                </Button>
                <span className="text-[13px] tabular-nums text-muted-foreground">
                  {rubric.reduce((sum, c) => sum + c.maxPoints, 0)} points in total
                </span>
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-sm font-medium text-foreground">Judges</h3>
            <p className="mt-1 text-[13px] text-muted-foreground">
              They can see and score this contest&apos;s entries, nothing else. People who took part can&apos;t judge. Admins can always
              grade.
            </p>
            {judges.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {judges.map((j) => (
                  <li
                    key={j.userId}
                    className="flex items-center gap-1 rounded-full border border-border bg-card py-1 pl-3 pr-1.5 text-[13px] text-foreground"
                  >
                    {j.name}
                    <button
                      type="button"
                      aria-label={`Remove ${j.name}`}
                      disabled={published}
                      className="rounded-full p-0.5 text-subtle-foreground hover:text-foreground"
                      onClick={() => editJudges(judges.filter((x) => x.userId !== j.userId))}
                    >
                      <X className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Input
              aria-label="Find a judge"
              className="mt-3"
              placeholder="Find someone by name or email"
              disabled={published}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {term && (
              <ul className="mt-1 divide-y divide-border overflow-hidden rounded-md border border-border">
                {found.map((u) => (
                  <li key={u._id}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[13px] hover:bg-muted"
                      onClick={() => {
                        editJudges([...judges, { userId: u._id, name: u.name }]);
                        setSearch("");
                      }}
                    >
                      <span className="truncate text-foreground">{u.name}</span>
                      <span className="truncate font-mono text-[11px] text-muted-foreground">{u.email}</span>
                    </button>
                  </li>
                ))}
                {found.length === 0 && (
                  <li className="px-3 py-2 text-[13px] text-subtle-foreground">Nobody found. They need to have signed in once.</li>
                )}
              </ul>
            )}
            <div className="mt-4 flex items-center gap-3">
              <Label htmlFor="judges-per-entry">Scores needed per entry</Label>
              <select
                id="judges-per-entry"
                className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground disabled:opacity-50"
                disabled={published}
                value={judgesPerEntry}
                onChange={(e) => {
                  setJudgesPerEntry(Number(e.target.value));
                  setDirty(true);
                }}
              >
                <option value={1}>1 judge</option>
                <option value={2}>2 judges (the average counts)</option>
              </select>
            </div>
          </section>

          <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
            {dirty && <span className="text-[13px] text-muted-foreground">Not saved yet</span>}
            <Button type="submit" variant="primary" disabled={busy || !dirty || published}>
              {busy ? <Spinner /> : null} Save grading setup
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
