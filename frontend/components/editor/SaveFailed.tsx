import { CloudOff } from "lucide-react";

/** Shown in place of the usual status while autosaves aren't reaching the server. */
export default function SaveFailed() {
  return (
    <span
      className="inline-flex items-center gap-1.5 text-warning"
      title="Your changes are also kept in this browser. Keep this page open until they are saved."
    >
      <CloudOff className="size-3.5 shrink-0" /> Not saved to the server. Retrying…
    </span>
  );
}
