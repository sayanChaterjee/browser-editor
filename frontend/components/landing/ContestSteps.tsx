"use client";

import { useId, useRef, useState } from "react";
import { Hammer, Timer, Trophy, Users } from "lucide-react";
import { cn } from "@/lib/utils";

// Sample data: pictures of the real screens, not a live contest
const BOARD = [
  { rank: 1, name: "Asha V.", score: "18", time: "41m 08s" },
  { rank: 2, name: "You", score: "15.5", time: "38m 52s", me: true },
  { rank: 3, name: "Rohan D.", score: "15.5", time: "44m 10s" },
  { rank: 4, name: "Kabir S.", score: "13.5", time: "43m 31s" },
];

const Caption = ({ children }: { children: React.ReactNode }) => (
  <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{children}</p>
);

function JoinScreen() {
  return (
    <div className="grid h-full sm:grid-cols-2">
      <div className="hidden border-r border-border p-8 sm:block">
        <Caption>Today&apos;s contest</Caption>
        <p className="mt-3 text-2xl font-bold tracking-tight text-foreground">Landing page sprint</p>
        <ul className="mt-6 space-y-3 text-[15px] text-muted-foreground">
          {["Build the page in one go", "No frameworks", "45 minutes, full screen", "The target appears at the start"].map((rule) => (
            <li key={rule} className="flex items-center gap-3">
              <span className="size-1.5 rounded-full bg-brand" /> {rule}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col items-center justify-center p-6">
        <Caption>Starts in</Caption>
        <p className="mt-3 bg-linear-to-b from-foreground to-foreground/50 bg-clip-text text-7xl font-bold tabular-nums tracking-tight text-transparent sm:text-8xl">
          04:59
        </p>
        <div className="mt-8 flex -space-x-2">
          {["A", "M", "R", "K", "Z"].map((letter, i) => (
            <span
              key={letter}
              className={cn(
                "flex size-9 items-center justify-center rounded-full border-2 border-card text-[13px] text-black",
                ["bg-brand", "bg-brand-2", "bg-warning", "bg-neutral-300", "bg-success"][i],
              )}
            >
              {letter}
            </span>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">24 people in the room</p>
      </div>
    </div>
  );
}

const MiniPage = ({ done }: { done: boolean }) => (
  <div className="flex h-full flex-col gap-2.5 rounded-xl bg-white p-3">
    <div className="flex justify-between">
      <span className="h-2 w-10 rounded bg-neutral-800" />
      <span className="h-2 w-16 rounded bg-neutral-300" />
    </div>
    <div className={cn("flex h-[42%] flex-col items-center justify-center gap-2 rounded-lg", done ? "bg-indigo-700" : "bg-indigo-600")}>
      <span className="h-2.5 w-2/3 rounded bg-white" />
      <span className="h-1.5 w-1/2 rounded bg-white/60" />
      <span className={cn("mt-1 h-4 w-14 bg-white", done ? "rounded-full" : "rounded-sm")} />
    </div>
    <div className="grid flex-1 grid-cols-3 gap-2">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className={cn(
            "rounded-lg",
            done || i < 2 ? "border border-neutral-300 bg-neutral-50" : "border border-dashed border-neutral-300",
          )}
        />
      ))}
    </div>
  </div>
);

function BuildScreen() {
  const bars = [
    [30, 22],
    [52, 18],
    [40, 34],
    [58, 16],
    [24, 40],
    [46, 22],
    [34, 12],
  ];
  return (
    <div className="grid h-full grid-cols-2 sm:grid-cols-[1fr_1.15fr_1.15fr]">
      <div className="hidden flex-col border-r border-border p-6 sm:flex">
        <Caption>styles.css</Caption>
        <div className="mt-5 space-y-3">
          {bars.map(([a, b], i) => (
            <div key={i} className="flex gap-2" style={{ paddingLeft: i % 6 ? 14 : 0 }}>
              <span className="h-2 rounded-full bg-brand/70" style={{ width: `${a}%` }} />
              <span className="h-2 rounded-full bg-brand-2/60" style={{ width: `${b}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between text-[13px] text-muted-foreground">
          <span className="flex items-center gap-1.5 font-mono tabular-nums text-foreground">
            <Timer className="size-3.5" /> 32:17
          </span>{" "}
          0 / 4 strikes
        </div>
      </div>
      {[
        ["Your page", false],
        ["Target", true],
      ].map(([label, done]) => (
        <div key={String(label)} className="flex min-h-0 flex-col gap-4 p-4 sm:p-6">
          <Caption>{label}</Caption>
          <div className="min-h-0 flex-1">
            <MiniPage done={Boolean(done)} />
          </div>
        </div>
      ))}
    </div>
  );
}

function ResultsScreen() {
  return (
    <div className="grid h-full sm:grid-cols-[2fr_3fr]">
      <div className="hidden flex-col border-r border-border p-8 sm:flex">
        <Caption>Your result</Caption>
        <p className="mt-2 bg-linear-to-b from-foreground to-foreground/50 bg-clip-text text-7xl font-bold tracking-tight text-transparent">
          #2
        </p>
        <div className="mt-4 h-1.5 rounded-full bg-secondary">
          <div className="h-full w-[78%] rounded-full bg-linear-to-r from-brand to-brand-2" />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">15.5 of 20 points</p>
        <p className="mt-auto text-sm leading-6 text-muted-foreground">&ldquo;Clean layout. Check the spacing on small screens.&rdquo;</p>
      </div>
      <div className="flex flex-col justify-center gap-2 p-4 sm:p-8">
        {BOARD.map(({ rank, name, score, time, me }) => (
          <div
            key={rank}
            className={cn(
              "flex items-center gap-4 rounded-xl border px-4 py-3 text-[15px]",
              me ? "border-transparent bg-foreground text-background" : "border-border text-foreground",
            )}
          >
            <span className="w-4 tabular-nums opacity-70">{rank}</span>
            <span className="min-w-0 flex-1 truncate">{name}</span>
            <b className="tabular-nums">{score}</b>
            <span className="w-16 text-right text-[13px] tabular-nums opacity-70">{time}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const STEPS = [
  {
    icon: Users,
    title: "Join",
    Screen: JoinScreen,
    body: "Enter the room early and wait for the start together.",
    picture: "Example waiting room: a countdown to the start, with 24 people waiting.",
  },
  {
    icon: Hammer,
    title: "Build",
    Screen: BuildScreen,
    body: "Recreate the target in full screen before time runs out.",
    picture: "Example contest screen: your page next to the target, with a timer and a strike count.",
  },
  {
    icon: Trophy,
    title: "Results",
    Screen: ResultsScreen,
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
    const next = { ArrowRight: selected === last ? 0 : selected + 1, ArrowLeft: selected === 0 ? last : selected - 1, Home: 0, End: last }[
      e.key
    ];
    if (next === undefined) return;
    e.preventDefault();
    setSelected(next);
    tabsRef.current[next]?.focus();
  };

  const { Screen, picture } = STEPS[selected];
  return (
    <div className="relative">
      <div aria-hidden className="absolute -inset-x-24 bottom-0 top-24 bg-radial from-brand/15 to-transparent to-65%" />
      <div
        role="tablist"
        aria-label="Parts of a contest"
        onKeyDown={onKeyDown}
        className="relative grid overflow-hidden rounded-2xl border border-border-strong bg-card sm:grid-cols-3"
      >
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
              "relative border-b border-border p-5 text-left transition-colors -outline-offset-2 last:border-b-0 sm:border-b-0 sm:border-r sm:p-6 sm:last:border-r-0",
              selected === index ? "bg-background" : "hover:bg-muted",
            )}
          >
            <span className="flex items-center gap-3 text-[15px]">
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-lg border",
                  selected === index ? "border-foreground bg-foreground text-background" : "border-border-strong text-muted-foreground",
                )}
              >
                <Icon className="size-3.5" aria-hidden />
              </span>
              <span className="tabular-nums text-muted-foreground" aria-hidden>
                0{index + 1}
              </span>
              <span className="text-foreground">{title}</span>
            </span>
            <span className="mt-3 block text-[15px] leading-6 text-muted-foreground">{body}</span>
            {selected === index && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-foreground" />}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${selected}`} tabIndex={0} className="relative mt-6 rounded-2xl">
        <div
          role="img"
          aria-label={picture}
          className="overflow-hidden rounded-2xl border border-border-strong bg-card shadow-2xl shadow-black"
        >
          <div className="flex h-11 items-center gap-2 border-b border-border bg-muted px-4">
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-2.5 rounded-full bg-border-strong" />
            ))}
            <span className="mx-auto rounded-lg border border-border bg-background px-4 py-1 font-mono text-[12px] text-muted-foreground">
              contests/landing-page-sprint
            </span>
            <span className="hidden w-12 sm:block" />
          </div>
          <div className="h-[340px] sm:h-[380px]">
            <Screen />
          </div>
        </div>
      </div>
    </div>
  );
}
