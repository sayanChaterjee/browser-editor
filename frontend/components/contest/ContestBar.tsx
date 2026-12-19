import { ShieldAlert, Timer, Trophy } from "lucide-react";
import SaveFailed from "../editor/SaveFailed";
import { cn } from "@/lib/utils";

interface Props {
  title: string;
  /** Formatted, and whether little is left */
  timeLeft: string;
  lowTime: boolean;
  strikes: number;
  maxStrikes: number;
  saveFailed: boolean;
  saveReason?: string;
}

/** Above the editor during a contest: what it is, the time left and the strikes. */
export default function ContestBar({ title, timeLeft, lowTime, strikes, maxStrikes, saveFailed, saveReason }: Props) {
  return (
    <div className="flex h-12 items-center justify-between border-b border-border bg-background px-4">
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <Trophy className="size-4 shrink-0 text-warning" />
        <span className="truncate font-medium text-foreground">{title}</span>
        <span className="flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
          <span className="size-1.5 animate-pulse rounded-full bg-success" /> Live
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span role="status" className="text-[13px]">
          {saveFailed && <SaveFailed reason={saveReason} />}
        </span>
        <span
          className={cn(
            "flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[13px] tabular-nums",
            lowTime ? "border-destructive/40 text-destructive" : "border-border-strong text-foreground",
          )}
          title="Time left"
        >
          <Timer className="size-3.5" />
          {timeLeft}
        </span>
        <span
          className={cn(
            "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[13px] tabular-nums",
            strikes > 0 ? "border-warning/40 text-warning" : "border-border text-muted-foreground",
          )}
          title="Anti-cheat strikes"
        >
          <ShieldAlert className="size-3.5" />
          {strikes}/{maxStrikes}
        </span>
      </div>
    </div>
  );
}
