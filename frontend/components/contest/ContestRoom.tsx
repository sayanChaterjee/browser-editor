"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppWindow, ArrowLeft, CheckCircle2, ClipboardList, Clock, CloudOff, Gavel, Maximize, RotateCcw, ShieldAlert, Timer, Trophy, Users, XCircle } from "lucide-react";
import ContestWorkspace, { type FinishReason } from "./ContestWorkspace";
import { Countdown, formatSchedule } from "./Countdown";
import RulesText from "./RulesText";
import ContestResults from "./ContestResults";
import { Button, buttonVariants } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { holdEscape } from "@/lib/keyboardLock";

type Phase = "upcoming" | "live" | "ended";

interface Room {
  contest: { _id: string; title: string; startTime: string; endTime: string; phase: Phase; rules?: string; resultsPublished?: boolean; maxStrikes: number; allowExternalFiles: boolean };
  serverTime: string;
  participants: number;
  judging?: boolean;
  me: { joinedAt: string; projectId: string | null; strikeCount: number; submittedAt: string | null } | null;
}

// The room refreshes this often while waiting, for the count. The start doesn't depend on it:
// the countdown triggers that. A random extra per browser keeps a full room from asking in step.
const POLL_MS = 15_000;
const POLL_SPREAD_MS = 5_000;
// At the start, everyone asks again within this long (after it, so the server has started too)
const START_SPREAD_MS = 2_000;
// While people wait, the room only talks to contest-service, and on Render's free tier the
// others fall asleep after 15 idle minutes; entering the contest needs code-service at once.
// So the room keeps every service awake (the gateway pings each at most once a minute).
const KEEP_AWAKE_MS = 4 * 60_000;
const WAKE_BEFORE_START_MS = 90_000;
const wake = () => fetch("/api/wake", { cache: "no-store" }).catch(() => {});

const rulesOf = ({ maxStrikes, allowExternalFiles }: Room["contest"]) => [
  { icon: Maximize, text: "The contest runs in full screen. If you leave it, you have 10 seconds to return before it is a strike." },
  { icon: AppWindow, text: "Switching to another tab or window, or opening developer tools, is a strike at once. Turn off notifications first: one that takes the focus counts too." },
  { icon: ShieldAlert, text: maxStrikes === 1 ? "The first strike ends your contest and submits what you have." : `${maxStrikes} strikes end your contest and submit what you have.` },
  { icon: Timer, text: "The timer runs to the contest's end. At time-up your code is submitted automatically." },
  { icon: RotateCcw, text: "If the page closes or reloads, come back here to continue. That counts as a strike, but your work is kept." },
  { icon: ClipboardList, text: "Copy and paste work inside the editor only. Typing and pasting are recorded for review." },
  ...(allowExternalFiles ? [] : [{ icon: CloudOff, text: "Files from other sites (libraries, web fonts, images) don't load. Write everything yourself; inline SVG and data: images work." }]),
];

export default function ContestRoom({ contestId }: { contestId: string }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [inWorkspace, setInWorkspace] = useState(false);
  const [finished, setFinished] = useState<{ reason: FinishReason; message?: string } | null>(null);

  // GET the room (or POST to join it), then show what came back
  const load = useCallback((init?: RequestInit) => {
    const sentAt = Date.now();
    return fetch(`/api/v1/contest/${contestId}${init ? "/join" : "/room"}`, { credentials: "include", ...init })
      .then(async (res) => ({ res, body: await res.json().catch(() => ({})) }))
      .then(({ res, body }) => {
        if (!res.ok) {
          setError(body.message || "Could not load the contest");
          return;
        }
        // The server's clock, corrected for half the round trip
        setClockOffsetMs(new Date(body.serverTime).getTime() - (sentAt + Date.now()) / 2);
        setRoom(body);
        setError(null);
      })
      .catch(() => setError("Could not reach the server. Retrying…"));
  }, [contestId]);

  useEffect(() => {
    load();
  }, [load]);

  // While waiting, keep the count and the phase fresh
  useEffect(() => {
    if (inWorkspace || finished || room?.contest.phase === "ended") return;
    const interval = setInterval(() => load(), POLL_MS + Math.random() * POLL_SPREAD_MS);
    return () => clearInterval(interval);
  }, [load, inWorkspace, finished, room?.contest.phase]);

  // Keep the backend awake while in the room (not during the contest: it's busy then anyway)
  useEffect(() => {
    if (inWorkspace || finished || room?.contest.phase === "ended") return;
    wake();
    const interval = setInterval(wake, KEEP_AWAKE_MS);
    return () => clearInterval(interval);
  }, [inWorkspace, finished, room?.contest.phase]);

  // ...and once more shortly before the start, whatever the interval's timing
  const startTime = room?.contest.startTime;
  useEffect(() => {
    if (!startTime) return;
    const wait = new Date(startTime).getTime() - (Date.now() + clockOffsetMs) - WAKE_BEFORE_START_MS;
    if (wait <= 0) return;
    const timer = setTimeout(wake, wait);
    return () => clearTimeout(timer);
  }, [startTime, clockOffsetMs]);

  const join = async () => {
    setJoining(true);
    await load({ method: "POST" });
    setJoining(false);
  };

  // Full screen needs a click, so entering the live contest is one
  const enter = async () => {
    try {
      await document.documentElement.requestFullscreen();
      await holdEscape(); // before strikes count
      setInWorkspace(true);
    } catch {
      setError("Full screen is required for the contest. Allow it and try again.");
    }
  };

  if (inWorkspace && room?.me && !finished) {
    return (
      <ContestWorkspace
        contest={room.contest}
        projectId={room.me.projectId}
        clockOffsetMs={clockOffsetMs}
        initialStrikes={room.me.strikeCount ?? 0}
        onFinished={(reason, message) => {
          setInWorkspace(false);
          setFinished({ reason, message });
          load();
        }}
      />
    );
  }

  if (!room) {
    return (
      <Shell>
        {error ? <Message icon={XCircle} title={error} /> : <div className="flex justify-center py-16"><Spinner className="size-5" /></div>}
      </Shell>
    );
  }

  const { contest, me, participants } = room;
  const submitted = !!me?.submittedAt;

  return (
    <Shell>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Trophy className="size-4 text-warning" />
        <span>{formatSchedule(contest.startTime, contest.endTime)}</span>
      </div>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">{contest.title}</h1>

      {error && <p className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      {room.judging ? (
        <div className="mt-8 rounded-xl border border-border bg-card p-6 text-center">
          <Gavel className="mx-auto size-6 text-subtle-foreground" />
          <p className="mt-3 font-medium text-foreground">You&apos;re a judge in this contest</p>
          {contest.phase === "ended" ? (
            <Link href={`/judge/${contest._id}`} className={buttonVariants({ variant: "primary", size: "sm", className: "mt-4" })}>Grade entries</Link>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">Grading opens when the contest ends.</p>
          )}
        </div>
      ) : contest.resultsPublished && me && contest.phase === "ended" ? (
        <ContestResults contestId={contest._id} />
      ) : finished || submitted ? (
        <Finished reason={finished?.reason ?? "submitted"} message={finished?.message} submittedAt={me?.submittedAt ?? null} />
      ) : contest.phase === "ended" ? (
        <Message icon={Clock} title="This contest has ended" body={me?.projectId ? "If you didn't submit, your last saved code is submitted for you within a few minutes." : me ? "You joined but didn't start." : "It's over; look out for the next one."} />
      ) : !me ? (
        <div className="mt-8 rounded-xl border border-border bg-card p-6">
          <p className="text-sm text-muted-foreground">
            {contest.phase === "live" ? "The contest is live. Join to take part." : "Join the room now and wait for the start."}
          </p>
          <div className="mt-4 flex items-center gap-4">
            <Button variant="primary" onClick={join} disabled={joining}>
              {joining ? <Spinner className="size-4" /> : <Users />} Join the room
            </Button>
            <span className="text-sm text-subtle-foreground">{participants} joined</span>
          </div>
        </div>
      ) : contest.phase === "upcoming" ? (
        <div className="mt-8 rounded-xl border border-border bg-card p-6 text-center">
          <p className="text-[11px] font-medium uppercase tracking-wider text-subtle-foreground">Starts in</p>
          <Countdown to={contest.startTime} clockOffsetMs={clockOffsetMs} onDone={() => setTimeout(load, 300 + Math.random() * START_SPREAD_MS)} className="mt-2 block text-5xl" />
          <div className="mt-5 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <span className="size-2 animate-pulse rounded-full bg-success" />
            You&apos;re in the room · <Users className="size-3.5" /> {participants} waiting
          </div>
          <p className="mt-2 text-[13px] text-subtle-foreground">The contest opens here automatically. Keep this page open.</p>
        </div>
      ) : (
        <div className="mt-8 rounded-xl border border-success/30 bg-success/5 p-6 text-center">
          <p className="flex items-center justify-center gap-2 text-sm font-medium text-success">
            <span className="size-2 animate-pulse rounded-full bg-success" /> The contest is live
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Ends in <Countdown to={contest.endTime} clockOffsetMs={clockOffsetMs} onDone={() => load()} className="inline text-sm" />
          </p>
          <Button variant="primary" size="lg" className="mt-5" onClick={enter}>
            <Maximize /> {me.projectId ? "Return to the contest" : "Enter full screen and start"}
          </Button>
        </div>
      )}

      {!submitted && !finished && contest.phase !== "ended" && (
        <div className="mt-8">
          {contest.rules && (
            <section className="mb-8">
              <h2 className="mb-3 text-[11px] font-medium uppercase tracking-wider text-subtle-foreground">Rules</h2>
              <RulesText rules={contest.rules} />
            </section>
          )}
          <h2 className="text-[11px] font-medium uppercase tracking-wider text-subtle-foreground">Before you start</h2>
          <ul className="mt-3 space-y-3">
            {rulesOf(contest).map(({ icon: Icon, text }) => (
              <li key={text} className="flex gap-3 text-sm text-muted-foreground">
                <Icon className="mt-0.5 size-4 shrink-0 text-subtle-foreground" />
                {text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <Link href="/contests" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All contests
      </Link>
      {children}
    </main>
  );
}

function Message({ icon: Icon, title, body }: { icon: React.ElementType; title: string; body?: string }) {
  return (
    <div className="mt-8 rounded-xl border border-border bg-card p-6 text-center">
      <Icon className="mx-auto size-6 text-subtle-foreground" />
      <p className="mt-3 font-medium text-foreground">{title}</p>
      {body && <p className="mt-1 text-sm text-muted-foreground">{body}</p>}
    </div>
  );
}

const FINISH_TEXT: Record<FinishReason, string> = {
  submitted: "Your code is in. Results are reviewed by the organisers.",
  time: "Time's up: your code was submitted automatically.",
  strikes: "You reached the strike limit, so your contest ended; what you had was submitted.",
  failed: "Something went wrong.",
};

function Finished({ reason, message, submittedAt }: { reason: FinishReason; message?: string; submittedAt: string | null }) {
  const failed = reason === "failed";
  return (
    <div className="mt-8 rounded-xl border border-border bg-card p-6 text-center">
      {failed ? <XCircle className="mx-auto size-7 text-destructive" /> : <CheckCircle2 className="mx-auto size-7 text-success" />}
      <p className="mt-3 text-lg font-semibold tracking-tight text-foreground">{failed ? "Couldn't finish" : "Submitted"}</p>
      <p className="mt-1 text-sm text-muted-foreground">{message ?? FINISH_TEXT[reason]}</p>
      {submittedAt && (
        <p className="mt-1 text-[13px] text-subtle-foreground">
          {new Date(submittedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
        </p>
      )}
      <div className="mt-5 flex justify-center gap-2">
        <Link href="/contests" className={buttonVariants({ variant: "secondary", size: "sm" })}>All contests</Link>
        <Link href="/practice" className={buttonVariants({ variant: "ghost", size: "sm" })}>Practice</Link>
      </div>
    </div>
  );
}
