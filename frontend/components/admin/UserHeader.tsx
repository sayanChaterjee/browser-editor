"use client";

import { useState } from "react";
import { Ban, Crown, ShieldCheck, ShieldMinus, ShieldPlus } from "lucide-react";
import { setUserBanned, setUserRole, type User } from "@/lib/adminApi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

interface Props {
  user: User;
  /** The signed-in admin: nobody changes their own role */
  myId: string | null;
  /** Of the project or submission shown; null when none is */
  strikes: number | null;
  onChanged: (user: User) => void;
}

/** Who the selected user is, and what an admin can do about them: role and ban. */
export default function UserHeader({ user, myId, strikes, onChanged }: Props) {
  const [moderating, setModerating] = useState(false);
  const [moderationError, setModerationError] = useState<string | null>(null);

  const moderate = async (question: string | null, change: () => Promise<User>) => {
    if (question && !window.confirm(question)) return;
    setModerating(true);
    setModerationError(null);
    try {
      onChanged(await change());
    } catch (err) {
      setModerationError(err instanceof Error ? err.message : "The change failed");
    } finally {
      setModerating(false);
    }
  };

  const toggleAdmin = () => {
    const role = user.role === "admin" ? "user" : "admin";
    const question =
      role === "admin"
        ? `Make ${user.name} an admin? They can manage users and contests from their next request.`
        : `Remove ${user.name}'s admin rights?`;
    return moderate(question, () => setUserRole(user._id, role));
  };
  const toggleBan = () =>
    moderate(user.banned ? null : `Ban ${user.name}? They are signed out immediately and can't sign in again until unbanned.`, () =>
      setUserBanned(user._id, !user.banned),
    );

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-6 border-b border-border px-6">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border-strong bg-secondary text-sm font-medium">
          {user.name[0]?.toUpperCase()}
        </div>
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 truncate text-sm font-medium text-foreground">
            {user.name}
            {user.isOwner ? (
              <Badge tone="info" title="Set in ADMIN_EMAILS: always an admin">
                <Crown className="size-3" /> Owner
              </Badge>
            ) : (
              user.role === "admin" && <Badge tone="info">Admin</Badge>
            )}
            {user.banned && <Badge tone="danger">Banned</Badge>}
          </h2>
          <p className="truncate font-mono text-[12px] text-muted-foreground">{user.email}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-6">
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-wider text-subtle-foreground">Strikes</p>
          <p
            className={cn(
              "text-sm font-medium tabular-nums",
              strikes === null
                ? "text-subtle-foreground"
                : strikes >= 3
                  ? "text-destructive"
                  : strikes > 0
                    ? "text-warning"
                    : "text-foreground",
            )}
          >
            {strikes ?? "-"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-wider text-subtle-foreground">Joined</p>
          <p className="text-sm font-medium text-foreground">{new Date(user.createdAt).toLocaleDateString()}</p>
        </div>
        <div className="flex flex-col items-end">
          <div className="flex gap-2">
            {/* Owners keep their role; nobody changes their own */}
            {!user.isOwner && user._id !== myId && (
              <Button size="sm" variant="secondary" onClick={toggleAdmin} disabled={moderating}>
                {user.role === "admin" ? (
                  <>
                    <ShieldMinus /> Remove admin
                  </>
                ) : (
                  <>
                    <ShieldPlus /> Make admin
                  </>
                )}
              </Button>
            )}
            <Button size="sm" variant={user.banned ? "secondary" : "danger-outline"} onClick={toggleBan} disabled={moderating}>
              {moderating ? (
                <Spinner />
              ) : user.banned ? (
                <>
                  <ShieldCheck /> Unban
                </>
              ) : (
                <>
                  <Ban /> Ban
                </>
              )}
            </Button>
          </div>
          {moderationError && <span className="mt-1 max-w-[200px] text-right text-[11px] text-destructive">{moderationError}</span>}
        </div>
      </div>
    </header>
  );
}
