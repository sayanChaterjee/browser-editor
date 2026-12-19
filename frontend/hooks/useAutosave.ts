"use client";

import { useCallback, useEffect, useState } from "react";
import { lastingReason } from "../lib/api";
import { syncProject, type Code } from "../lib/projectsApi";

// This long after the last edit, or after a save that failed
const AUTOSAVE_MS = 1_500;
const AUTOSAVE_RETRY_MS = 5_000;

interface AutosaveProps extends Code {
  projectId: string | null;
  isLoading: boolean;
}

/** Practice autosave: sends the files that changed shortly after the last edit, and retries. */
export function useAutosave({ projectId, html, css, js, isLoading }: AutosaveProps) {
  // What the server has
  const [synced, setSynced] = useState<Code>({ html: "", css: "", js: "" });
  // The last failed autosave: a new object each time, so the effect below runs again and retries
  const [failed, setFailed] = useState<{ projectId: string; reason?: string } | null>(null);

  const unsynced = html !== synced.html || css !== synced.css || js !== synced.js;
  const autosaveFailed = unsynced && !!failed && failed.projectId === projectId;

  /** The server has this code now (it was loaded from there, or just saved). */
  const markSynced = useCallback((code: Code) => {
    setSynced({ html: code.html, css: code.css, js: code.js });
    setFailed(null);
  }, []);

  useEffect(() => {
    if (!projectId || isLoading || !unsynced) return;

    const timer = setTimeout(
      async () => {
        const changed: Partial<Code> = {};
        if (html !== synced.html) changed.html = html;
        if (css !== synced.css) changed.css = css;
        if (js !== synced.js) changed.js = js;
        try {
          await syncProject(projectId, changed);
          markSynced({ html, css, js });
        } catch (err) {
          console.error("Auto-sync failed:", err);
          setFailed({ projectId, reason: lastingReason(err) });
        }
      },
      autosaveFailed ? AUTOSAVE_RETRY_MS : AUTOSAVE_MS,
    );

    return () => clearTimeout(timer);
  }, [html, css, js, projectId, isLoading, synced, unsynced, failed, autosaveFailed, markSynced]);

  return { autosaveFailed, autosaveReason: autosaveFailed ? failed?.reason : undefined, markSynced };
}
