"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import KitePage, { type Styled } from "./KitePage";

/**
 * A contest in miniature: CSS is typed, "Your page" changes with every finished line, and the target
 * waits beside it. A picture of the product, not the product: nothing in it runs. It can be paused,
 * and stands still for people who prefer reduced motion.
 */

type Token = [text: string, kind?: "selector" | "value"];
type Line = { tokens: Token[]; does?: keyof Styled };
const rule = (selector: string): Line => ({ tokens: [[selector, "selector"], [" {"]] });
const set = (property: string, value: string, does: keyof Styled): Line => ({
  tokens: [[`  ${property}: `], [value, "value"], [";"]],
  does,
});
const END: Line = { tokens: [["}"]] };
const BLANK: Line = { tokens: [] };

const FIRST_LINE = 18;
const LINES: Line[] = [
  rule(".hero"),
  set("min-height", "360px", "height"),
  set("background", "#f7a957", "background"),
  set("padding", "40px", "padding"),
  END,
  BLANK,
  rule(".hero h1"),
  set("font-size", "52px", "fontSize"),
  set("line-height", "1", "lineHeight"),
  END,
  BLANK,
  rule(".join"),
  set("background", "#26122f", "buttonBackground"),
  set("color", "white", "buttonColour"),
  set("border-radius", "99px", "buttonRadius"),
  END,
];
const lengthOf = ({ tokens }: Line) => tokens.reduce((sum, [text]) => sum + text.length, 0);
const TOTAL = LINES.reduce((sum, line) => sum + lengthOf(line), 0);

const KEY_MS = 48;
const HOLD_MS = 3500;
const KEYS_PER_SECOND = Math.round(1000 / KEY_MS);
const CLOCK_START = 32 * 60 + 17;

/** The lines as typed after `chars` characters, the one with the cursor, and what the finished ones do. */
function typed(chars: number) {
  let left = chars;
  let cursor = 0;
  const styled: Styled = {
    height: false,
    background: false,
    padding: false,
    fontSize: false,
    lineHeight: false,
    buttonBackground: false,
    buttonColour: false,
    buttonRadius: false,
  };
  const lines = LINES.map((line, index) => {
    const started = index === 0 || left > 0;
    if (started) cursor = index;
    if (started && left >= lengthOf(line) && line.does) styled[line.does] = true;
    const shown: Token[] = [];
    for (const [text, kind] of line.tokens) {
      if (left > 0) shown.push([text.slice(0, left), kind]);
      left -= text.length;
    }
    return { started, shown };
  });
  return { lines, cursor, styled };
}

const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (onChange: () => void) => {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

const Label = ({ children }: { children: React.ReactNode }) => (
  <div className="mb-3 flex h-5 items-center justify-between text-sm leading-5 text-muted-foreground">{children}</div>
);

export default function HeroDemo() {
  // Starts with everything written, so the server's picture is complete and nothing flashes
  const [chars, setChars] = useState(TOTAL);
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

  useEffect(() => {
    if (!playing || !visible) return;
    const done = chars >= TOTAL;
    const timer = setTimeout(() => setChars(done ? 0 : chars + 1), done ? HOLD_MS : KEY_MS);
    return () => clearTimeout(timer);
  }, [playing, visible, chars]);

  const { lines, cursor, styled } = typed(chars);
  const clock = CLOCK_START - Math.floor(chars / KEYS_PER_SECOND);

  return (
    <div ref={rootRef} className="overflow-hidden rounded-2xl border border-border bg-card">
      <p className="sr-only">
        An example contest: the CSS on the left is typed line by line, your page changes with it, and the target to match is beside it. A
        clock counts down.
      </p>
      <div
        aria-hidden
        className="flex h-14 items-center gap-3 border-b border-border pl-4 pr-3 text-[15px] text-muted-foreground sm:gap-6 sm:pl-5"
      >
        <span className="flex flex-1 items-center gap-6">
          <span className="text-foreground">Kite Day</span>
          <span className="hidden sm:inline">45 minutes</span>
        </span>
        <span className="font-mono text-xl tabular-nums text-clock sm:text-2xl">
          {Math.floor(clock / 60)}:{String(clock % 60).padStart(2, "0")}
        </span>
        <span className="flex flex-1 items-center justify-end gap-6">
          <span className="hidden sm:inline">0 of 4 strikes</span>
          <span className="flex h-9 items-center rounded-[10px] bg-primary px-4 text-primary-foreground">Submit</span>
        </span>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-[272px_1fr_1fr]">
        <div aria-hidden className="hidden border-r border-border p-4 lg:block">
          <Label>styles.css</Label>
          <pre className="font-mono text-[13px] leading-6 text-muted-foreground">
            {lines.map(({ started, shown }, index) => (
              <div key={index} className={cn("-mx-4 h-6 px-4", index === cursor && "bg-secondary")}>
                {started && <span className="inline-block w-8 text-muted-foreground/60">{index + FIRST_LINE}</span>}
                {shown.map(([text, kind], i) => (
                  <span key={i} className={cn(kind === "selector" && "text-foreground", kind === "value" && "text-[#e9b98f]")}>
                    {text}
                  </span>
                ))}
                {index === cursor && <span className="ml-px inline-block h-4 w-0.5 translate-y-[3px] bg-foreground" />}
              </div>
            ))}
          </pre>
        </div>
        <div className="p-4 md:border-r md:border-border">
          <Label>
            <span aria-hidden>Your page</span>
            <button
              type="button"
              onClick={() => setChoice(!playing)}
              aria-label={playing ? "Pause the demo" : "Play the demo"}
              className="-my-2 -mr-2 flex size-9 items-center justify-center rounded-lg transition-colors hover:bg-accent hover:text-foreground"
            >
              {playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
            </button>
          </Label>
          <KitePage styled={styled} />
        </div>
        <div className="p-4 max-md:order-first max-md:border-b max-md:border-border">
          <Label>
            <span aria-hidden>Target</span>
          </Label>
          <KitePage />
        </div>
      </div>
    </div>
  );
}
