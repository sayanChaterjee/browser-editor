"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Download, RefreshCw, TriangleAlert } from "lucide-react";
import {
  downloadEntriesCsv,
  fetchContestEntries,
  fetchContestEntry,
  type Contest,
  type ContestEntry,
  type Submission,
  type User,
} from "@/lib/adminApi";
import GradingSetup from "@/components/admin/GradingSetup";
import ContestReplay from "@/components/admin/ContestReplay";
import PreviewPanel from "@/components/admin/PreviewPanel";
import SubmissionSignals, { FLAG_LABELS } from "@/components/admin/SubmissionSignals";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn, duration } from "@/lib/utils";

const messageOf = (err: unknown, fallback: string) => (err instanceof Error && err.message) || fallback;

const FILTERS = {
  all: { label: "Everyone", test: () => true },
  submitted: { label: "With an entry", test: (e) => e.state === "submitted" },
  none: { label: "No entry", test: (e) => e.state !== "submitted" },
  flagged: { label: "Flagged", test: (e) => e.flags.length > 0 },
  auto: { label: "Auto-submitted", test: (e) => e.auto },
  disqualified: { label: "Disqualified", test: (e) => e.disqualified },
} satisfies Record<string, { label: string; test: (entry: ContestEntry) => boolean }>;
type Filter = keyof typeof FILTERS;

const SORTS = {
  name: (e) => (e.name ?? e.userId).toLowerCase(),
  score: (e) => e.score,
  rank: (e) => e.rank,
  timeTaken: (e) => e.timeTaken,
  strikes: (e) => e.strikes,
  flags: (e) => e.flags.length,
  submittedAt: (e) => e.submittedAt,
} satisfies Record<string, (entry: ContestEntry) => string | number | null>;
type SortKey = keyof typeof SORTS;

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "name", label: "Student" },
  { key: "rank", label: "Rank" },
  { key: "score", label: "Score" },
  { key: "timeTaken", label: "Time taken" },
  { key: "strikes", label: "Strikes" },
  { key: "flags", label: "Flags" },
  { key: "submittedAt", label: "Submitted" },
];

function StateBadges({ entry }: { entry: ContestEntry }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {entry.state === "joined" && <Badge title="Joined the room but never opened the contest">Not started</Badge>}
      {entry.state === "started" && <Badge title="Opened the contest; no entry yet">No entry</Badge>}
      {entry.state === "submitted" && !entry.auto && <Badge tone="success">Submitted</Badge>}
      {entry.auto && <Badge title="Submitted by the server from the last saved code">Auto</Badge>}
      {entry.disqualified && (
        <Badge tone="danger" title="The user is banned">
          Disqualified
        </Badge>
      )}
    </span>
  );
}

/** Everyone in a contest: who entered, how it went, and each entry to look at. */
export default function ContestEntries({ contest, users, onBack }: { contest: Contest; users: User[]; onBack: () => void }) {
  const [rows, setRows] = useState<ContestEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: "name", down: false });
  const [tab, setTab] = useState<"entries" | "grading">("entries");
  const [opened, setOpened] = useState<ContestEntry | null>(null);

  const load = useCallback(
    () =>
      fetchContestEntries(contest._id)
        .then((data) => {
          setRows(data);
          setError(null);
        })
        .catch((err) => setError(messageOf(err, "Could not load the entries"))),
    [contest._id],
  );

  useEffect(() => {
    load();
  }, [load]);

  // People who joined before names were stored with the contest: from the user list
  const entries = useMemo(() => {
    const known = new Map(users.map((u) => [u._id, u]));
    return (rows ?? []).map((row) => ({
      ...row,
      name: row.name ?? known.get(row.userId)?.name ?? null,
      email: row.email ?? known.get(row.userId)?.email ?? null,
    }));
  }, [rows, users]);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    const value = SORTS[sort.key];
    return entries
      .filter((e) => FILTERS[filter].test(e))
      .filter((e) => !term || `${e.name ?? ""} ${e.email ?? ""}`.toLowerCase().includes(term))
      .sort((a, b) => {
        const [x, y] = [value(a), value(b)];
        // People without a value stay at the bottom either way
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        const order = typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y);
        return sort.down ? -order : order;
      });
  }, [entries, filter, search, sort]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const exportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      await downloadEntriesCsv(contest);
    } catch (err) {
      setError(messageOf(err, "Could not export the entries"));
    } finally {
      setExporting(false);
    }
  };

  if (opened) return <EntryView contest={contest} entry={opened} onBack={() => setOpened(null)} />;

  const submitted = entries.filter(FILTERS.submitted.test).length;

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-6">
        <Button size="icon" variant="ghost" aria-label="Back to contests" title="Back to contests" onClick={onBack}>
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold tracking-tight text-foreground">{contest.title}</h2>
          <p className="text-[13px] text-muted-foreground">
            {rows ? `${entries.length} joined · ${submitted} ${submitted === 1 ? "entry" : "entries"}` : "Entries"}
          </p>
        </div>
        {(["entries", "grading"] as const).map((key) => (
          <Button
            key={key}
            size="sm"
            variant={tab === key ? "secondary" : "ghost"}
            aria-pressed={tab === key}
            className="capitalize"
            onClick={() => setTab(key)}
          >
            {key}
          </Button>
        ))}
        <span className="h-5 border-l border-border" aria-hidden />
        <Button size="sm" variant="ghost" onClick={refresh} disabled={refreshing}>
          {refreshing ? <Spinner /> : <RefreshCw />} Refresh
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={exportCsv}
          disabled={exporting || !entries.length}
          title="Everyone in the list, with names and emails"
        >
          {exporting ? <Spinner /> : <Download />} Export CSV
        </Button>
      </header>

      {error && (
        <div
          role="alert"
          className="mx-6 mt-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-[13px] text-destructive"
        >
          {error}
        </div>
      )}

      {tab === "grading" ? (
        <GradingSetup contestId={contest._id} users={users} onChanged={load} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 px-6 py-4">
            <Input
              aria-label="Search students"
              className="w-64"
              placeholder="Search name or email"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {(Object.keys(FILTERS) as Filter[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[12px] transition-colors",
                  filter === key ? "border-foreground text-foreground" : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {FILTERS[key].label} <span className="tabular-nums text-subtle-foreground">{entries.filter(FILTERS[key].test).length}</span>
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
            {!rows ? (
              !error && (
                <div className="flex justify-center py-16">
                  <Spinner className="size-5" />
                </div>
              )
            ) : shown.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-strong p-8 text-center text-sm text-muted-foreground">
                {entries.length ? "Nobody matches." : "Nobody has joined yet."}
              </p>
            ) : (
              <table className="w-full text-left text-[13px]">
                <thead className="sticky top-0 bg-background text-[11px] uppercase tracking-wider text-subtle-foreground">
                  <tr className="border-b border-border">
                    {COLUMNS.map(({ key, label }) => (
                      <th
                        key={key}
                        className="py-2 pr-4 font-medium"
                        aria-sort={sort.key === key ? (sort.down ? "descending" : "ascending") : "none"}
                      >
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-foreground"
                          onClick={() => setSort({ key, down: sort.key === key && !sort.down })}
                        >
                          {label}
                          {sort.key === key && (sort.down ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
                        </button>
                      </th>
                    ))}
                    <th className="py-2 pr-4 font-medium">State</th>
                    <th className="py-2">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shown.map((e) => (
                    <tr key={e.userId} className="hover:bg-muted">
                      <td className="max-w-64 py-2.5 pr-4">
                        <div className="truncate font-medium text-foreground">{e.name ?? `User ${e.userId.slice(-6)}`}</div>
                        <div className="truncate font-mono text-[11px] text-muted-foreground">{e.email}</div>
                      </td>
                      <td className="py-2.5 pr-4 tabular-nums text-foreground">{e.rank ?? "—"}</td>
                      <td className="py-2.5 pr-4 tabular-nums text-foreground">{e.score ?? "—"}</td>
                      <td className="py-2.5 pr-4 tabular-nums text-foreground">{e.timeTaken === null ? "—" : duration(e.timeTaken)}</td>
                      <td
                        className={cn(
                          "py-2.5 pr-4 tabular-nums",
                          e.strikes >= contest.maxStrikes - 1 && e.strikes
                            ? "text-destructive"
                            : e.strikes
                              ? "text-warning"
                              : "text-muted-foreground",
                        )}
                      >
                        {e.strikes} / {contest.maxStrikes}
                      </td>
                      <td className="py-2.5 pr-4">
                        {e.flags.length ? (
                          <Badge tone="warning" title={e.flags.map((flag) => FLAG_LABELS[flag]?.label ?? flag).join(", ")}>
                            <TriangleAlert className="size-3" />
                            {e.flags.length}
                          </Badge>
                        ) : (
                          <span className="text-subtle-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-muted-foreground">
                        {e.submittedAt
                          ? new Date(e.submittedAt).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}
                      </td>
                      <td className="py-2.5 pr-4">
                        <StateBadges entry={e} />
                      </td>
                      <td className="py-2.5 text-right">
                        {e.submissionId && (
                          <Button size="sm" variant="secondary" aria-label={`View ${e.name ?? "this"} entry`} onClick={() => setOpened(e)}>
                            View
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const VIEWS = { preview: "Preview", html: "HTML", css: "CSS", js: "JavaScript" } as const;
type View = keyof typeof VIEWS;

function EntryView({ contest, entry, onBack }: { contest: Contest; entry: ContestEntry; onBack: () => void }) {
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("preview");
  const [replaying, setReplaying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchContestEntry(contest._id, entry.submissionId!)
      .then((data) => !cancelled && setSubmission(data))
      .catch((err) => !cancelled && setError(messageOf(err, "Could not load the entry")));
    return () => {
      cancelled = true;
    };
  }, [contest._id, entry.submissionId]);

  const name = entry.name ?? `User ${entry.userId.slice(-6)}`;

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-6">
        <Button size="icon" variant="ghost" aria-label="Back to the entries" title="Back to the entries" onClick={onBack}>
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-medium text-foreground">{name}</h2>
          <p className="truncate font-mono text-[12px] text-muted-foreground">{entry.email}</p>
        </div>
        <StateBadges entry={entry} />
        <span className="text-[13px] tabular-nums text-muted-foreground">
          {duration(entry.timeTaken ?? 0)} · {entry.strikes} / {contest.maxStrikes} strikes
        </span>
      </header>

      {error ? (
        <p role="alert" className="p-6 text-sm text-destructive">
          {error}
        </p>
      ) : !submission ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner className="size-5" />
        </div>
      ) : (
        <>
          <SubmissionSignals submission={submission} onReplay={() => setReplaying(true)} />
          {replaying ? (
            <div className="min-h-0 flex-1">
              <ContestReplay submissionId={submission._id} onClose={() => setReplaying(false)} />
            </div>
          ) : (
            <>
              <div className="flex gap-1 border-b border-border px-3">
                {(Object.keys(VIEWS) as View[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={view === key}
                    onClick={() => setView(key)}
                    className={cn(
                      "-mb-px border-b px-2.5 py-2 text-[13px] transition-colors",
                      view === key ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {VIEWS[key]}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                {view === "preview" ? (
                  <PreviewPanel html={submission.html} css={submission.css} js={submission.js} projectName={name} contest={contest} />
                ) : submission[view] ? (
                  <pre className="p-4 font-mono text-[12px] leading-5 text-foreground">{submission[view]}</pre>
                ) : (
                  <p className="p-6 text-sm text-muted-foreground">No {VIEWS[view]} in this entry.</p>
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
