"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The editor in miniature: HTML, CSS and JavaScript are typed one file after the other, and the
 * page beside them builds up line by line. A picture of the product, not the product: nothing in
 * it runs. It can be paused, and stands still for people who prefer reduced motion.
 */

type Token = [text: string, colour?: "tag" | "name" | "value" | "quiet"];
const COLOURS = { tag: "text-link", name: "text-warning", value: "text-success", quiet: "text-subtle-foreground" };

const t = (text: string): Token => [text, "tag"];
const n = (text: string): Token => [text, "name"];
const v = (text: string): Token => [text, "value"];

const FILES: { name: string; lines: Token[][] }[] = [
  {
    name: "index.html",
    lines: [
      [["<"], t("article"), [" "], n("class"), ["="], v('"card"'), [">"]],
      [["  <"], t("h2"), [">Space Week</"], t("h2"), [">"]],
      [["  <"], t("p"), [">Two days left to join.</"], t("p"), [">"]],
      [["  <"], t("button"), [">Join</"], t("button"), [">"]],
      [["</"], t("article"), [">"]],
    ],
  },
  {
    name: "styles.css",
    lines: [
      [t(".card"), [" {"]],
      [["  "], n("padding"), [": "], v("24px"), [";"]],
      [["  "], n("border-radius"), [": "], v("16px"), [";"]],
      [["  "], n("background"), [": "], v("#4338ca"), [";"]],
      [["  "], n("color"), [": "], v("white"), [";"]],
      [["}"]],
      [t("button"), [" { "], n("border-radius"), [": "], v("99px"), ["; }"]],
    ],
  },
  {
    name: "script.js",
    lines: [
      [t("const"), [" join = document"]],
      [["  ."], n("querySelector"), ["("], v('"button"'), [");"]],
      [["join."], n("onclick"), [" = () => {"]],
      [["  join."], n("textContent"), [" = "], v('"You\'re in"'), [";"]],
      [["};"]],
    ],
  },
];

const lengthOf = (line: Token[]) => line.reduce((sum, [text]) => sum + text.length, 0);
const LENGTHS = FILES.map(({ lines }) => lines.reduce((sum, line) => sum + lengthOf(line), 0));
const KEY_MS = 28;
const HOLD_MS = 1800;

const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (onChange: () => void) => {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/** The lines typed after `chars` characters, and how many are complete. */
function typed(file: number, chars: number) {
  let left = chars;
  let complete = 0;
  const lines = FILES[file].lines.map((line) => {
    const shown: Token[] = [];
    for (const [text, colour] of line) {
      if (left > 0) shown.push([text.slice(0, left), colour]);
      left -= text.length;
    }
    if (left >= 0) complete++;
    return shown;
  });
  const cursorLine = Math.min(complete, lines.length - 1);
  return { lines, complete, cursorLine };
}

export default function HeroDemo({ href, action }: { href: string; action: string }) {
  // Starts with the HTML written, so the server's picture is complete and nothing flashes
  const [{ file, chars }, setPosition] = useState({ file: 0, chars: LENGTHS[0] });
  const reduced = useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
  const [choice, setChoice] = useState<boolean | null>(null);
  const playing = choice ?? !reduced;

  // Nothing to animate while it's scrolled away
  const rootRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (!rootRef.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(rootRef.current);
    return () => observer.disconnect();
  }, []);

  const done = chars >= LENGTHS[file];
  useEffect(() => {
    if (!playing || !visible) return;
    const timer = setTimeout(
      () =>
        setPosition((at) =>
          at.chars < LENGTHS[at.file] ? { ...at, chars: at.chars + 1 } : { file: (at.file + 1) % FILES.length, chars: 0 },
        ),
      done ? HOLD_MS : KEY_MS,
    );
    return () => clearTimeout(timer);
  }, [playing, visible, done, chars]);

  const open = (index: number) => {
    setChoice(false);
    setPosition({ file: index, chars: LENGTHS[index] });
  };

  // Left and right step through the files, unless the keys are meant for something else
  const stepRef = useRef<(by: number) => void>(() => {});
  useEffect(() => {
    stepRef.current = (by) => open((file + by + FILES.length) % FILES.length);
  });
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      const here = e.target === document.body || rootRef.current?.contains(e.target as Node);
      if (here && !e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "ArrowLeft" || e.key === "ArrowRight"))
        stepRef.current(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible]);

  const { lines, complete, cursorLine } = typed(file, chars);
  // What the finished lines so far do to the page
  const html = file === 0 ? complete : FILES[0].lines.length;
  const css = file === 0 ? 0 : file === 1 ? complete : FILES[1].lines.length;
  const joined = file === 2 && done;

  const round =
    "flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";

  return (
    <div
      ref={rootRef}
      className="rounded-[28px] border border-border-strong bg-background/90 p-2 text-left shadow-2xl shadow-black backdrop-blur"
    >
      <p className="sr-only">
        A demo of the editor: a small event card is written in HTML, styled with CSS and given a working button with JavaScript, while the
        preview beside the code updates.
      </p>
      <div aria-hidden className="grid overflow-hidden rounded-[20px] bg-muted sm:grid-cols-2">
        {/* As tall as the longest file, so nothing below moves while it types */}
        <div className="p-5 sm:p-6">
          <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <span className="size-1.5 rounded-full bg-brand" /> {FILES[file].name}
          </p>
          <pre className="mt-4 h-[168px] overflow-hidden font-mono text-[12px] leading-6 text-muted-foreground sm:text-[13px]">
            {lines.map((line, index) => (
              <div key={index} className="h-6">
                {line.map(([text, colour], i) => (
                  <span key={i} className={colour && COLOURS[colour]}>
                    {text}
                  </span>
                ))}
                {index === cursorLine && playing && <span className="ml-px inline-block h-4 w-px translate-y-0.5 bg-foreground" />}
              </div>
            ))}
          </pre>
        </div>
        <div className="p-2 pt-0 sm:pl-0 sm:pt-2">
          <div className="flex h-[210px] items-center justify-center rounded-[14px] bg-white p-6 text-black sm:h-full">
            <div
              className="w-56 transition-all duration-300 motion-reduce:transition-none"
              style={{
                padding: css >= 2 ? 24 : 0,
                borderRadius: css >= 3 ? 16 : 0,
                background: css >= 4 ? "#4338ca" : "transparent",
                color: css >= 5 ? "white" : "black",
              }}
            >
              <p className={cn("text-xl font-bold", html < 2 && "invisible")}>Space Week</p>
              <p className={cn("mt-1 text-sm", html < 3 && "invisible")}>Two days left to join.</p>
              <span
                className={cn(
                  "mt-3 inline-block border border-neutral-500 bg-neutral-100 px-3 py-1 text-[13px] text-black transition-all duration-300 motion-reduce:transition-none",
                  html < 4 && "invisible",
                )}
                style={{ borderRadius: css >= 7 ? 99 : 3 }}
              >
                {joined ? "You're in" : "Join"}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 px-2 pb-1 pt-3 sm:px-3" role="group" aria-label="Demo">
        <button
          type="button"
          aria-label="Previous file"
          onClick={() => open((file + FILES.length - 1) % FILES.length)}
          className={cn(round, "max-[400px]:hidden")}
        >
          <ChevronLeft className="size-4" />
        </button>
        {FILES.map(({ name }, index) => (
          <button
            key={name}
            type="button"
            aria-label={`Show ${name}`}
            aria-pressed={file === index}
            onClick={() => open(index)}
            className="group flex h-9 min-w-6 shrink-0 items-center justify-center px-1"
          >
            <span
              className={cn(
                "h-1.5 rounded-full transition-all motion-reduce:transition-none",
                file === index ? "w-7 bg-foreground" : "w-1.5 bg-subtle-foreground group-hover:bg-foreground",
              )}
            />
          </button>
        ))}
        <button
          type="button"
          aria-label="Next file"
          onClick={() => open((file + 1) % FILES.length)}
          className={cn(round, "max-[400px]:hidden")}
        >
          <ChevronRight className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setChoice(!playing)}
          aria-label={playing ? "Pause the demo" : "Play the demo"}
          className={round}
        >
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        </button>
        <p className="mx-auto hidden items-center gap-1.5 text-[13px] text-muted-foreground sm:flex">
          <kbd className="rounded-md border border-border-strong bg-card px-2 py-0.5 font-sans">←</kbd>
          <kbd className="rounded-md border border-border-strong bg-card px-2 py-0.5 font-sans">→</kbd> to switch files
        </p>
        <Link href={href} className={cn(buttonVariants({ variant: "primary", size: "md" }), "ml-auto rounded-full px-5 sm:ml-0")}>
          {action} <ArrowRight aria-hidden />
        </Link>
      </div>
    </div>
  );
}
