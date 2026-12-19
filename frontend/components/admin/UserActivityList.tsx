import { Clock, TriangleAlert } from "lucide-react";
import type { Project, Submission } from "@/lib/adminApi";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { cn, duration, timeAgo } from "@/lib/utils";

interface Props {
  projects: Project[];
  submissions: Submission[];
  loading: boolean;
  selectedId: string | undefined;
  onSelect: (activity: Project | Submission) => void;
}

/** The selected user's projects and contest submissions. */
export default function UserActivityList({ projects, submissions, loading, selectedId, onSelect }: Props) {
  return (
    <div className="flex w-72 shrink-0 flex-col overflow-hidden border-r border-border">
      <div className="flex-1 overflow-y-auto p-2">
        <h3 className="px-2 pb-2 pt-1 text-[11px] font-medium uppercase tracking-wider text-subtle-foreground">Projects</h3>
        {loading ? (
          <div className="flex justify-center p-4">
            <Spinner />
          </div>
        ) : projects.length === 0 ? (
          <p className="px-2 pb-2 text-[13px] text-subtle-foreground">No projects</p>
        ) : (
          projects.map((p) => (
            <button
              key={p._id}
              onClick={() => onSelect(p)}
              className={cn(
                "mb-0.5 w-full rounded-md px-3 py-2 text-left transition-colors",
                selectedId === p._id ? "bg-secondary" : "hover:bg-muted",
              )}
            >
              <div className="truncate text-[13px] font-medium text-foreground">{p.name}</div>
              <div className="text-[12px] text-muted-foreground">Updated {timeAgo(p.updatedAt)}</div>
            </button>
          ))
        )}

        <h3 className="px-2 pb-2 pt-5 text-[11px] font-medium uppercase tracking-wider text-subtle-foreground">Submissions</h3>
        {!loading && submissions.length === 0 && <p className="px-2 text-[13px] text-subtle-foreground">No submissions</p>}
        {submissions.map((s) => (
          <button
            key={s._id}
            onClick={() => onSelect(s)}
            className={cn(
              "mb-0.5 w-full rounded-md px-3 py-2 text-left transition-colors",
              selectedId === s._id ? "bg-secondary" : "hover:bg-muted",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-mono text-[12px] text-foreground">#{s._id.slice(-6)}</span>
              <span className="flex items-center gap-1">
                {(s.flags?.length ?? 0) > 0 && (
                  <Badge tone="warning" title={`Flagged for review: ${s.flags!.join(", ")}`}>
                    <TriangleAlert className="size-3" />
                    {s.flags!.length}
                  </Badge>
                )}
                {s.disqualified ? (
                  <Badge tone="danger" title="The user is banned">
                    Disqualified
                  </Badge>
                ) : (
                  <Badge title={s.auto ? "Submitted by the server from the last saved code" : undefined}>{s.auto ? "Auto" : "Final"}</Badge>
                )}
              </span>
            </div>
            <div className="mt-0.5 flex items-center justify-between text-[12px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <Clock className="size-3" /> {duration(s.timeTaken || 0)}
              </span>
              <span>
                {new Date(s.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
