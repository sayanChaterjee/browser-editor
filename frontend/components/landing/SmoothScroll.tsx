"use client";

import { useEffect } from "react";
import type Lenis from "lenis";
import "lenis/dist/lenis.css";

/**
 * Smooth scrolling for the home page, and links to its sections glide there instead of jumping.
 * Lenis loads after the page; without it, or for people who prefer less motion, the browser and
 * Next.js scroll as usual.
 */
export default function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let lenis: Lenis | undefined;
    let left = false;
    import("lenis").then(
      (module) => {
        if (!left) lenis = new module.default({ autoRaf: true, lerp: 0.12 });
      },
      () => {}, // Offline, for example: normal scrolling stays
    );

    // Before Next.js handles the link, which would jump
    const onClick = (e: MouseEvent) => {
      if (!lenis || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const href = (e.target as Element).closest?.("a")?.getAttribute("href");
      if (!href?.startsWith("/#")) return;
      const section = document.getElementById(href.slice(2));
      if (!section) return;
      e.preventDefault();
      if (window.location.hash !== href.slice(1)) window.history.pushState(null, "", href);
      // To the section's scroll margin, below the bar
      lenis.scrollTo(section, { duration: 1.1 });
    };
    window.addEventListener("click", onClick, true);

    return () => {
      left = true;
      window.removeEventListener("click", onClick, true);
      lenis?.destroy();
    };
  }, []);
  return null;
}
