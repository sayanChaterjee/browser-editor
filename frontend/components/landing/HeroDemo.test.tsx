import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HeroDemo from "./HeroDemo";

const css = () => document.querySelector("pre")!.textContent!;
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

let reducedMotion = false;
beforeEach(() => {
  vi.useFakeTimers();
  reducedMotion = false;
  vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

describe("the home page's example contest", () => {
  it("types the CSS again after a pause, and stops when asked", async () => {
    render(<HeroDemo />);
    expect(css()).toContain("border-radius: 99px;");

    await pass(3600); // holds the finished page, then starts over
    expect(css()).not.toContain("border-radius");
    for (let i = 0; i < 20; i++) await pass(48);
    fireEvent.click(screen.getByRole("button", { name: "Pause the demo" }));
    const paused = css();
    expect(paused).toContain(".hero {");

    for (let i = 0; i < 20; i++) await pass(48);
    expect(css()).toBe(paused);
    expect(screen.getByRole("button", { name: "Play the demo" })).toBeTruthy();
  });

  it("stands still for people who prefer reduced motion", async () => {
    reducedMotion = true;
    render(<HeroDemo />);
    const still = css();
    await pass(10_000);
    expect(css()).toBe(still);
    expect(still).toContain("border-radius: 99px;");
  });
});
