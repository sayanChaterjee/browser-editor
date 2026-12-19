import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Logo } from "@/components/ui/logo";
import WakeBackend from "@/components/WakeBackend";
import NextContest from "@/components/contest/NextContest";
import ContestSteps from "@/components/landing/ContestSteps";
import FeatureGrid from "@/components/landing/FeatureGrid";
import HeroDemo from "@/components/landing/HeroDemo";
import ProductWall from "@/components/landing/ProductWall";
import Topics from "@/components/landing/Topics";
import { hasSessionCookie } from "@/lib/signedIn";
import { HOME_SECTIONS, SITE_TAGLINE } from "@/lib/site";
import { cn } from "@/lib/utils";

// README.md "Results" (loadtest/results/v5.md): k6 with 100 users against the local stack, not the live site
const NUMBERS = [
  { value: "~195 ms", label: "to autosave in a contest, for 95 in 100 saves" },
  { value: "34 ms", label: "through the gateway, for 95 in 100 requests" },
  { value: "0%", label: "failed requests while opening the editor" },
  { value: "100", label: "simulated people working at the same time" },
];

const WIDTH = "mx-auto w-full max-w-6xl px-5 sm:px-8";

/** Small cards around the demo, where there is room: what the product tells you as you work. */
function FloatingCards() {
  const card = "absolute rounded-2xl border border-border-strong bg-card/90 px-4 py-3.5 text-left shadow-2xl shadow-black backdrop-blur";
  return (
    <div aria-hidden className="hidden min-[1240px]:block">
      <div className={cn(card, "-left-56 top-8 w-56 -rotate-4")}>
        <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Your score</p>
        <p className="mt-1.5 text-3xl font-bold tabular-nums">
          18 <span className="text-base font-normal text-muted-foreground">/ 20</span>
        </p>
        <div className="mt-2.5 h-1.5 rounded-full bg-secondary">
          <div className="h-full w-[90%] rounded-full bg-linear-to-r from-brand to-brand-2" />
        </div>
        <p className="mt-2.5 text-[13px] text-muted-foreground">Landing page sprint</p>
      </div>
      <div className={cn(card, "-left-48 bottom-2 w-48 rotate-3")}>
        <p className="flex items-center gap-2 text-sm">
          <span className="size-1.5 rounded-full bg-success" /> Saved
        </p>
        <p className="mt-1 font-mono text-[12px] text-muted-foreground">index.html, just now</p>
      </div>
      <div className={cn(card, "-right-56 top-6 w-56 rotate-4")}>
        <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Next contest</p>
        <p className="mt-1.5 font-bold">Pricing page, 45 min</p>
        <p className="mt-1 text-[13px] tabular-nums text-muted-foreground">Starts in 04:59, 24 waiting</p>
      </div>
      <div className={cn(card, "-right-48 -bottom-2 w-48 -rotate-3 border-transparent bg-foreground text-background")}>
        <p className="text-[13px] opacity-70">Leaderboard</p>
        <p className="mt-0.5 text-lg font-bold">You&apos;re first</p>
        <p className="mt-0.5 text-[12px] opacity-70">of 24 entries</p>
      </div>
    </div>
  );
}

function SectionIntro({ label, title, children }: { label: string; title: string; children: React.ReactNode }) {
  return (
    <div className="reveal mb-12 border-t border-border pt-9">
      <p className="text-[12px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      <div className="mt-4 grid gap-5 md:grid-cols-2 md:items-end">
        <h2 className="max-w-md text-balance text-4xl font-bold leading-[1.1] tracking-tight text-foreground sm:text-[2.8rem]">{title}</h2>
        <p className="max-w-lg text-pretty text-[17px] leading-7 text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}

export default async function Home() {
  const signedIn = await hasSessionCookie();
  const start = signedIn ? { href: "/practice", label: "Open practice" } : { href: "/register", label: "Get started" };

  return (
    <>
      <main className="overflow-x-clip">
        <WakeBackend />

        {/* Starts under the navigation bar, which has no background of its own here */}
        <section className="relative isolate -mt-16 px-4 pb-20 pt-32 text-center sm:px-8 sm:pt-40">
          <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden [mask-image:linear-gradient(to_bottom,black_70%,transparent)]">
            <ProductWall className="opacity-35" />
            <div className="bg-glow absolute inset-0" />
            <div className="bg-dots absolute inset-0 [mask-image:radial-gradient(ellipse_60%_60%_at_50%_35%,black,transparent)]" />
            {/* Quiet behind the words */}
            <div className="absolute inset-x-0 top-0 h-[620px] bg-radial-[ellipse_45%_50%_at_50%_45%] from-background/60 to-transparent" />
          </div>

          <p className="inline-flex items-center gap-2 rounded-full border border-border-strong bg-background px-3.5 py-1.5 text-[13px] text-muted-foreground">
            <span aria-hidden className="size-1.5 rounded-full bg-success" /> HTML, CSS and JavaScript, live as you type
          </p>
          <h1 className="mx-auto mt-6 max-w-4xl text-balance text-[2.7rem] font-bold leading-[1.02] tracking-[-0.025em] text-foreground sm:text-6xl lg:text-[4.4rem]">
            {SITE_TAGLINE}.
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-pretty text-lg leading-[1.65] text-muted-foreground">
            Practise with an instant preview and nothing to install. Then race the clock in contests judged by people.
          </p>
          {signedIn && (
            <div className="flex justify-center">
              <NextContest />
            </div>
          )}

          <div className="relative mx-auto mt-14 max-w-3xl">
            <FloatingCards />
            <div className="relative">
              <HeroDemo href={start.href} action={start.label} />
            </div>
          </div>
        </section>

        <Topics />

        <section id="how" className={cn(WIDTH, "scroll-mt-20 py-24")}>
          <SectionIntro label="How it works" title="From the countdown to the leaderboard.">
            Everyone gets the same target and the same clock. Join the room, build the page, and see how your work was scored.
          </SectionIntro>
          <ContestSteps />
        </section>

        <section id="results" aria-labelledby="results-title" className="relative isolate scroll-mt-20 py-28">
          <div
            aria-hidden
            className="bg-grid absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,transparent,black_30%,black_70%,transparent)]"
          />
          <div aria-hidden className="absolute inset-0 -z-10 bg-radial-[ellipse_42%_46%_at_50%_48%] from-brand/30 to-transparent" />
          <div className={WIDTH}>
            <h2 id="results-title" className="text-center text-[12px] uppercase tracking-[0.16em] text-muted-foreground">
              Fast when everyone saves at once
            </h2>
            <dl className="reveal mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border-strong bg-border-strong lg:grid-cols-4">
              {NUMBERS.map(({ value, label }) => (
                <div key={value} className="flex flex-col-reverse justify-end bg-card p-5 sm:p-8">
                  <dt className="mt-2 text-sm leading-5 text-muted-foreground sm:text-[15px]">{label}</dt>
                  <dd className="bg-linear-to-br from-foreground to-foreground/60 bg-clip-text text-3xl font-bold tabular-nums tracking-tight text-transparent sm:text-5xl">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-5 text-center text-[13px] text-muted-foreground">Measured in our own load tests, on a test system.</p>
          </div>
        </section>

        <section id="features" className={cn(WIDTH, "scroll-mt-20 py-24")}>
          <SectionIntro label="Made with care" title="Made for practice, ready for contests.">
            It&apos;s the same editor for both, so nothing is new on the day. The details below are the ones you notice when they&apos;re
            missing.
          </SectionIntro>
          <FeatureGrid />
        </section>

        <section className={cn(WIDTH, "pb-28 pt-8")}>
          <div className="reveal relative isolate overflow-hidden rounded-[28px] bg-foreground px-6 py-20 text-center text-background sm:py-28">
            <ProductWall className="-z-10 opacity-50" />
            <div aria-hidden className="absolute inset-0 -z-10 bg-radial-[ellipse_60%_80%_at_50%_0%] from-brand/55 to-transparent" />
            <div aria-hidden className="absolute inset-0 -z-10 bg-radial-[ellipse_45%_55%_at_50%_50%] from-foreground/85 to-transparent" />
            <h2 className="mx-auto max-w-2xl text-balance text-4xl font-bold leading-[1.08] tracking-tight sm:text-6xl">
              {signedIn ? "Pick up where you left off." : "Your first page is a minute away."}
            </h2>
            <p className="mx-auto mt-5 max-w-md text-balance text-lg text-neutral-700">
              {signedIn ? "Your projects are waiting in practice." : "Sign up with Google and a starter project is ready for you."}
            </p>
            <Link
              href={start.href}
              className="mt-9 inline-flex h-12 items-center gap-2.5 rounded-full bg-background px-7 text-base text-foreground transition-colors hover:bg-neutral-800"
            >
              {start.label} <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className={cn(WIDTH, "flex flex-col gap-6 py-10 sm:flex-row sm:items-center sm:justify-between")}>
          <Logo />
          <nav aria-label="Footer">
            <ul className="-mx-3 flex flex-wrap text-sm text-muted-foreground">
              {[...HOME_SECTIONS, ...(signedIn ? [{ href: "/contests", label: "Contests" }] : [{ href: "/login", label: "Log in" }])].map(
                ({ href, label }) => (
                  <li key={href}>
                    <Link href={href} className="inline-flex min-h-10 items-center px-3 hover:text-foreground">
                      {label}
                    </Link>
                  </li>
                ),
              )}
            </ul>
          </nav>
        </div>
      </footer>
    </>
  );
}
