"use client";

import { useEffect, useRef, useState } from "react";
import PreviewFrame from "../PreviewFrame";
import { buildPreviewDocument } from "@/lib/previewDocument";

interface Props {
  html: string;
  css: string;
  js: string;
  title: string;
  /** The screen width the page should believe it has, in px; shown smaller if there's no room */
  width: number;
  /** For an entry (see PreviewFrame) */
  contest?: { allowExternalFiles?: boolean };
}

/** A page rendered at a fixed screen width and scaled down to fit, so layouts stay comparable. */
export default function ScaledFrame({ html, css, js, title, width, contest }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (!boxRef.current) return;
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(boxRef.current);
    return () => observer.disconnect();
  }, []);

  const scale = box ? Math.min(1, box.width / width) : 1;
  return (
    <div ref={boxRef} className="relative h-full w-full overflow-hidden bg-card">
      {box && (
        <div
          className="absolute top-0 origin-top-left bg-white"
          style={{ width, height: box.height / scale, left: (box.width - width * scale) / 2, transform: `scale(${scale})` }}
        >
          <PreviewFrame
            html={buildPreviewDocument({ html, css, js })}
            sandbox="allow-scripts"
            contest={contest}
            title={title}
            className="block h-full w-full border-none"
          />
        </div>
      )}
    </div>
  );
}
