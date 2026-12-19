"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock } from "lucide-react";
import { Countdown } from "./Countdown";
import { fetchContests, type ContestRow } from "@/lib/contestApi";

/** For signed-in visitors of the landing page: the contest live now, or the next one. */
export default function NextContest() {
  const [contest, setContest] = useState<{ row: ContestRow; live: boolean } | null>(null);

  useEffect(() => {
    fetchContests()
      .then((lists) => {
        const live = lists.live.find((c) => !c.submitted);
        const next = live ?? lists.upcoming[0];
        if (next) setContest({ row: next, live: !!live });
      })
      .catch(() => {});
  }, []);

  if (!contest) return null;
  const { row, live } = contest;
  return (
    <Link
      href={`/contests/${row._id}`}
      className="animate-fadeIn group mt-6 flex min-w-0 items-center gap-3 rounded-full border border-border bg-card py-1.5 pl-2 pr-4 text-sm transition-colors hover:border-border-strong"
    >
      {live ? (
        <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
          <span className="size-1.5 animate-pulse rounded-full bg-success" /> Live
        </span>
      ) : (
        <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
          <CalendarClock className="size-3" /> Next
        </span>
      )}
      <span className="min-w-0 truncate font-medium text-foreground">{row.title}</span>
      <span className="shrink-0 whitespace-nowrap text-muted-foreground">
        {live ? "ends in " : "starts in "}
        <Countdown to={live ? row.endTime : row.startTime} className="text-sm" />
      </span>
      <ArrowRight className="size-3.5 shrink-0 text-subtle-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
