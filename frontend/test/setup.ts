import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// Newer Node versions have storage globals of their own, unusable here, which hide jsdom's
const page = (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window;
for (const name of ["localStorage", "sessionStorage"] as const) {
  Object.defineProperty(globalThis, name, { configurable: true, value: page[name] });
}

beforeEach(() => {
  // Failures are part of what is tested; their logs are noise here
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
});
