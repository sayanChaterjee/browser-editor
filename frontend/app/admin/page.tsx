"use client";

import { useEffect, useState } from "react";
import { User, Project, Submission, fetchAllUsers, fetchUserProjectsAdmin, fetchUserSubmissionsAdmin } from "@/lib/adminApi";
import { ApiError } from "@/lib/api";
import { fetchProfile } from "@/lib/userApi";
import UserActivityList from "@/components/admin/UserActivityList";
import UserHeader from "@/components/admin/UserHeader";
import UserList from "@/components/admin/UserList";
import PreviewPanel from "@/components/admin/PreviewPanel";
import SubmissionSignals from "@/components/admin/SubmissionSignals";
import ContestReplay from "@/components/admin/ContestReplay";
import ContestManager from "@/components/admin/ContestManager";
import { useRouter } from "next/navigation";
import { ArrowLeft, Lock, MousePointerClick, Users, X, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export default function AdminDashboard() {
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"users" | "contests">("users");

  const [projects, setProjects] = useState<Project[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [selectedActivity, setSelectedActivity] = useState<Project | Submission | null>(null);

  const [loading, setLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  // The submission whose replay is open (closes by itself when another item is selected)
  const [replayOf, setReplayOf] = useState<string | null>(null);

  // Initial fetch of all users and check authorization
  useEffect(() => {
    const init = async () => {
      try {
        // Fetch current user profile to check isAdmin flag
        const profile = await fetchProfile().catch((err) => {
          if (err instanceof ApiError) return null;
          throw err;
        });
        if (!profile) {
          router.push("/login");
          return;
        }

        setMyId(profile.id ?? null);
        if (!profile.isAdmin) {
          setIsAuthorized(false);
          setLoading(false);
          return;
        }

        setIsAuthorized(true);
        const userData = await fetchAllUsers();
        setUsers(userData);
      } catch (err) {
        console.error("Failed to init dashboard:", err);
        setError("Failed to load users. Please ensure you are logged in.");
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [router]);

  // Fetch projects/submissions when user is selected
  useEffect(() => {
    if (!selectedUser) return;

    const fetchUserData = async () => {
      setDataLoading(true);
      try {
        // Projects come from code-service, submissions from contest-service: show whichever
        // loaded, and say which didn't (one failing used to blank both lists)
        const [projResult, subResult] = await Promise.allSettled([
          fetchUserProjectsAdmin(selectedUser._id),
          fetchUserSubmissionsAdmin(selectedUser._id),
        ]);
        const projData = projResult.status === "fulfilled" ? projResult.value : [];
        const subData = subResult.status === "fulfilled" ? subResult.value : [];
        setProjects(projData);
        setSubmissions(subData);
        const failed = [projResult.status === "rejected" && "projects", subResult.status === "rejected" && "submissions"].filter(Boolean);
        if (failed.length) setError(`Couldn't load this user's ${failed.join(" and ")}.`);

        // Auto-select the most recent activity
        if (projData.length > 0) {
          setSelectedActivity(projData[0]);
        } else if (subData.length > 0) {
          setSelectedActivity(subData[0]);
        } else {
          setSelectedActivity(null);
        }
      } catch (err) {
        console.error("Failed to fetch user data:", err);
      } finally {
        setDataLoading(false);
      }
    };

    fetchUserData();
  }, [selectedUser]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <Spinner className="size-5" />
      </div>
    );
  }

  if (isAuthorized === false) {
    return (
      <div className="flex h-screen items-center justify-center bg-background p-8 text-center">
        <div className="flex max-w-sm flex-col items-center">
          <div className="flex size-10 items-center justify-center rounded-full border border-border bg-card">
            <Lock className="size-4 text-muted-foreground" />
          </div>
          <h1 className="mt-4 text-lg font-semibold tracking-tight text-foreground">Admins only</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your account doesn&apos;t have access to the admin console.</p>
          <Button variant="secondary" className="mt-6" onClick={() => router.push("/practice")}>
            <ArrowLeft /> Back to practice
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      {/* Sidebar: users and contests */}
      <aside className="z-10 flex w-80 shrink-0 flex-col border-r border-border bg-background">
        <div className="flex h-14 items-center justify-between border-b border-border px-4">
          <div className="flex items-center gap-2">
            <Logo href="/practice" />
            <Badge>Admin</Badge>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Back to practice"
            title="Back to practice"
            onClick={() => router.push("/practice")}
          >
            <ArrowLeft />
          </Button>
        </div>

        <div className="flex gap-1 border-b border-border px-3">
          {(["users", "contests"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={cn(
                "-mb-px border-b px-2.5 py-2.5 text-sm capitalize transition-colors",
                activeTab === tab ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-hidden">
          {activeTab === "users" ? (
            <UserList
              users={users}
              selectedUserId={selectedUser?._id || null}
              onSelectUser={setSelectedUser}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
            />
          ) : (
            <p className="p-6 text-center text-sm text-muted-foreground">Manage contests on the right.</p>
          )}
        </div>
      </aside>

      {/* Main area */}
      <main className="flex min-w-0 flex-1 flex-col bg-background">
        {activeTab === "contests" ? (
          <ContestManager users={users} />
        ) : selectedUser ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            <UserHeader
              key={selectedUser._id}
              user={selectedUser}
              myId={myId}
              strikes={selectedActivity ? selectedActivity.warningCount || 0 : null}
              onChanged={(updated) => {
                setSelectedUser((current) => (current?._id === updated._id ? updated : current));
                setUsers((prev) => prev.map((u) => (u._id === updated._id ? updated : u)));
              }}
            />

            <div className="flex min-h-0 flex-1 overflow-hidden">
              <UserActivityList
                projects={projects}
                submissions={submissions}
                loading={dataLoading}
                selectedId={selectedActivity?._id}
                onSelect={setSelectedActivity}
              />

              {/* Preview */}
              <div className="relative flex min-w-0 flex-1 flex-col">
                {selectedActivity && !("name" in selectedActivity) && (
                  <SubmissionSignals submission={selectedActivity} onReplay={() => setReplayOf(selectedActivity._id)} />
                )}
                {selectedActivity && replayOf === selectedActivity._id ? (
                  <div className="min-h-0 flex-1">
                    <ContestReplay submissionId={selectedActivity._id} onClose={() => setReplayOf(null)} />
                  </div>
                ) : selectedActivity ? (
                  <div className="min-h-0 flex-1">
                    <PreviewPanel
                      html={selectedActivity.html}
                      css={selectedActivity.css}
                      js={selectedActivity.js}
                      contest={"name" in selectedActivity ? undefined : selectedActivity}
                      projectName={("name" in selectedActivity && selectedActivity.name) || `Submission #${selectedActivity._id.slice(-6)}`}
                    />
                  </div>
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center text-center">
                    <MousePointerClick className="size-5 text-subtle-foreground" />
                    <p className="mt-3 text-sm text-muted-foreground">Select a project or submission to preview it</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-12 text-center">
            <div className="flex size-10 items-center justify-center rounded-full border border-border bg-card">
              <Users className="size-4 text-muted-foreground" />
            </div>
            <h2 className="mt-4 text-lg font-semibold tracking-tight text-foreground">Select a user</h2>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              See their projects and contest submissions, preview their code, and ban or unban them.
            </p>
          </div>
        )}
      </main>

      {error && (
        <div className="animate-fadeIn fixed bottom-4 right-4 flex items-start gap-3 rounded-lg border border-border-strong bg-popover px-4 py-3 text-sm shadow-2xl shadow-black">
          <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <span className="text-foreground">{error}</span>
          <button onClick={() => setError(null)} aria-label="Dismiss" className="text-subtle-foreground hover:text-foreground">
            <X className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}
