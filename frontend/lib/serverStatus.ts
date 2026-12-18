/**
 * Whether the backend is awake. On Render's free tier each service sleeps after 15 quiet
 * minutes and takes about a minute to start again, so the app asks the gateway (/api/status,
 * which also wakes them) and holds its pages behind components/ServerGate until all are ready.
 * One shared state for the whole tab: the gate, the home page's pill and the admin's button.
 */

export type ServiceName = "gateway" | "identity" | "code" | "contest";
export type ServiceState = "ready" | "starting" | "unknown";
export type Phase = "checking" | "ready" | "starting" | "slow";

export interface ServerStatus {
  phase: Phase;
  services: Record<ServiceName, ServiceState>;
  // When this round of waiting began (for the elapsed time and the "slow" message)
  since: number | null;
  checkedAt: number | null;
  // When the current check began: a quick answer shows nothing
  askedAt: number | null;
}

export const SERVICE_LABELS: Record<ServiceName, string> = {
  gateway: "Gateway",
  identity: "Sign-in",
  code: "Projects",
  contest: "Contests",
};

const POLL_MS = 2_500;
const REQUEST_TIMEOUT_MS = 8_000;
// Waking normally takes about a minute; after this the screen says it is unusually slow
const SLOW_AFTER_MS = 120_000;
// A tab that saw everything ready this recently doesn't ask again on a new page load
const FRESH_MS = 60_000;
// After this long in the background the services may have gone to sleep again
const STALE_MS = 10 * 60_000;
const READY_AT_KEY = "framerush:serversReadyAt";
export const SERVERS_READY_EVENT = "framerush:servers-ready";

const unknown = { gateway: "unknown", identity: "unknown", code: "unknown", contest: "unknown" } as const;
let status: ServerStatus = { phase: "checking", services: { ...unknown }, since: null, checkedAt: null, askedAt: null };
const listeners = new Set<() => void>();

const set = (next: Partial<ServerStatus>) => {
  status = { ...status, ...next };
  listeners.forEach((listener) => listener());
};
export const getServerStatus = () => status;
export const subscribeServerStatus = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const readyAt = (): number => {
  try {
    return Number(sessionStorage.getItem(READY_AT_KEY) || 0);
  } catch {
    return 0;
  }
};
const rememberReady = (at: number) => {
  try {
    sessionStorage.setItem(READY_AT_KEY, String(at));
  } catch {
    // only means asking again next time
  }
};

async function ask(): Promise<{ ready: boolean; services: Record<ServiceName, ServiceState> }> {
  try {
    const res = await fetch("/api/status", { cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (res.ok) return await res.json();
  } catch {
    // no answer: the gateway itself is asleep, or the connection dropped
  }
  return { ready: false, services: { gateway: "starting", identity: "unknown", code: "unknown", contest: "unknown" } };
}

let polling = false;

/** Checks the servers, and keeps checking (waking them) until all are ready. */
export async function checkServers({ force = false } = {}) {
  if (polling) return;
  if (!force && Date.now() - readyAt() < FRESH_MS) {
    set({ phase: "ready", services: { gateway: "ready", identity: "ready", code: "ready", contest: "ready" } });
    return;
  }
  polling = true;
  set({ askedAt: Date.now() });
  try {
    for (;;) {
      const answer = await ask();
      const now = Date.now();
      if (answer.ready) {
        rememberReady(now);
        const wasWaiting = status.phase !== "ready" && status.since !== null;
        set({ phase: "ready", services: answer.services, since: null, checkedAt: now });
        // Pages that gave up while waiting can try again at once
        if (wasWaiting) window.dispatchEvent(new Event(SERVERS_READY_EVENT));
        return;
      }
      const since = status.since ?? now;
      set({ phase: now - since > SLOW_AFTER_MS ? "slow" : "starting", services: answer.services, since, checkedAt: now });
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  } finally {
    polling = false;
  }
}

/** Back in a tab that sat in the background long enough for the services to fall asleep. */
export const serversMayBeAsleep = () => Date.now() - readyAt() > STALE_MS;
