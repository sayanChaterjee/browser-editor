"use client";

import { useState } from "react";
import { Flame } from "lucide-react";
import { checkServers } from "@/lib/serverStatus";
import { useServerStatus } from "@/hooks/useServerStatus";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/**
 * For organisers: wake every service a few minutes before a contest, so the first students in
 * don't wait for a cold start. They stay awake while anyone is in the waiting room or the contest.
 */
export default function WarmUpServers() {
  const status = useServerStatus();
  const [asked, setAsked] = useState(false);
  const waking = status.phase !== "ready";

  return (
    <div className="flex items-center gap-3">
      {asked && (
        <span role="status" className="text-[13px] text-muted-foreground">
          {waking
            ? "Waking the servers…"
            : `All servers ready${status.checkedAt ? ` · checked ${new Date(status.checkedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}`}
        </span>
      )}
      <Button
        size="sm"
        variant="secondary"
        disabled={asked && waking}
        title="Wakes every service. Use it about 10 minutes before a contest starts."
        onClick={() => {
          setAsked(true);
          checkServers({ force: true });
        }}
      >
        {asked && waking ? <Spinner /> : <Flame />} Warm up servers
      </Button>
    </div>
  );
}
