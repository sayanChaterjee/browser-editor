"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Monitor, RotateCw, Smartphone } from "lucide-react";
import SubmissionSignals from "../admin/SubmissionSignals";
import PanelHeader, { PanelIconButton } from "../editor/PanelHeader";
import ScaledFrame from "./ScaledFrame";
import RulesText from "./RulesText";
import { Badge } from "../ui/badge";
import { Button, buttonVariants } from "../ui/button";
import { Input, Label } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { fetchJudging, fetchJudgingEntry, saveMarks, type Judging, type JudgingEntry, type Marks } from "@/lib/gradingApi";
import type { Submission } from "@/lib/adminApi";
import { cn, duration } from "@/lib/utils";

const messageOf = (err: unknown) => (err instanceof Error && err.message) || "Something went wrong";
const nameOf = (entry: JudgingEntry) => entry.name ?? `User ${entry.userId.slice(-6)}`;

const WIDTHS = {
  desktop: { label: "Desktop", px: 1280, icon: Monitor },
  mobile: { label: "Mobile", px: 390, icon: Smartphone },
} as const;
type Width = keyof typeof WIDTHS;

/** Grade a contest: an entry next to the target, the rubric beside them, then on to the next. */
export default function JudgingScreen({ contestId }: { contestId: string }) {
  const [judging, setJudging] = useState<Judging | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [width, setWidth] = useState<Width>("desktop");
  const [allGraded, setAllGraded] = useState(false);

  // Who still needs this judge: judges start at different places so they don't grade the same
  // entries, and entries that already have enough marks are left out
  const nextFor = useCallback((data: Judging, after: string | null) => {
    const { entries, judgeIndex, judgeCount, judgesPerEntry } = data;
    const from = after ? entries.findIndex((e) => e.submissionId === after) + 1 : Math.floor((judgeIndex * entries.length) / judgeCount);
    return [...entries.slice(from), ...entries.slice(0, from)].find(
      (e) => !e.mine && e.scoreCount < judgesPerEntry && e.submissionId !== after,
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchJudging(contestId)
      .then((data) => {
        if (cancelled) return;
        setJudging(data);
        const first = nextFor(data, null);
        setAllGraded(!first);
        setCurrentId((first ?? data.entries[0])?.submissionId ?? null);
      })
      .catch((err) => !cancelled && setError(messageOf(err)));
    return () => {
      cancelled = true;
    };
  }, [contestId, nextFor]);

  // Closing the tab with marks typed but not saved asks first
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  if (!judging) {
    return (
      <div className="flex h-[calc(100vh-56px)] flex-col items-center justify-center gap-4 text-center">
        {error ? (
          <>
            <p role="alert" className="text-sm text-foreground">
              {error}
            </p>
            <Link href="/contests" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              All contests
            </Link>
          </>
        ) : (
          <Spinner className="size-5" />
        )}
      </div>
    );
  }

  const { contest, entries, rubric, judgesPerEntry } = judging;
  const index = entries.findIndex((e) => e.submissionId === currentId);
  const current = entries[index];
  const graded = entries.filter((e) => e.scoreCount >= judgesPerEntry).length;

  const open = (submissionId: string | undefined) => {
    if (!submissionId || submissionId === currentId) return;
    if (dirty && !window.confirm("This score isn't saved. Leave it?")) return;
    setDirty(false);
    setCurrentId(submissionId);
  };

  const onSaved = async (saved: { scoreCount: number; mine: Marks }) => {
    setDirty(false);
    const update = (data: Judging) => ({
      ...data,
      entries: data.entries.map((e) => (e.submissionId === currentId ? { ...e, ...saved } : e)),
    });
    // What the other judges did meanwhile, so nobody grades an entry that is finished
    const latest = await fetchJudging(contestId).catch(() => update(judging));
    setJudging(latest);
    const next = nextFor(latest, currentId);
    setAllGraded(!next);
    if (next) setCurrentId(next.submissionId);
  };

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
        <Link
          href="/contests"
          aria-label="All contests"
          title="All contests"
          className={buttonVariants({ variant: "ghost", size: "icon" })}
        >
          <ArrowLeft />
        </Link>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-medium text-foreground">{contest.title}</h1>
          <p className="text-[12px] tabular-nums text-muted-foreground" role="status">
            {graded} of {entries.length} graded{allGraded && entries.length > 0 && " · nothing left for you"}
          </p>
        </div>
        <div className="h-1.5 w-40 overflow-hidden rounded-full bg-secondary" aria-hidden>
          <div className="h-full bg-success transition-all" style={{ width: `${entries.length ? (graded / entries.length) * 100 : 0}%` }} />
        </div>
        <div className="ml-auto flex items-center gap-1" role="group" aria-label="Screen width">
          {(Object.keys(WIDTHS) as Width[]).map((key) => {
            const { label, icon: Icon } = WIDTHS[key];
            return (
              <Button
                key={key}
                size="sm"
                variant={width === key ? "secondary" : "ghost"}
                aria-pressed={width === key}
                onClick={() => setWidth(key)}
              >
                <Icon /> {label}
              </Button>
            );
          })}
        </div>
        {entries.length > 0 && (
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Previous entry"
              disabled={index <= 0}
              onClick={() => open(entries[index - 1]?.submissionId)}
            >
              <ChevronLeft />
            </Button>
            <select
              aria-label="Entry"
              value={currentId ?? ""}
              onChange={(e) => open(e.target.value)}
              className="h-8 max-w-56 rounded-md border border-input bg-background px-2 text-[13px] text-foreground"
            >
              {entries.map((e, i) => (
                <option key={e.submissionId} value={e.submissionId}>
                  {i + 1}. {nameOf(e)}
                  {e.mine ? " · scored by you" : e.scoreCount >= judgesPerEntry ? " · graded" : ""}
                </option>
              ))}
            </select>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Next entry"
              disabled={index >= entries.length - 1}
              onClick={() => open(entries[index + 1]?.submissionId)}
            >
              <ChevronRight />
            </Button>
          </div>
        )}
      </header>

      {current ? (
        <EntryToGrade
          key={current.submissionId}
          judging={judging}
          entry={current}
          width={WIDTHS[width].px}
          rubricReady={rubric.length > 0}
          onDirty={setDirty}
          onSaved={onSaved}
        />
      ) : (
        <p className="m-auto text-sm text-muted-foreground">This contest has no entries.</p>
      )}
    </div>
  );
}

interface EntryProps {
  judging: Judging;
  entry: JudgingEntry;
  width: number;
  rubricReady: boolean;
  onDirty: (dirty: boolean) => void;
  onSaved: (saved: { scoreCount: number; mine: Marks }) => Promise<void>;
}

function EntryToGrade({ judging, entry, width, rubricReady, onDirty, onSaved }: EntryProps) {
  const { contest, target, rubric, judgesPerEntry } = judging;
  const [code, setCode] = useState<Submission | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [points, setPoints] = useState<string[]>(() => rubric.map((_, i) => (entry.mine ? String(entry.mine.points[i]) : "")));
  const [comment, setComment] = useState(entry.mine?.comment ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // Reload both pages (to watch an animation again)
  const [run, setRun] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchJudgingEntry(contest._id, entry.submissionId)
      .then((data) => !cancelled && setCode(data))
      .catch((err) => !cancelled && setError(messageOf(err)));
    return () => {
      cancelled = true;
    };
  }, [contest._id, entry.submissionId]);

  const total = useMemo(() => points.reduce((sum, p) => sum + (Number(p) || 0), 0), [points]);
  const max = rubric.reduce((sum, c) => sum + c.maxPoints, 0);
  const locked = contest.resultsPublished;

  const changed = () => {
    setSaved(false);
    onDirty(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const result = await saveMarks(contest._id, entry.submissionId, { points: points.map(Number), comment });
      setSaved(true);
      await onSaved(result);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        {code && <SubmissionSignals submission={code} />}
        <div className="grid min-h-0 flex-1 grid-cols-2 divide-x divide-border">
          <section className="flex min-h-0 min-w-0 flex-col" aria-label="Entry">
            <PanelHeader title="Entry">
              <PanelIconButton title="Run both again" aria-label="Run both again" onClick={() => setRun((r) => r + 1)}>
                <RotateCw />
              </PanelIconButton>
            </PanelHeader>
            <div className="min-h-0 flex-1">
              {code ? (
                <ScaledFrame key={run} html={code.html} css={code.css} js={code.js} title="Entry" width={width} contest={contest} />
              ) : (
                <div className="flex h-full items-center justify-center">{!error && <Spinner className="size-5" />}</div>
              )}
            </div>
          </section>
          <section className="flex min-h-0 min-w-0 flex-col" aria-label="Target">
            <PanelHeader title="Target" />
            <div className="min-h-0 flex-1 overflow-auto bg-card">
              {target.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- arbitrary admin-entered URL; next/image needs known hosts
                <img src={target.imageUrl} alt="Target" className="mx-auto max-w-full" />
              ) : (
                <ScaledFrame key={run} {...target} title="Target" width={width} />
              )}
            </div>
          </section>
        </div>
      </div>

      <form onSubmit={submit} className="flex w-80 shrink-0 flex-col border-l border-border">
        <div className="border-b border-border px-4 py-3">
          <h2 className="truncate text-sm font-medium text-foreground">{nameOf(entry)}</h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground">
            {duration(entry.timeTaken ?? 0)} · {entry.strikes} / {contest.maxStrikes} strikes
            {entry.auto && <Badge title="Submitted by the server from the last saved code">Auto</Badge>}
          </p>
          <p className="mt-1 text-[12px] text-subtle-foreground">
            Scored by {entry.scoreCount} of {judgesPerEntry} {judgesPerEntry === 1 ? "judge" : "judges"}
            {entry.mine && " (including you)"}
          </p>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {!rubricReady && (
            <p className="text-sm text-muted-foreground">An admin needs to set this contest&apos;s rubric before you can score.</p>
          )}
          {rubric.map((criterion, i) => (
            <div key={i} className="flex items-center justify-between gap-3">
              <Label htmlFor={`points-${i}`} className="min-w-0 break-words">
                {criterion.title}
              </Label>
              <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-subtle-foreground">
                <Input
                  id={`points-${i}`}
                  type="number"
                  required
                  min={0}
                  max={criterion.maxPoints}
                  step={0.5}
                  autoFocus={i === 0}
                  disabled={locked || saving}
                  className="h-9 w-20 tabular-nums"
                  value={points[i]}
                  onChange={(e) => {
                    setPoints((all) => all.map((p, j) => (j === i ? e.target.value : p)));
                    changed();
                  }}
                />
                <span className="w-8 tabular-nums">/ {criterion.maxPoints}</span>
              </span>
            </div>
          ))}
          {rubricReady && (
            <>
              <div className="flex items-center justify-between border-t border-border pt-3 text-sm font-medium text-foreground">
                <span>Total</span>
                <span className="tabular-nums">
                  {total} / {max}
                </span>
              </div>
              <div>
                <Label htmlFor="comment">Comment (optional)</Label>
                <textarea
                  id="comment"
                  maxLength={2000}
                  disabled={locked || saving}
                  value={comment}
                  onChange={(e) => {
                    setComment(e.target.value);
                    changed();
                  }}
                  className="mt-1.5 h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30 disabled:opacity-50"
                />
                <p className="mt-1 text-[12px] text-subtle-foreground">The student sees this with the results, without your name.</p>
              </div>
            </>
          )}
          {contest.rules && (
            <details className="text-sm">
              <summary className="cursor-pointer text-[13px] text-muted-foreground hover:text-foreground">Contest rules</summary>
              <div className="mt-2">
                <RulesText rules={contest.rules} />
              </div>
            </details>
          )}
        </div>

        <div className="border-t border-border p-4">
          {error && (
            <p role="alert" className="mb-3 text-[13px] text-destructive">
              {error}
            </p>
          )}
          {locked ? (
            <p className="text-[13px] text-muted-foreground">The results are published, so scores can&apos;t change.</p>
          ) : (
            <Button type="submit" variant="primary" className={cn("w-full")} disabled={saving || !code || !rubricReady}>
              {saving ? <Spinner /> : <Check />} {saving ? "Saving…" : saved ? "Saved" : "Save and next"}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
