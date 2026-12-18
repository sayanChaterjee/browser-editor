"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, FileQuestion, ScrollText, Send, ShieldAlert, Timer, Trophy } from "lucide-react";
import Workbench, { type Code } from "../editor/Workbench";
import SaveFailed from "../editor/SaveFailed";
import QuestionPanel from "../editor/QuestionPanel";
import PanelHeader from "../editor/PanelHeader";
import RulesText from "./RulesText";
import FullscreenReturnModal from "./FullscreenReturnModal";
import SecurityWarningModal from "../editor/SecurityWarningModal";
import ConfirmModal from "../ui/ConfirmModal";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { useContestTimer } from "../../hooks/useContestTimer";
import { useContestSecurity } from "../../hooks/useContestSecurity";
import { useContestActivity } from "../../hooks/useContestActivity";
import { useEditorPersistence } from "../../hooks/useEditorPersistence";
import { getLocalProject } from "../../lib/indexedDB";
import { INITIAL_CSS, INITIAL_HTML, INITIAL_JS } from "../../utils/constants";
import { cn } from "@/lib/utils";
import { setContestActive } from "@/lib/contestLock";

// Submitting: temporary failures are retried for this long. The server accepts entries until
// 2 minutes after the end, and returns the stored one if a retry arrives twice.
const SUBMIT_RETRY_MS = 105_000;
// At time-up everyone submits at once; a random wait up to this spreads them out
const TIME_UP_SPREAD_MS = 5_000;

export interface ContestInfo {
  _id: string;
  title: string;
  endTime: string;
  rules?: string;
  /** The strike that ends the contest (contest-service enforces it) */
  maxStrikes: number;
  allowExternalFiles: boolean;
}

export type FinishReason = "submitted" | "time" | "strikes" | "failed";

interface Props {
  contest: ContestInfo;
  /** The contest project already linked to this participant, if any */
  projectId: string | null;
  /** Server clock minus local clock, so the timer is right whatever the local clock says */
  clockOffsetMs: number;
  /** Strikes so far (the server's count): a reload doesn't reset them */
  initialStrikes: number;
  onFinished: (reason: FinishReason, message?: string) => void;
}

interface Question {
  imageUrl: string;
  html: string;
  css: string;
  js: string;
}

class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const json = async (res: Response) => {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new RequestError(res.status, body.message || `Request failed (${res.status})`);
  return body;
};

// Setting up can meet a service still waking (Render's free tier) even after the client's own
// retries; these failures are worth another go. Anything else (e.g. the contest ended) is final.
const SETUP_ATTEMPTS = 4;
const SETUP_RETRY_MS = 5_000;
const temporary = (err: unknown) => !(err instanceof RequestError) || err.status === 429 || err.status >= 500;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Sends the entry until it is stored, the server refuses it, or time is up for retrying. */
async function sendEntry(entry: string, onRetry: () => void) {
  const giveUpAt = Date.now() + SUBMIT_RETRY_MS;
  for (let attempt = 0; ; attempt++) {
    try {
      return await json(await fetch("/api/v1/contest/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: entry,
      }));
    } catch (err) {
      // 1, 2, 4, 8, then 10 s, each with some randomness so retries don't arrive together either
      const wait = Math.min(10_000, 1000 * 2 ** attempt) * (0.75 + Math.random() / 2);
      if (!temporary(err) || Date.now() + wait > giveUpAt) throw err;
      onRetry();
      await sleep(wait);
    }
  }
}

/**
 * Sets up the participant's contest project: the one already linked, or a new one linked now
 * (the server keeps the first link, so two tabs end up in the same project).
 */
async function contestProject(contest: ContestInfo, linked: string | null): Promise<string> {
  if (linked) return linked;
  // Saved by name, so the name carries the contest id: it can never overwrite a practice project
  const name = `${contest.title} · contest ${contest._id.slice(-4)}`;
  const created = await json(await fetch("/api/v1/code/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name, html: INITIAL_HTML, css: INITIAL_CSS, js: INITIAL_JS }),
  }));
  const { projectId } = await json(await fetch(`/api/v1/contest/${contest._id}/project`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ projectId: created._id }),
  }));
  return projectId;
}

/** The live contest: timer, question, anti-cheat, heartbeats and submit. Runs in full screen. */
export default function ContestWorkspace({ contest, projectId: linkedProject, clockOffsetMs, initialStrikes, onFinished }: Props) {
  const [loading, setLoading] = useState(true);
  const [setupAttempt, setSetupAttempt] = useState(1);
  const [userId, setUserId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [code, setCode] = useState<Code>({ html: "", css: "", js: "" });
  const [question, setQuestion] = useState<Question | null>(null);
  // What the side shows instead of the student's own preview
  const [panel, setPanel] = useState<"question" | "rules" | null>(null);
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [started, setStarted] = useState(false);
  const codeRef = useRef(code);
  useEffect(() => {
    codeRef.current = code;
  });
  const finishingRef = useRef(false);
  const outOfStrikesRef = useRef(false);
  // Submitting: shown on the button and, for time-up or the last strike, over the workspace
  const [submitting, setSubmitting] = useState(false);
  const [submitRetrying, setSubmitRetrying] = useState(false);

  const secondsLeft = () =>
    Math.max(0, Math.floor((new Date(contest.endTime).getTime() - (Date.now() + clockOffsetMs)) / 1000));

  const { timeLeft, setTimeLeft, startTimer, stopTimer, formatTime } = useContestTimer(0, () => finish("time"));

  const { strikeCount, setStrikeCount, resumeContest, returnDeadline, isQuittingRef, setIgnoreNextBlur } = useContestSecurity({
    contestStarted: started,
    maxWarnings: contest.maxStrikes,
    onLogout: () => finish("strikes"),
    showWarningModal,
    setShowWarningModal,
    userId,
    projectId,
  });

  const activity = useContestActivity({
    contestStarted: started,
    projectId,
    code,
  });

  // Local copy every 2 s and a full save to the server every 10 s
  const { syncFailed } = useEditorPersistence({
    ...code, timeLeft, projectName, projectId, userId, contestStarted: started, isLoading: loading,
  });

  // Load: who I am, my contest project, its code (a newer local copy wins), and the question
  useEffect(() => {
    let cancelled = false;
    const setUp = async () => {
      const profile = await json(await fetch("/api/v1/user/profile", { credentials: "include" }));
      const uid: string = profile.id || profile.email;
      const id = await contestProject(contest, linkedProject);
      const [project, q] = await Promise.all([
        json(await fetch(`/api/v1/code/${id}`, { credentials: "include" })),
        json(await fetch(`/api/v1/contest/${contest._id}/question`, { credentials: "include" })),
      ]);
      const local = await getLocalProject(id, uid);
      const fromServer = { html: project.html || INITIAL_HTML, css: project.css || INITIAL_CSS, js: project.js || INITIAL_JS };
      const newer = local && new Date(local.updatedAt) > new Date(project.updatedAt);
      if (cancelled) return;

      setUserId(uid);
      setProjectId(id);
      setProjectName(project.name);
      setCode(newer ? { html: local.html, css: local.css, js: local.js } : fromServer);
      setQuestion(q);
      const strikes = Math.max(initialStrikes, project.warningCount ?? 0);
      setStrikeCount(strikes);
      setTimeLeft(secondsLeft());
      startTimer();
      setStarted(true);
      setLoading(false);
      // Reloaded after the last strike, before that attempt was submitted
      if (strikes >= contest.maxStrikes) outOfStrikesRef.current = true;
    };

    (async () => {
      for (let attempt = 1; ; attempt++) {
        try {
          await setUp();
          return;
        } catch (err) {
          if (cancelled) return;
          if (attempt >= SETUP_ATTEMPTS || !temporary(err)) {
            onFinished("failed", err instanceof Error ? err.message : "Could not start the contest");
            return;
          }
          setSetupAttempt(attempt + 1);
          await new Promise((resolve) => setTimeout(resolve, SETUP_RETRY_MS));
          if (cancelled) return;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Runs once when the participant enters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submission = () => ({
    contestId: contest._id,
    projectId,
    ...codeRef.current,
  });

  async function finish(reason: Exclude<FinishReason, "failed">) {
    if (finishingRef.current || !projectId) return;
    finishingRef.current = true;
    setSubmitting(true);
    isQuittingRef.current = true;
    stopTimer();
    setShowWarningModal(false);
    // As it is now: nothing typed while it is being sent counts
    const entry = JSON.stringify(submission());
    try {
      if (reason === "time") await sleep(Math.random() * TIME_UP_SPREAD_MS);
      // The last few seconds of typing, so the submission's numbers include them
      await activity.flush(true);
      await sendEntry(entry, () => setSubmitRetrying(true));
      onFinished(reason === "submitted" ? "submitted" : reason);
    } catch (err) {
      const why = err instanceof Error ? err.message : "Submission failed";
      onFinished("failed", `${why}. Your last saved code will be submitted for you within a few minutes of the contest's end.`);
    } finally {
      setStarted(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    }
  }

  useEffect(() => {
    if (started && outOfStrikesRef.current) finish("strikes");
  });

  // Leaving the page (a refresh, or closing it) saves the code but doesn't submit it: the room
  // lets them back in, and if they don't return the server submits what was saved
  useEffect(() => {
    if (!started) return;
    const onUnload = () => {
      if (isQuittingRef.current) return;
      activity.flushBeacon();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  });

  // The way out is Submit. The site's navigation bar is hidden (lib/contestLock), and Back
  // (button, swipe or Alt+Left) is undone: a spare history entry for this same page is popped
  // instead, and put back. Moving within the app keeps full screen and the tab, so no strike
  // would catch it. Accidental back-swipes are common, so this isn't a strike either.
  const [blockedLeave, setBlockedLeave] = useState(false);
  useEffect(() => {
    setContestActive(true);
    // Next.js copies its own page state into the entry, so going "back" to it stays on this page
    window.history.pushState({}, "", window.location.href);
    let hide: ReturnType<typeof setTimeout> | undefined;
    const stay = () => {
      window.history.pushState({}, "", window.location.href);
      setBlockedLeave(true);
      clearTimeout(hide);
      hide = setTimeout(() => setBlockedLeave(false), 4000);
    };
    window.addEventListener("popstate", stay);
    return () => {
      window.removeEventListener("popstate", stay);
      clearTimeout(hide);
      setContestActive(false);
    };
  }, []);

  const askToSubmit = () => {
    setIgnoreNextBlur(true);
    setShowSubmitConfirm(true);
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-center">
          <Spinner className="size-5" />
          <span className="text-sm font-medium text-foreground">
            {setupAttempt === 1 ? "Setting up your contest workspace…" : "Starting the contest server… this can take up to a minute"}
          </span>
          <span className="text-[13px] text-muted-foreground">Your contest time is already running; you won&apos;t lose your place.</span>
        </div>
      </div>
    );
  }

  const lowTime = timeLeft < 300;

  return (
    <div className="flex h-screen flex-col" onContextMenu={(e) => e.preventDefault()}>
      {submitting && (
        <div role="status" className="fixed inset-0 z-[9998] flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3">
            <Spinner className="size-5" />
            <span className="text-sm font-medium text-foreground">Submitting your code…</span>
            {submitRetrying && (
              <span className="text-[13px] text-muted-foreground">The server is busy. Trying again; keep this page open.</span>
            )}
          </div>
        </div>
      )}
      {returnDeadline !== null && !submitting && <FullscreenReturnModal deadline={returnDeadline} onReturn={resumeContest} />}
      <SecurityWarningModal
        isVisible={showWarningModal}
        strikeCount={strikeCount}
        MAX_WARNINGS={contest.maxStrikes}
        onResume={resumeContest}
        onSubmit={askToSubmit}
      />
      <ConfirmModal
        isVisible={showSubmitConfirm}
        title="Submit and finish?"
        message="Your code is submitted and the contest ends for you. You can't change it afterwards."
        confirmText="Submit"
        onConfirm={() => {
          setShowSubmitConfirm(false);
          finish("submitted");
        }}
        onCancel={() => setShowSubmitConfirm(false)}
      />

      <div role="status" aria-live="polite" className="pointer-events-none fixed left-1/2 top-16 z-[9997] -translate-x-1/2">
        {blockedLeave && (
          <span className="animate-fadeIn block rounded-full border border-border-strong bg-popover px-4 py-2 text-sm text-foreground shadow-2xl shadow-black">
            You can&apos;t leave during the contest. Submit to finish.
          </span>
        )}
      </div>
      <div className="flex h-12 items-center justify-between border-b border-border bg-background px-4">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <Trophy className="size-4 shrink-0 text-warning" />
          <span className="truncate font-medium text-foreground">{contest.title}</span>
          <span className="flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
            <span className="size-1.5 animate-pulse rounded-full bg-success" /> Live
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span role="status" className="text-[13px]">{syncFailed && <SaveFailed />}</span>
          <span
            className={cn(
              "flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[13px] tabular-nums",
              lowTime ? "border-destructive/40 text-destructive" : "border-border-strong text-foreground",
            )}
            title="Time left"
          >
            <Timer className="size-3.5" />
            {formatTime(timeLeft)}
          </span>
          <span
            className={cn(
              "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[13px] tabular-nums",
              strikeCount > 0 ? "border-warning/40 text-warning" : "border-border text-muted-foreground",
            )}
            title="Anti-cheat strikes"
          >
            <ShieldAlert className="size-3.5" />
            {strikeCount}/{contest.maxStrikes}
          </span>
        </div>
      </div>

      <Workbench
        className={cn("h-[calc(100vh-48px)]", (showWarningModal || returnDeadline !== null) && "pointer-events-none blur-sm")}
        code={code}
        onChange={setCode}
        contest={{ allowExternalFiles: contest.allowExternalFiles, onInsert: (chars, kind) => (kind === "pasted" ? activity.recordPasted(chars) : activity.recordTyped(chars)) }}
        toolbar={
          <div className="flex h-11 items-center gap-2 border-b border-border px-3">
            <Button size="sm" variant="ghost" onClick={() => setPanel((p) => (p === "question" ? null : "question"))}>
              {panel === "question" ? <><Eye /> Preview</> : <><FileQuestion /> Question</>}
            </Button>
            {contest.rules && (
              <Button size="sm" variant="ghost" onClick={() => setPanel((p) => (p === "rules" ? null : "rules"))}>
                {panel === "rules" ? <><Eye /> Preview</> : <><ScrollText /> Rules</>}
              </Button>
            )}
            <Button size="sm" variant="primary" className="ml-auto" onClick={askToSubmit} disabled={submitting}>
              {submitting ? <Spinner className="size-4 border-primary-foreground/30 border-t-primary-foreground" /> : <Send />}
              {submitting ? "Submitting…" : "Submit"}
            </Button>
          </div>
        }
        sidePanel={
          panel === "question" && question ? (
            <QuestionPanel {...question} />
          ) : panel === "rules" && contest.rules ? (
            <div className="flex h-full w-full min-w-[320px] flex-1 flex-col overflow-hidden border-l border-border bg-background">
              <PanelHeader title="Rules" />
              <div className="flex-1 overflow-auto p-4">
                <RulesText rules={contest.rules} />
              </div>
            </div>
          ) : undefined
        }
      />
    </div>
  );
}
