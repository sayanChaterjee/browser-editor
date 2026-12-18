import axios from 'axios';
import { config } from '../config';
import { wakeServices } from './wake';

/**
 * Which services are ready to use, for the frontend's "Starting servers" screen. Asking also wakes
 * the sleeping ones (wakeServices). Each service is asked for /ready, which answers 200 only once
 * it is up and connected to its database; a service that is still starting (on Render's free tier
 * a request can hang for a minute while it wakes) counts as not ready after CHECK_TIMEOUT_MS.
 *
 * /api/status is public and polled every few seconds by every tab that is waiting, so the answer
 * is shared: at most one round of checks per CACHE_MS, however many ask.
 */

const CHECK_TIMEOUT_MS = 2_500;
const CACHE_MS = 2_000;

export type ServiceState = 'ready' | 'starting';
export interface Status {
  ready: boolean;
  services: Record<'gateway' | 'identity' | 'code' | 'contest', ServiceState>;
}

const SERVICES = {
  identity: () => config.IDENTITY_SERVICE_URL,
  code: () => config.CODE_SERVICE_URL,
  contest: () => config.CONTEST_SERVICE_URL,
};

let cached: { at: number; status: Promise<Status> } | null = null;

async function check(url: string): Promise<ServiceState> {
  try {
    const res = await axios.get(`${url}/ready`, { timeout: CHECK_TIMEOUT_MS, validateStatus: () => true });
    return res.status === 200 ? 'ready' : 'starting';
  } catch {
    return 'starting';
  }
}

async function checkAll(): Promise<Status> {
  const [identity, code, contest] = await Promise.all(Object.values(SERVICES).map((url) => check(url())));
  // The gateway answered this request, so it is up
  const services = { gateway: 'ready', identity, code, contest } as const;
  return { ready: Object.values(services).every((state) => state === 'ready'), services };
}

export function serviceStatus(now = Date.now()): Promise<Status> {
  wakeServices(now);
  if (!cached || now - cached.at >= CACHE_MS) cached = { at: now, status: checkAll() };
  return cached.status;
}

/** For tests */
export const forgetStatus = () => {
  cached = null;
};
