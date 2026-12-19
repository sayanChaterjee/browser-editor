"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, FileQuestion, ScrollText, Send } from "lucide-react";
import Workbench from "../editor/Workbench";
import QuestionPanel from "../editor/QuestionPanel";
import PanelHeader from "../editor/PanelHeader";
import ContestBar from "./ContestBar";
import { CannotLeave, SettingUp, Submitting } from "./ContestNotices";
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
import { useStayOnPage } from "../../hooks/useStayOnPage";
import { isTemporary } from "@/lib/api";
import type { Question } from "@/lib/contestApi";
import { setUpContest, sleep, submitUntilStored } from "@/lib/contestSession";
import type { Code } from "@/lib/projectsApi";
import { cn } from "@/lib/utils";

// At time-up everyone submits at once; a random wait up to this spreads them out
const TIME_UP_SPREAD_MS = 5_000;
// Setting up can meet a service still waking (Render's free tier) even after the client's own
// retries; these failures are worth another go. Anything else (e.g. the contest ended) is final.
const SETUP_ATTEMPTS = 4;
const SETUP_RETRY_MS = 5_000;
const LOW_TIME_SECONDS = 300;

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

  const secondsLeft = () => Math.max(0, Math.floor((new Date(contest.endTime).getTime() - (Date.now() + clockOffsetMs)) / 1000));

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
    ...code,
    timeLeft,
    projectName,
    projectId,
    userId,
    contestStarted: started,
    isLoading: loading,
  });

  // Load: who I am, my contest project, its code (a newer local copy wins), and the question
  useEffect(() => {
    let cancelled = false;
    const setUp = async () => {
      const mine = await setUpContest(contest, linkedProject);
      if (cancelled) return;

      setUserId(mine.userId);
      setProjectId(mine.projectId);
      setProjectName(mine.projectName);
      setCode(mine.code);
      setQuestion(mine.question);
      const strikes = Math.max(initialStrikes, mine.strikes);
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
          if (attempt >= SETUP_ATTEMPTS || !isTemporary(err)) {
            onFinished("failed", err instanceof Error ? err.message : "Could not start the contest");
            return;
          }
          setSetupAttempt(attempt + 1);
          await sleep(SETUP_RETRY_MS);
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

  async function finish(reason: Exclude<FinishReason, "failed">) {
    if (finishingRef.current || !projectId) return;
    finishingRef.current = true;
    setSubmitting(true);
    isQuittingRef.current = true;
    stopTimer();
    setShowWarningModal(false);
    // As it is now: nothing typed while it is being sent counts
    const entry = { contestId: contest._id, projectId, ...codeRef.current };
    try {
      if (reason === "time") await sleep(Math.random() * TIME_UP_SPREAD_MS);
      // The last few seconds of typing, so the submission's numbers include them
      await activity.flush(true);
      await submitUntilStored(entry, () => setSubmitRetrying(true));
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

  const blockedLeave = useStayOnPage();

  const askToSubmit = () => {
    setIgnoreNextBlur(true);
    setShowSubmitConfirm(true);
  };

  if (loading) return <SettingUp retrying={setupAttempt > 1} />;

  return (
    <div className="flex h-screen flex-col" onContextMenu={(e) => e.preventDefault()}>
      {submitting && <Submitting retrying={submitRetrying} />}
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

      <CannotLeave visible={blockedLeave} />
      <ContestBar
        title={contest.title}
        timeLeft={formatTime(timeLeft)}
        lowTime={timeLeft < LOW_TIME_SECONDS}
        strikes={strikeCount}
        maxStrikes={contest.maxStrikes}
        saveFailed={syncFailed}
      />

      <Workbench
        className={cn("h-[calc(100vh-48px)]", (showWarningModal || returnDeadline !== null) && "pointer-events-none blur-sm")}
        code={code}
        onChange={setCode}
        contest={{
          allowExternalFiles: contest.allowExternalFiles,
          onInsert: (chars, kind) => (kind === "pasted" ? activity.recordPasted(chars) : activity.recordTyped(chars)),
        }}
        toolbar={
          <div className="flex h-11 items-center gap-2 border-b border-border px-3">
            <Button size="sm" variant="ghost" onClick={() => setPanel((p) => (p === "question" ? null : "question"))}>
              {panel === "question" ? (
                <>
                  <Eye /> Preview
                </>
              ) : (
                <>
                  <FileQuestion /> Question
                </>
              )}
            </Button>
            {contest.rules && (
              <Button size="sm" variant="ghost" onClick={() => setPanel((p) => (p === "rules" ? null : "rules"))}>
                {panel === "rules" ? (
                  <>
                    <Eye /> Preview
                  </>
                ) : (
                  <>
                    <ScrollText /> Rules
                  </>
                )}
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
