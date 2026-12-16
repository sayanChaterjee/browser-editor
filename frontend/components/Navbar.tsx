"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, LogOut, User } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { signOutCompletely } from "@/lib/session";
import { HOME_SECTIONS } from "@/lib/site";
import { Logo } from "@/components/ui/logo";
import { Spinner } from "@/components/ui/spinner";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const APP_LINKS = [
  { href: "/practice", label: "Practice" },
  { href: "/contests", label: "Contests" },
  { href: "/profile", label: "Projects" },
] as const;

const initials = (name?: string | null) =>
  (name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

/** Open/closed state of a menu that closes on Escape (focus goes back to its button) and on a click outside. */
function useDisclosure(rootRef: React.RefObject<HTMLDivElement | null>, buttonRef: React.RefObject<HTMLButtonElement | null>) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, rootRef, buttonRef]);
  return { open, setOpen, id: useId() };
}

/**
 * The bar on top of every page. Visitors get the home page's sections, signed-in users the app.
 * On the home page it is as wide as the content; elsewhere it spans the window, like the editor.
 * 56 px high: the editor's layout counts on it.
 */
export default function Navbar({ signedInHint }: { signedInHint: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isLoading, isAuthenticated } = useAuth();
  // Until the session is checked, go by its cookie, so the links don't change under the pointer
  const signedIn = isLoading ? signedInHint : isAuthenticated;
  const links = signedIn ? APP_LINKS : HOME_SECTIONS;
  const home = pathname === "/";

  const accountRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const account = useDisclosure(accountRef, accountButtonRef);
  const barRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menu = useDisclosure(barRef, menuButtonRef);
  const [signingOut, setSigningOut] = useState(false);
  const handleLogout = async () => {
    setSigningOut(true);
    await signOutCompletely();
    router.push("/login");
  };

  // A section stays highlighted on its sub-pages (a contest room under Contests)
  const isCurrent = (href: string) => pathname === href || !!pathname?.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-[1000] h-14 border-b border-border bg-background/80 backdrop-blur-md">
      <div ref={barRef} className={cn("relative flex h-full items-center justify-between gap-4 px-4 md:px-6", home && "mx-auto max-w-6xl")}>
        <Logo />

        <nav aria-label="Main" className={cn("hidden md:block", home ? "absolute left-1/2 -translate-x-1/2" : "mr-auto ml-2")}>
          <ul className="flex items-center gap-1">
            {links.map(({ href, label }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={isCurrent(href) ? "page" : undefined}
                  className={cn(
                    "rounded-md px-3 py-2 text-sm transition-colors",
                    isCurrent(href) ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          {!signedIn ? (
            <>
              <Link href="/login" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "hidden md:inline-flex")}>
                Log in
              </Link>
              <Link href="/register" className={buttonVariants({ variant: "primary", size: "sm" })}>
                Get started
              </Link>
            </>
          ) : isLoading || !user ? (
            <span className="size-8 animate-pulse rounded-full bg-secondary motion-reduce:animate-none" />
          ) : (
            <div ref={accountRef} className="relative">
              <button
                ref={accountButtonRef}
                type="button"
                onClick={() => account.setOpen((open) => !open)}
                aria-label="Account"
                aria-expanded={account.open}
                aria-controls={account.id}
                className="flex size-8 items-center justify-center rounded-full border border-border-strong bg-secondary text-xs font-medium text-foreground transition-colors hover:border-foreground/40"
              >
                {initials(user.name)}
              </button>

              {account.open && (
                <div id={account.id} className="animate-fadeIn absolute right-0 top-full mt-2 w-64 rounded-lg border border-border bg-popover p-1 shadow-2xl shadow-black/60">
                  <div className="px-3 py-2.5">
                    <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
                    <p className="truncate text-[13px] text-muted-foreground">{user.email}</p>
                  </div>
                  <div className="my-1 h-px bg-border" />
                  <Link
                    href="/profile"
                    onClick={() => account.setOpen(false)}
                    className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <User className="size-4" aria-hidden /> Projects
                  </Link>
                  <Button
                    variant="ghost"
                    onClick={handleLogout}
                    disabled={signingOut}
                    className="h-auto w-full justify-start px-3 py-2 font-normal"
                  >
                    {signingOut ? <Spinner className="size-4" /> : <LogOut aria-hidden />} {signingOut ? "Logging out…" : "Log out"}
                  </Button>
                </div>
              )}
            </div>
          )}

          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => menu.setOpen((open) => !open)}
            aria-expanded={menu.open}
            aria-controls={menu.id}
            className="flex h-10 items-center gap-2 rounded-md border border-border-strong px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-accent md:hidden"
          >
            <span aria-hidden className="relative block h-2.5 w-3.5">
              <span className={cn("absolute inset-x-0 top-0 h-px bg-current transition-transform motion-reduce:transition-none", menu.open && "translate-y-[4.5px] rotate-45")} />
              <span className={cn("absolute inset-x-0 bottom-0 h-px bg-current transition-transform motion-reduce:transition-none", menu.open && "-translate-y-[4.5px] -rotate-45")} />
            </span>
            Menu
          </button>
        </div>

        {menu.open && (
          <nav id={menu.id} aria-label="Menu" className="animate-fadeIn absolute inset-x-0 top-full border-b border-border bg-background px-4 pb-4 pt-2 shadow-2xl shadow-black md:hidden">
            <ul>
              {[...links, ...(signedIn ? [] : [{ href: "/login", label: "Log in" }])].map(({ href, label }) => (
                <li key={href} className="border-b border-border last:border-0">
                  <Link
                    href={href}
                    aria-current={isCurrent(href) ? "page" : undefined}
                    onClick={() => menu.setOpen(false)}
                    className="flex min-h-12 items-center justify-between text-[15px] text-foreground"
                  >
                    {label} <ArrowRight className="size-4 text-subtle-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </header>
  );
}
