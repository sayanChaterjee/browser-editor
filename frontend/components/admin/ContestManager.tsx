import { useState, useEffect } from "react";
import { Contest, User, fetchAllContests, createContest, updateContest, updateContestStatus, deleteContest } from "@/lib/adminApi";
import WarmUpServers from "@/components/admin/WarmUpServers";
import DeleteContestModal from "@/components/admin/DeleteContestModal";
import ContestEntries from "@/components/admin/ContestEntries";
import PreviewPanel from "@/components/admin/PreviewPanel";
import { EyeOff, ImageIcon, Pencil, Send, Square, Trash2, Trophy, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export default function ContestManager({ users }: { users: User[] }) {
  const [contests, setContests] = useState<Contest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The contest whose entries are open
  const [entriesOf, setEntriesOf] = useState<Contest | null>(null);

  // Form state
  const [title, setTitle] = useState("");
  const [rules, setRules] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [html, setHtml] = useState("");
  const [css, setCss] = useState("");
  const [js, setJs] = useState("");
  const [maxStrikes, setMaxStrikes] = useState("4");
  const [allowExternalFiles, setAllowExternalFiles] = useState(false);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editContestId, setEditContestId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Contest | null>(null);

  const loadContests = async () => {
    try {
      setLoading(true);
      const data = await fetchAllContests();
      setContests(data);
    } catch (err) {
      setError((err instanceof Error && err.message) || "Failed to load contests");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContests();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitLoading(true);
    setError(null);
    try {
      if (!title || !startTime || !endTime) {
        throw new Error("Title and time fields are required");
      }
      if (!imageUrl && !html && !css && !js) {
        throw new Error("Provide either an image URL or code for the question");
      }
      const contest = {
        title,
        rules,
        startTime: new Date(startTime).toISOString(),
        endTime: new Date(endTime).toISOString(),
        imageUrl,
        html,
        css,
        js,
        maxStrikes: Number(maxStrikes),
        allowExternalFiles,
      };
      if (editMode && editContestId) {
        await updateContest(editContestId, contest);
        setEditMode(false);
        setEditContestId(null);
      } else {
        await createContest(contest);
      }
      resetForm();
      await loadContests();
    } catch (err) {
      setError((err instanceof Error && err.message) || (editMode ? "Failed to update contest" : "Failed to create contest"));
    } finally {
      setSubmitLoading(false);
    }
  };

  const resetForm = () => {
    setTitle("");
    setRules("");
    setStartTime("");
    setEndTime("");
    setImageUrl("");
    setHtml("");
    setCss("");
    setJs("");
    setMaxStrikes("4");
    setAllowExternalFiles(false);
    setEditMode(false);
    setEditContestId(null);
  };

  const handleEditClick = (contest: Contest) => {
    setEditMode(true);
    setEditContestId(contest._id);
    setTitle(contest.title);
    setRules(contest.rules || "");

    // Format date for datetime-local input
    const start = new Date(contest.startTime);
    start.setMinutes(start.getMinutes() - start.getTimezoneOffset());
    setStartTime(start.toISOString().slice(0, 16));

    const end = new Date(contest.endTime);
    end.setMinutes(end.getMinutes() - end.getTimezoneOffset());
    setEndTime(end.toISOString().slice(0, 16));

    setImageUrl(contest.imageUrl || "");
    setHtml(contest.html || "");
    setCss(contest.css || "");
    setJs(contest.js || "");
    setMaxStrikes(String(contest.maxStrikes ?? 4));
    setAllowExternalFiles(contest.allowExternalFiles ?? false);

    // Scroll to top
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleStatusChange = async (id: string, newStatus: "pending" | "active" | "ended") => {
    try {
      setError(null);
      await updateContestStatus(id, newStatus);
      await loadContests();
    } catch (err) {
      setError((err instanceof Error && err.message) || "Failed to update status");
    }
  };

  const handleDelete = async (id: string) => {
    await deleteContest(id);
    setDeleting(null);
    if (editContestId === id) resetForm();
    await loadContests();
  };

  const editing = contests.find((c) => c._id === editContestId);
  const strikesFixed = !!editing && ["live", "ended"].includes(phaseOf(editing));

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner className="size-5" />
      </div>
    );
  }

  if (entriesOf) return <ContestEntries contest={entriesOf} users={users} onBack={() => setEntriesOf(null)} />;

  const textarea =
    "w-full rounded-md border border-input bg-background px-3 py-2 text-foreground placeholder:text-subtle-foreground transition-colors hover:border-border-strong focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30";

  return (
    <div className="flex w-full flex-1 flex-col overflow-y-auto">
      {deleting && <DeleteContestModal contest={deleting} onCancel={() => setDeleting(null)} onDelete={() => handleDelete(deleting._id)} />}
      <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border px-6">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">Contests</h2>
          <p className="text-[13px] text-muted-foreground">Create contests, start and end them, and edit their targets.</p>
        </div>
        <WarmUpServers />
      </header>

      <div className="space-y-8 p-6">
        {error && (
          <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-[13px] text-destructive">
            {error}
          </div>
        )}

        <section className="grid gap-px overflow-hidden rounded-xl border border-border bg-border xl:grid-cols-2">
          <div className="bg-card p-6">
            <h3 className="text-sm font-medium text-foreground">{editMode ? "Edit contest" : "New contest"}</h3>
            <form onSubmit={handleCreate} className="mt-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <Label htmlFor="contest-title">Title</Label>
                  <Input
                    id="contest-title"
                    className="mt-1.5"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Weekly battle #42"
                  />
                </div>
                <div>
                  <Label htmlFor="contest-start">Starts</Label>
                  <Input
                    id="contest-start"
                    type="datetime-local"
                    className="mt-1.5"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="contest-end">Ends</Label>
                  <Input
                    id="contest-end"
                    type="datetime-local"
                    className="mt-1.5"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                </div>
                <div className="col-span-2">
                  <Label htmlFor="contest-rules">Rules (optional)</Label>
                  <textarea
                    id="contest-rules"
                    aria-describedby="contest-rules-hint"
                    maxLength={5000}
                    className={cn(textarea, "mt-1.5 h-28 text-sm")}
                    value={rules}
                    onChange={(e) => setRules(e.target.value)}
                    placeholder={"Build the page in one file.\nNo CSS frameworks."}
                  />
                  <p id="contest-rules-hint" className="mt-1 text-[12px] text-subtle-foreground">
                    Plain text. Students can read it before the start, so don&apos;t describe the target here.
                  </p>
                </div>
                <div>
                  <Label htmlFor="contest-strikes">Strike limit</Label>
                  <Input
                    id="contest-strikes"
                    type="number"
                    required
                    min={1}
                    max={20}
                    step={1}
                    className="mt-1.5"
                    disabled={strikesFixed}
                    value={maxStrikes}
                    onChange={(e) => setMaxStrikes(e.target.value)}
                  />
                  <p className="mt-1 text-[12px] text-subtle-foreground">
                    {strikesFixed
                      ? "Fixed: the contest has started."
                      : "This strike ends the contest for a student. It can't change after the start."}
                  </p>
                </div>
                <div>
                  <Label htmlFor="contest-external">Files from other sites</Label>
                  <label className="mt-1.5 flex h-10 items-center gap-2 text-sm text-foreground">
                    <input
                      id="contest-external"
                      type="checkbox"
                      className="size-4 accent-foreground"
                      checked={allowExternalFiles}
                      onChange={(e) => setAllowExternalFiles(e.target.checked)}
                    />
                    Allow in entries
                  </label>
                  <p className="mt-1 text-[12px] text-subtle-foreground">
                    {allowExternalFiles
                      ? "CDN libraries, web fonts and images load, so an entry could also load outside help, or change after it is submitted."
                      : "CDN libraries, web fonts and images don't load in entries. Pick a target that can be built without them."}
                  </p>
                </div>
                <div className="col-span-2">
                  <Label htmlFor="contest-image">Target image URL (optional)</Label>
                  <Input
                    id="contest-image"
                    type="url"
                    className="mt-1.5"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
              </div>

              <div>
                <p className="text-[13px] font-medium text-muted-foreground">Target code</p>
                <p className="mt-1 text-[12px] text-subtle-foreground">
                  {imageUrl
                    ? "Students get only the image. The code stays private and is used to flag entries that match it."
                    : "Without an image, students' browsers receive this code to show the target, so they could read it."}
                </p>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  <textarea
                    aria-label="Target HTML"
                    value={html}
                    onChange={(e) => setHtml(e.target.value)}
                    className={cn(textarea, "h-32 font-mono text-xs")}
                    placeholder="<div>...</div>"
                  />
                  <textarea
                    aria-label="Target CSS"
                    value={css}
                    onChange={(e) => setCss(e.target.value)}
                    className={cn(textarea, "h-32 font-mono text-xs")}
                    placeholder="div { ... }"
                  />
                  <textarea
                    aria-label="Target JavaScript"
                    value={js}
                    onChange={(e) => setJs(e.target.value)}
                    className={cn(textarea, "h-32 font-mono text-xs")}
                    placeholder="console.log(...)"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                {editMode && (
                  <Button type="button" variant="secondary" onClick={resetForm}>
                    Cancel
                  </Button>
                )}
                <Button type="submit" variant="primary" disabled={submitLoading}>
                  {submitLoading ? "Saving..." : editMode ? "Save changes" : "Create contest"}
                </Button>
              </div>
            </form>
          </div>

          <div className="flex min-h-[400px] flex-col bg-background">
            <div className="flex h-9 items-center border-b border-border px-3 text-[11px] font-medium uppercase tracking-wider text-subtle-foreground">
              Target preview
            </div>
            <div className="flex-1">
              {/* As students see it: the image if there is one */}
              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- arbitrary admin-entered URL; next/image needs known hosts
                <img src={imageUrl} alt="Target" className="h-full w-full object-contain" />
              ) : html || css || js ? (
                <PreviewPanel html={html} css={css} js={js} projectName="Live preview" />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center text-center">
                  <ImageIcon className="size-5 text-subtle-foreground" />
                  <p className="mt-2 text-[13px] text-muted-foreground">Add an image URL or target code to preview it</p>
                </div>
              )}
            </div>
          </div>
        </section>

        <section>
          <h3 className="mb-3 text-sm font-medium text-foreground">All contests</h3>
          {contests.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border-strong p-8 text-center text-sm text-muted-foreground">
              No contests yet.
            </p>
          ) : (
            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {contests.map((c) => (
                <div key={c._id} className="flex items-center justify-between gap-4 bg-card px-4 py-3 transition-colors hover:bg-muted">
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-background">
                      {c.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- arbitrary admin-entered URL; next/image needs known hosts
                        <img src={c.imageUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Trophy className="size-4 text-subtle-foreground" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="truncate text-sm font-medium text-foreground">{c.title}</h4>
                        <PhaseBadge contest={c} />
                      </div>
                      <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                        {new Date(c.startTime).toLocaleString()} → {new Date(c.endTime).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {/* Contests open and close on their schedule; publishing makes one visible */}
                    {c.status === "pending" && (
                      <Button size="sm" variant="primary" onClick={() => handleStatusChange(c._id, "active")}>
                        <Send /> Publish
                      </Button>
                    )}
                    {c.status === "active" && phaseOf(c) === "upcoming" && (
                      <Button size="sm" variant="secondary" onClick={() => handleStatusChange(c._id, "pending")}>
                        <EyeOff /> Unpublish
                      </Button>
                    )}
                    {c.status === "active" && phaseOf(c) === "live" && (
                      <Button size="sm" variant="secondary" onClick={() => handleStatusChange(c._id, "ended")}>
                        <Square /> End now
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" aria-label={`Entries of ${c.title}`} onClick={() => setEntriesOf(c)}>
                      <Users /> Entries
                    </Button>
                    <Button size="icon" variant="ghost" aria-label={`Edit ${c.title}`} title="Edit" onClick={() => handleEditClick(c)}>
                      <Pencil />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete ${c.title}`}
                      title="Delete"
                      className="hover:text-destructive"
                      disabled={phaseOf(c) === "live"}
                      onClick={() => setDeleting(c)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

type Phase = "draft" | "upcoming" | "live" | "ended";

// Same rule as contest-service: status publishes (or ends early); the clock does the rest
function phaseOf(c: Contest): Phase {
  if (c.status === "pending") return "draft";
  const now = Date.now();
  if (c.status === "ended" || now >= new Date(c.endTime).getTime()) return "ended";
  return now < new Date(c.startTime).getTime() ? "upcoming" : "live";
}

const PHASE_LABEL: Record<Phase, { label: string; tone: "warning" | "info" | "success" | "neutral" }> = {
  draft: { label: "Draft", tone: "warning" },
  upcoming: { label: "Upcoming", tone: "info" },
  live: { label: "Live", tone: "success" },
  ended: { label: "Ended", tone: "neutral" },
};

function PhaseBadge({ contest }: { contest: Contest }) {
  const { label, tone } = PHASE_LABEL[phaseOf(contest)];
  return (
    <Badge tone={tone}>
      {tone === "success" && <span className="size-1.5 animate-pulse rounded-full bg-success" />}
      {label}
    </Badge>
  );
}
