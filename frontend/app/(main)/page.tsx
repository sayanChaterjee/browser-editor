import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import WakeBackend from "@/components/WakeBackend";
import NextContest from "@/components/contest/NextContest";
import ContestSteps from "@/components/landing/ContestSteps";
import FeatureGrid from "@/components/landing/FeatureGrid";
import HeroDemo from "@/components/landing/HeroDemo";
import { INK, kiteScene, SCENES } from "@/components/landing/kiteScene";
import SmoothScroll from "@/components/landing/SmoothScroll";
import WhileVisible from "@/components/landing/WhileVisible";
import { hasSessionCookie } from "@/lib/signedIn";
import { HOME_SECTIONS, SITE_TAGLINE } from "@/lib/site";
import { cn } from "@/lib/utils";

// README.md "Results" (loadtest/results/v5.md): k6 with 100 users against the local stack, not the live site
const NUMBERS = [
  { value: "34 ms", label: "through the gateway, for 95 in 100 requests" },
  { value: "0%", label: "failed requests while opening the editor" },
];

const TOPICS = [
  { title: "Start with the pieces", list: "Flexbox, CSS Grid, semantic HTML, forms, media queries, transitions, events, the DOM" },
  { title: "Then build whole pages", list: "Pricing table, login form, photo gallery, product page, dashboard, quiz, landing page" },
];

const WIDTH = "mx-auto w-full max-w-[1280px] px-5 sm:px-10";
const SPLIT = "grid gap-6 lg:grid-cols-[1.45fr_1fr] lg:items-end lg:gap-16";
const BIG_BUTTON = "h-12 rounded-[10px] px-5 text-base";

function SectionIntro({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={cn(SPLIT, "mb-8 sm:mb-12")}>
      <h2 className="max-w-[600px] text-balance text-[34px] leading-[1.1] tracking-[-0.02em] sm:text-[44px]">{title}</h2>
      <p className="text-pretty text-[17px] leading-7 text-muted-foreground">{children}</p>
    </div>
  );
}

export default async function Home() {
  const signedIn = await hasSessionCookie();
  const start = signedIn ? { href: "/practice", label: "Open practice" } : { href: "/register", label: "Get started" };
  // Practice needs an account: new visitors sign up first and arrive there
  const second = signedIn ? { href: "/contests", label: "See contests" } : { href: "/register", label: "Try practice" };

  return (
    // data-home: the page's own surfaces (globals.css)
    <div data-home>
      <SmoothScroll />
      <main className={WIDTH}>
        <WakeBackend />

        <section>
          <div className={cn(SPLIT, "pb-10 pt-10 sm:pb-14 sm:pt-[72px]")}>
            <h1 className="max-w-[620px] text-balance text-[44px] leading-[1.05] tracking-[-0.025em] sm:text-[72px]">{SITE_TAGLINE}</h1>
            <div>
              <p className="text-pretty text-lg leading-7 text-muted-foreground">
                Practise HTML, CSS and JavaScript with a live preview and nothing to install. Then race others to match the same target,
                scored by people.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href={start.href} className={cn(buttonVariants({ variant: "primary" }), BIG_BUTTON)}>
                  {start.label}
                </Link>
                <Link href={second.href} className={cn(buttonVariants({ variant: "secondary" }), BIG_BUTTON, "bg-secondary")}>
                  {second.label}
                </Link>
              </div>
              {signedIn && (
                <div className="flex">
                  <NextContest />
                </div>
              )}
            </div>
          </div>
          <HeroDemo />
        </section>

        <section aria-label="What you can practise" className="grid gap-8 pt-16 sm:pt-24 md:grid-cols-2 md:gap-16">
          {TOPICS.map(({ title, list }) => (
            <div key={title}>
              <h2 className="text-base text-subtle-foreground">{title}</h2>
              <p className="mt-3 text-pretty text-[19px] leading-8 sm:text-[22px] sm:leading-9">{list}</p>
            </div>
          ))}
        </section>

        <section id="how" className="scroll-mt-20 pt-24 sm:pt-32">
          <SectionIntro title="From the countdown to the leaderboard">
            Everyone gets the same target and the same clock. Join the room, build the page, and see how your work was scored.
          </SectionIntro>
          <ContestSteps />
        </section>

        <section id="results" aria-label="Load test results" className={cn(SPLIT, "scroll-mt-20 pt-24 sm:pt-32")}>
          <p>
            <span className="block text-[88px] leading-none tracking-[-0.04em] tabular-nums sm:text-[128px]">
              ~195 <span className="text-[44px] tracking-normal text-muted-foreground">ms</span>
            </span>
            <span className="mt-5 block max-w-[460px] text-xl leading-7">
              to autosave in a contest, for 95 in 100 saves, with 100 simulated people working at once
            </span>
          </p>
          <div>
            <dl>
              {NUMBERS.map(({ value, label }) => (
                <div key={value} className="grid grid-cols-[112px_1fr] items-baseline border-t border-border py-4">
                  <dt className="order-last text-muted-foreground">{label}</dt>
                  <dd className="text-[28px] leading-8 tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-sm text-subtle-foreground">Measured in our own load tests, on a test system</p>
          </div>
        </section>

        <section id="features" className="scroll-mt-20 pt-24 sm:pt-32">
          <SectionIntro title="Made for practice, ready for contests">
            It&apos;s the same editor for both, so nothing is new on the day. These are the details you notice when they&apos;re missing.
          </SectionIntro>
          <FeatureGrid />
        </section>

        <section className="pt-24 sm:pt-32">
          <WhileVisible className="relative h-[560px] overflow-hidden rounded-[20px]" style={{ color: INK }}>
            {kiteScene(SCENES.tall, "absolute inset-0 size-full sm:hidden", true)}
            {kiteScene(SCENES.banner, "absolute inset-0 hidden size-full sm:block", true)}
            <div className="relative max-w-[584px] px-6 pt-8 sm:pl-16 sm:pt-16">
              <h2 className="text-balance text-[34px] leading-[1.1] tracking-[-0.02em] sm:text-[56px]">
                {signedIn ? "Pick up where you left off" : "Your first page is a minute away"}
              </h2>
              <p className="mt-4 text-pretty text-lg leading-7">
                {signedIn ? "Your projects are waiting in practice" : "Sign up with Google and a starter project is ready for you"}
              </p>
              <Link
                href={start.href}
                className="mt-7 inline-flex h-12 items-center rounded-[10px] bg-[#26122f] px-5 text-base text-white transition-colors hover:bg-[#3a1c45]"
              >
                {start.label}
              </Link>
            </div>
          </WhileVisible>
        </section>
      </main>

      <footer className={cn(WIDTH, "flex flex-col gap-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:py-12")}>
        <Logo />
        <nav aria-label="Footer">
          <ul className="-mx-3 flex flex-wrap text-[15px] text-muted-foreground">
            {[...HOME_SECTIONS, ...(signedIn ? [{ href: "/contests", label: "Contests" }] : [{ href: "/login", label: "Log in" }])].map(
              ({ href, label }) => (
                <li key={href}>
                  <Link href={href} className="inline-flex min-h-10 items-center px-3 transition-colors hover:text-foreground">
                    {label}
                  </Link>
                </li>
              ),
            )}
          </ul>
        </nav>
      </footer>
    </div>
  );
}
