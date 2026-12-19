"use client";

import { useEffect, useState } from "react";
import { setContestActive } from "@/lib/contestLock";

const MESSAGE_MS = 4_000;

/**
 * The way out of a contest is Submit. The site's navigation bar is hidden (lib/contestLock), and
 * Back (button, swipe or Alt+Left) is undone: a spare history entry for this same page is popped
 * instead, and put back. Moving within the app keeps full screen and the tab, so no strike
 * would catch it. Accidental back-swipes are common, so this isn't a strike either.
 * Returns whether someone just tried, to tell them.
 */
export function useStayOnPage(): boolean {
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
      hide = setTimeout(() => setBlockedLeave(false), MESSAGE_MS);
    };
    window.addEventListener("popstate", stay);
    return () => {
      window.removeEventListener("popstate", stay);
      clearTimeout(hide);
      setContestActive(false);
    };
  }, []);
  return blockedLeave;
}
