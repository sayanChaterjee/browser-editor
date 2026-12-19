"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { RotateCw } from "lucide-react";
import { checkServers, serversMayBeAsleep } from "@/lib/serverStatus";
import { useServerStatus } from "@/hooks/useServerStatus";
import ServerChecklist from "@/components/ServerChecklist";
import { LogoMark } from "@/components/ui/logo";

// Pages that work without the backend: they show a small notice instead (components/Navbar)
const OPEN_PAGES = ["/"];
// A quick answer shows nothing; the screen appears only if the check takes longer than this
const SHOW_AFTER_MS = 900;
// How long waking usually takes, for the progress bar
const TYPICAL_WAKE_MS = 60_000;

/**
 * Holds every page that needs the backend behind a "Starting FrameRush" screen until all the
 * services are awake (lib/serverStatus). Everything under it is inert: nothing can be clicked,
 * typed or focused, so nobody starts work that the sleeping services would lose.
 */
const noSubscription = () => () => {};

export default function ServerGate() {
  const pathname = usePathname();
  const status = useServerStatus();
  const blocking = !OPEN_PAGES.includes(pathname ?? "");
  const [now, setNow] = useState(() => Date.now());
  // The portal needs document.body: only in the browser, after hydration
  const mounted = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );

  useEffect(() => {
    checkServers();
    const onVisible = () => {
      if (document.visibilityState === "visible" && serversMayBeAsleep()) checkServers({ force: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const waiting = status.phase !== "ready";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [waiting]);

  const show = blocking && waiting && (status.phase !== "checking" || now - (status.askedAt ?? now) > SHOW_AFTER_MS);

  // Everything else on the page can't be used while the screen is up, including what is added
  // meanwhile (the code editor puts its menus and pop-ups straight into <body>)
  useEffect(() => {
    if (!show) return;
    const blocked = new Set<HTMLElement>();
    const block = () => {
      for (const el of document.body.children) {
        if (el instanceof HTMLElement && el.id !== "server-gate" && !blocked.has(el)) {
          el.inert = true;
          blocked.add(el);
        }
      }
    };
    block();
    const observer = new MutationObserver(block);
    observer.observe(document.body, { childList: true });
    document.getElementById("server-gate")?.focus();
    return () => {
      observer.disconnect();
      blocked.forEach((el) => (el.inert = false));
    };
  }, [show]);

  if (!mounted || !show) return null;

  const elapsed = Math.max(0, Math.round((now - (status.since ?? now)) / 1000));
  const progress = Math.min(0.95, (elapsed * 1000) / TYPICAL_WAKE_MS);
  const slow = status.phase === "slow";

  return createPortal(
    <div
      id="server-gate"
      role="dialog"
      aria-modal="true"
      aria-labelledby="server-gate-title"
      aria-describedby="server-gate-text"
      tabIndex={-1}
      className="fixed inset-0 z-[2147483000] flex items-center justify-center overflow-y-auto bg-background/95 px-5 py-10 outline-none backdrop-blur-md"
    >
      <div aria-hidden className="bg-glow pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative w-full max-w-md text-center">
        <LogoMark className="mx-auto size-11 text-foreground" />
        <h1 id="server-gate-title" className="mt-6 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          {status.phase === "checking" ? "Connecting to FrameRush" : "Starting FrameRush"}
        </h1>
        <p id="server-gate-text" className="mt-3 text-pretty text-[15px] leading-6 text-muted-foreground">
          {slow
            ? "This is taking longer than usual. It keeps trying; you can also reload the page."
            : "Our free servers sleep when nobody's around, and waking them takes about a minute. This page carries on by itself."}
        </p>

        <ServerChecklist services={status.services} className="mt-7 text-left" />

        <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
          <div
            className="h-full rounded-full bg-linear-to-r from-brand to-brand-2 transition-[width] duration-500 motion-reduce:transition-none"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
        <p className="mt-2 text-[13px] tabular-nums text-muted-foreground" role="status">
          {status.phase === "checking"
            ? "Checking the servers…"
            : `Waiting ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`}
        </p>

        {slow && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/85"
          >
            <RotateCw className="size-4" aria-hidden /> Reload
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
