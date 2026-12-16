"use client";

import { useId, useRef, useState } from "react";
import { Hammer, Timer, Trophy, Users } from "lucide-react";
import { cn } from "@/lib/utils";

// Sample data: pictures of the real screens, not a live contest
const BOARD = [
  { rank: 1, name: "Asha V.", score: "13.5", time: "41m 08s" },
  { rank: 2, name: "You", score: "12", time: "38m 52s", me: true },
  { rank: 3, name: "Rohan D.", score: "11.5", time: "44m 10s" },
];

function JoinScreen() {
  return (
    <div className="flex h-full flex-col items-center justify-center p-6 text-center">
      <p className="text-sm font-medium text-foreground">Landing page sprint</p>
      <p className="mt-6 text-[13px] text-muted-foreground">Starts in</p>
      <p className="mt-1 font-mono text-5xl tabular-nums text-foreground sm:text-6xl">04:59</p>
      <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
        <span className="size-2 rounded-full bg-success" /> You&apos;re in the room · <Users className="size-3.5" /> 24 waiting
      </p>
    </div>
  );
}

const Wireframe = ({ progress }: { progress: number }) => (
  <div className="flex h-full flex-col gap-3 rounded-md bg-white p-4">
    <div className="h-3 w-1/3 rounded bg-neutral-800" />
    <div className="h-14 rounded bg-indigo-700 sm:h-20" />
    <div className="grid flex-1 grid-cols-3 gap-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className={cn("rounded", i < progress ? "bg-neutral-300" : "border border-dashed border-neutral-300")} />
      ))}
    </div>
  </div>
);

function BuildScreen() {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-end gap-2 border-b border-border px-4 py-2.5 text-[13px] text-muted-foreground">
        <span className="flex items-center gap-1.5 rounded-md border border-border-strong px-2 py-0.5 font-mono tabular-nums text-foreground">
          <Timer className="size-3.5" /> 0:32:17
        </span>
        <span className="rounded-md border border-border px-2 py-0.5 tabular-nums">0/4 strikes</span>
      </div>
      <div className="grid flex-1 grid-cols-2 gap-4 p-4 sm:p-6">
        {[["Your page", 2], ["Target", 3]].map(([label, progress]) => (
          <div key={label} className="flex min-h-0 flex-col gap-2">
            <p className="text-[13px] text-muted-foreground">{label}</p>
            <div className="min-h-0 flex-1"><Wireframe progress={Number(progress)} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ResultsScreen() {
  return (
    <div className="grid h-full items-center gap-6 p-4 sm:grid-cols-[2fr_3fr] sm:p-8">
      <div className="hidden sm:block">
        <p className="text-[13px] text-muted-foreground">Your result</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight text-foreground">#2</p>
        <p className="mt-1 text-sm text-muted-foreground">12 of 15 points</p>
        <p className="mt-4 border-l-2 border-border-strong pl-3 text-sm text-muted-foreground">Clean layout. Check the spacing on small screens.</p>
      </div>
      <div className="divide-y divide-border rounded-lg border border-border text-sm">
        {BOARD.map(({ rank, name, score, time, me }) => (
          <div key={rank} className={cn("flex items-center gap-3 px-3 py-3", me && "bg-secondary")}>
            <span className="w-4 tabular-nums text-muted-foreground">{rank}</span>
            <span className="min-w-0 flex-1 truncate text-foreground">{name}</span>
            <span className="tabular-nums text-foreground">{score}</span>
            <span className="w-16 text-right text-[13px] tabular-nums text-muted-foreground">{time}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const STEPS = [
  {
    icon: Users, title: "Join", Screen: JoinScreen,
    body: "Enter the room early and wait for the start together.",
    picture: "Example waiting room: a countdown to the start, with 24 people waiting.",
  },
  {
    icon: Hammer, title: "Build", Screen: BuildScreen,
    body: "Recreate the target in full screen before time runs out.",
    picture: "Example contest screen: your page next to the target, with a timer and a strike count.",
  },
  {
    icon: Trophy, title: "Results", Screen: ResultsScreen,
    body: "Judges score every entry, then everyone sees the ranking.",
    picture: "Example results: your rank, points and a judge's comment beside the leaderboard.",
  },
];

/** The three parts of a contest as tabs (arrow keys, Home and End move between them). */
export default function ContestSteps() {
  const [selected, setSelected] = useState(0);
  const tabsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();

  const onKeyDown = (e: React.KeyboardEvent) => {
    const last = STEPS.length - 1;
    const next = { ArrowRight: selected === last ? 0 : selected + 1, ArrowLeft: selected === 0 ? last : selected - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setSelected(next);
    tabsRef.current[next]?.focus();
  };

  const { Screen, picture } = STEPS[selected];
  return (
    <div>
      <div role="tablist" aria-label="Parts of a contest" onKeyDown={onKeyDown} className="grid overflow-hidden rounded-xl border border-border sm:grid-cols-3">
        {STEPS.map(({ icon: Icon, title, body }, index) => (
          <button
            key={title}
            ref={(element) => {
              tabsRef.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-selected={selected === index}
            aria-controls={`${id}-panel`}
            tabIndex={selected === index ? 0 : -1}
            onClick={() => setSelected(index)}
            className={cn(
              "flex gap-3 border-b border-border p-4 text-left transition-colors -outline-offset-2 last:border-b-0 sm:border-b-0 sm:border-r sm:p-5 sm:last:border-r-0",
              selected === index ? "bg-secondary" : "bg-card hover:bg-muted",
            )}
          >
            <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg border", selected === index ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground")}>
              <Icon className="size-4" aria-hidden />
            </span>
            <span>
              <span className="block text-[15px] font-medium text-foreground">{index + 1}. {title}</span>
              <span className="mt-1 block text-sm leading-6 text-muted-foreground">{body}</span>
            </span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${selected}`} tabIndex={0} className="mt-4 rounded-xl">
        <div role="img" aria-label={picture} className="h-80 overflow-hidden rounded-xl border border-border bg-card shadow-2xl shadow-black sm:h-[360px]">
          <Screen />
        </div>
      </div>
    </div>
  );
}
