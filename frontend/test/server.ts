import { act } from "@testing-library/react";
import { vi } from "vitest";

export interface Call {
  method: string;
  path: string;
  body: Record<string, unknown> | undefined;
  at: number;
}
type Answer = { status?: number; body?: unknown };
type Handler = unknown | ((call: Call) => Answer);

/**
 * Stands in for the backend: `routes` maps "METHOD /path" to a body, or to a function that answers
 * { status, body }. A route that isn't listed is a network error. Returns every call made.
 */
export function fakeServer(routes: Record<string, Handler>) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      method: init?.method ?? "GET",
      path: String(input),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      at: Date.now(),
    };
    calls.push(call);
    const key = `${call.method} ${call.path}`;
    if (!(key in routes)) throw new TypeError("Failed to fetch");
    const handler = routes[key];
    const { status = 200, body = {} }: Answer =
      typeof handler === "function" ? handler(call) : { body: handler };
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  });
  return {
    calls,
    to: (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path),
  };
}

/** Lets this much (fake) time pass, with everything that happens in it. */
export const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
