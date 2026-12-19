"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, LogOut, User } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useServerStatus } from "@/hooks/useServerStatus";
import { signOutCompletely } from "@/lib/session";
import { HOME_SECTIONS } from "@/lib/site";
import { isContestActive, subscribeContestActive } from "@/lib/contestLock";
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

/** The home page's section being read, and whether the page has been scrolled at all. */
function useHomeScroll(home: boolean) {
  const [scrolled, setScrolled] = useState(false);
  const [section, setSection] = useState<string | null>(null);
  useEffect(() => {
    if (!home) return;
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
      const middle = window.innerHeight * 0.45;
      const current = HOME_SECTIONS.find(({ href }) => {
        const box = document.getElementById(href.slice(2))?.getBoundingClientRect();
        return box && box.top <= middle && box.bottom > middle;
      });
      setSection(current?.href ?? null);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [home]);
  return home ? { scrolled, section } : { scrolled: false, section: null };
}

/**
 * The bar on top of every page. Visitors get the home page's sections, signed-in users the app.
 * On the home page it lines up with the page's column and draws together into a floating pill once
 * the page is scrolled: only with transforms and opacity, so nothing is laid out again while
 * scrolling. Elsewhere it spans the window and is 56 px high: the editor's layout counts on that.
 */
export default function Navbar({ signedInHint }: { signedInHint: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isLoading, isAuthenticated, unknown } = useAuth();
  // Until the session is checked (or while checks fail), go by its cookie, so the links don't
  // change under the pointer or show "Log in" to someone who is signed in
  const signedIn = isLoading || unknown ? signedInHint : isAuthenticated;
  const links = signedIn ? APP_LINKS : HOME_SECTIONS;
  const home = pathname === "/";
  const { scrolled, section } = useHomeScroll(home);
  // The home page works without the backend, so it isn't held back (components/ServerGate): it says so
  const servers = useServerStatus();
  const starting = home && (servers.phase === "starting" || servers.phase === "slow");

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
  // In a contest: no way out but Submit (lib/contestLock)
  const inContest = useSyncExternalStore(subscribeContestActive, isContestActive, () => false);

  // How far the ends of the bar move in, to sit 24 px inside the pill
  const glide =
    "[--pull:max(0px,calc((min(100vw,80rem)-48rem)/2-1rem))] transition-transform duration-500 ease-out motion-reduce:transition-none";
  const isLit = (href: string) => isCurrent(href) || section === href;

  if (inContest) return null;

  return (
    <header className={cn("sticky top-0 z-[1000]", home ? "h-16" : "h-14 border-b border-border bg-background/80 backdrop-blur-md")}>
      <div
        ref={barRef}
        className={cn(
          "relative flex h-full items-center justify-between gap-4 px-4 md:px-6",
          home && "mx-auto max-w-[1280px] px-5 sm:px-10 md:px-10",
          home && glide,
          home && scrolled && "translate-y-3",
        )}
      >
        {home && (
          <div
            aria-hidden
            className={cn(
              "absolute inset-y-0 left-1/2 w-[calc(100%-1rem)] -translate-x-1/2 rounded-full border border-border-strong bg-card/80 shadow-2xl shadow-black backdrop-blur-xl transition-opacity duration-300 motion-reduce:transition-none md:w-3xl md:max-w-[calc(100%-1rem)]",
              scrolled ? "opacity-100" : "opacity-0",
            )}
          />
        )}
        <div className={cn("relative", home && glide, home && scrolled && "md:translate-x-(--pull)")}>
          <Logo />
        </div>

        <nav aria-label="Main" className={cn("hidden md:block", home ? "absolute left-1/2 -translate-x-1/2" : "ml-2 mr-auto")}>
          <ul className="flex items-center gap-1">
            {links.map(({ href, label }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={isCurrent(href) ? "page" : undefined}
                  className={cn(
                    "text-sm transition-colors",
                    home ? "rounded-full px-4 py-2" : "rounded-md px-3 py-2",
                    isLit(href) ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                    home && isLit(href) && "bg-accent",
                  )}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className={cn("relative flex items-center gap-2", home && glide, home && scrolled && "md:-translate-x-(--pull)")}>
          {/* Only where it fits beside the centred links: not in the pill */}
          {starting && !scrolled && (
            <span
              role="status"
              title="Our free servers sleep when nobody's around; waking them takes about a minute"
              className="hidden items-center gap-2 rounded-full border border-warning/30 bg-warning/10 px-3 py-1.5 text-[12px] text-warning xl:flex"
            >
              <Spinner className="size-3 border-warning/30 border-t-warning" /> Starting servers…
            </span>
          )}
          {!signedIn ? (
            <>
              <Link
                href="/login"
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "hidden md:inline-flex", home && "rounded-full")}
              >
                Log in
              </Link>
              <Link href="/register" className={cn(buttonVariants({ variant: "primary", size: "sm" }), home && "rounded-full px-4")}>
                Get started
              </Link>
            </>
          ) : isLoading ? (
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
                {user ? initials(user.name) : <User className="size-4" aria-hidden />}
              </button>

              {account.open && (
                <div
                  id={account.id}
                  className="animate-fadeIn absolute right-0 top-full mt-2 w-64 rounded-lg border border-border bg-popover p-1 shadow-2xl shadow-black/60"
                >
                  {user && (
                    <>
                      <div className="px-3 py-2.5">
                        <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
                        <p className="truncate text-[13px] text-muted-foreground">{user.email}</p>
                      </div>
                      <div className="my-1 h-px bg-border" />
                    </>
                  )}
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
            className={cn(
              "flex h-10 items-center gap-2 border border-border-strong px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-accent md:hidden",
              home ? "rounded-full px-4" : "rounded-md",
            )}
          >
            <span aria-hidden className="relative block h-2.5 w-3.5">
              <span
                className={cn(
                  "absolute inset-x-0 top-0 h-px bg-current transition-transform motion-reduce:transition-none",
                  menu.open && "translate-y-[4.5px] rotate-45",
                )}
              />
              <span
                className={cn(
                  "absolute inset-x-0 bottom-0 h-px bg-current transition-transform motion-reduce:transition-none",
                  menu.open && "-translate-y-[4.5px] -rotate-45",
                )}
              />
            </span>
            <span className="max-[359px]:sr-only">Menu</span>
          </button>
        </div>

        {menu.open && (
          <nav
            id={menu.id}
            aria-label="Menu"
            className={cn(
              "animate-fadeIn absolute inset-x-0 top-full border border-border bg-background px-4 py-2 shadow-2xl shadow-black md:hidden",
              home && "mx-3 mt-2 rounded-3xl border-border-strong px-5",
            )}
          >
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
