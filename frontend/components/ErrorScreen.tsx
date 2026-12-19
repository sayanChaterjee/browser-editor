"use client";

import { useEffect, useState } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";
import { reloadForError, shouldReloadFor } from "@/lib/errors";

/**
 * What a crashed page shows instead of a blank screen. Plain links and buttons only: it may be
 * shown because the app's own code failed to load, so it can't count on any of it.
 */
export default function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  const [reloading] = useState(() => shouldReloadFor(error));
  useEffect(() => {
    console.error(error);
    if (reloading) reloadForError();
  }, [error, reloading]);

  return (
    <main data-error-screen className="flex min-h-[calc(100svh-3.5rem)] flex-col items-center justify-center px-6 text-center">
      <div role="alert" className="contents">
        <span className="flex size-11 items-center justify-center rounded-full border border-border bg-card">
          <TriangleAlert className="size-5 text-warning" aria-hidden />
        </span>
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-foreground">
          {reloading ? "Reloading the page…" : "Something went wrong"}
        </h1>
        <p className="mt-2 max-w-sm text-pretty text-sm leading-6 text-muted-foreground">
          {reloading
            ? "Part of the page didn't load. Getting a fresh copy."
            : "This page stopped working. Your saved work is safe. Reloading usually fixes it; if not, check your connection."}
        </p>
        {!reloading && (
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => (reset ? reset() : window.location.reload())}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/85"
            >
              <RotateCw className="size-4" aria-hidden /> Try again
            </button>
            {/* A full load, not client navigation: the app's code may be what failed */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              className="inline-flex h-10 items-center rounded-full border border-border-strong px-5 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              Back to home
            </a>
          </div>
        )}
        {error.digest && !reloading && <p className="mt-6 font-mono text-[11px] text-subtle-foreground">Reference: {error.digest}</p>}
      </div>
    </main>
  );
}
