import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import WakeBackend from "@/components/WakeBackend";
import NextContest from "@/components/contest/NextContest";
import ContestSteps from "@/components/landing/ContestSteps";
import FeatureGrid from "@/components/landing/FeatureGrid";
import HeroDemo from "@/components/landing/HeroDemo";
import { hasSessionCookie } from "@/lib/signedIn";
import { HOME_SECTIONS, REPO_URL, SITE_TAGLINE } from "@/lib/site";
import { cn } from "@/lib/utils";

// README.md "Results" (loadtest/results/v5.md): k6 against the local stack, not the live site
const NUMBERS = [
  { value: "~195 ms", label: "to autosave during a contest, for 95% of saves" },
  { value: "34 ms", label: "through the gateway, for 95% of requests" },
  { value: "0%", label: "failed requests in the editor test" },
];

// Small pictures around the hero's demo, where there is room for them
const FLOATING = [
  { className: "-left-48 top-10 -rotate-3", label: "Next contest", value: "Starts in 04:59" },
  { className: "-left-44 bottom-12 rotate-2", label: "Layout", value: "9 / 10" },
  { className: "-right-48 top-14 rotate-3", label: "Entry", value: "Submitted" },
  { className: "-right-44 bottom-10 -rotate-2", label: "Leaderboard", value: "Rank #1" },
];

function SectionIntro({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-10 grid gap-4 border-t border-border pt-10 md:grid-cols-2 md:items-end md:gap-12">
      <h2 className="text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{title}</h2>
      <p className="text-pretty leading-7 text-muted-foreground">{children}</p>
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

        <section className="relative px-4 pb-20 pt-16 sm:px-6 sm:pt-24">
          <div aria-hidden className="bg-glow pointer-events-none absolute inset-x-0 top-0 h-[820px]" />
          <div aria-hidden className="bg-grid pointer-events-none absolute inset-x-0 top-0 h-[720px] [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_70%)]" />
          <div className="relative mx-auto flex max-w-4xl flex-col items-center text-center">
            <h1 className="text-balance text-5xl font-semibold tracking-tighter text-foreground sm:text-6xl md:text-7xl">{SITE_TAGLINE}.</h1>
            <p className="mt-6 max-w-xl text-pretty text-lg leading-8 text-muted-foreground">
              Practise HTML, CSS and JavaScript with a live preview and automatic saving, or race the clock in scheduled contests.
              Nothing to install.
            </p>
            {signedIn && <NextContest />}
          </div>

          <div className="relative mx-auto mt-12 max-w-3xl">
            <div aria-hidden className="hidden min-[1200px]:block">
              {FLOATING.map(({ className, label, value }) => (
                <div key={label} className={cn("absolute w-44 rounded-xl border border-border-strong bg-popover/90 px-4 py-3 shadow-xl shadow-black", className)}>
                  <p className="text-[12px] text-muted-foreground">{label}</p>
                  <p className="mt-0.5 text-[15px] font-medium tabular-nums text-foreground">{value}</p>
                </div>
              ))}
            </div>
            <div className="relative">
              <HeroDemo href={start.href} action={start.label} />
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-5xl scroll-mt-14 px-4 pb-24 sm:px-6">
          <SectionIntro title="From the countdown to the leaderboard.">
            A contest gives everyone the same target and the same clock. Join the room, build the page, and see how your work was scored.
          </SectionIntro>
          <ContestSteps />
        </section>

        <section id="results" className="relative scroll-mt-14 border-y border-border bg-card/40">
          <div className="mx-auto max-w-5xl px-4 py-20 sm:px-6">
            <h2 className="text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Fast when everyone saves at once.</h2>
            <dl className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
              {NUMBERS.map(({ value, label }) => (
                <div key={value} className="flex flex-col-reverse justify-end bg-card p-6">
                  <dt className="mt-2 text-sm leading-6 text-muted-foreground">{label}</dt>
                  <dd className="text-4xl font-semibold tabular-nums tracking-tight text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[13px] text-muted-foreground">
              Load tests on a local copy of the system, not the live site.{" "}
              <a href={`${REPO_URL}/tree/main/loadtest/results`} className="text-link underline underline-offset-4">See the test results</a>
            </p>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-5xl scroll-mt-14 px-4 py-24 sm:px-6">
          <SectionIntro title="Made for practice, ready for contests.">
            The same editor for both, so nothing is new on the day. Your projects stay yours, and your contest entries are judged by people.
          </SectionIntro>
          <FeatureGrid />
        </section>

        <section className="mx-auto max-w-5xl px-4 pb-24 sm:px-6">
          <div className="relative overflow-hidden rounded-2xl border border-border-strong bg-card px-6 py-16 text-center sm:py-20">
            <div aria-hidden className="bg-glow pointer-events-none absolute inset-0" />
            <div className="relative">
              <h2 className="text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-5xl">
                {signedIn ? "Pick up where you left off." : "Your first page is a minute away."}
              </h2>
              <p className="mx-auto mt-4 max-w-md text-muted-foreground">
                {signedIn ? "Your projects are waiting in practice." : "Sign up with Google and a starter project is ready for you."}
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Link href={start.href} className={buttonVariants({ variant: "primary", size: "lg" })}>
                  {start.label} <ArrowRight aria-hidden />
                </Link>
                {signedIn && (
                  <Link href="/contests" className={buttonVariants({ variant: "secondary", size: "lg" })}>
                    <Trophy aria-hidden /> Contests
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Logo />
          <nav aria-label="Footer">
            <ul className="-mx-2 flex flex-wrap gap-x-2 text-sm text-muted-foreground">
              {[...HOME_SECTIONS, ...(signedIn ? [] : [{ href: "/login", label: "Log in" }]), { href: REPO_URL, label: "GitHub" }].map(({ href, label }) => (
                <li key={href}>
                  <Link href={href} className="inline-flex min-h-10 items-center px-2 hover:text-foreground">{label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </footer>
    </>
  );
}
