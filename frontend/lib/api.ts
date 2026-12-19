/** How the app talks to the backend (through app/api/[...proxy]). One module per area uses it:
 *  projectsApi, contestApi, gradingApi, adminApi, userApi. */

/** The server answered, and it was a no. Its message is for the user (packages/common errors.ts). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** Worth another go: no answer, too many requests, or a service waking up. The rest is final. */
export const isTemporary = (err: unknown) => !(err instanceof ApiError) || err.status === 429 || err.status >= 500;

type Options = Omit<RequestInit, "body"> & {
  /** Sent as JSON */
  json?: unknown;
  /** The error's message when the server gives none (its status is added) */
  fallback?: string;
};

const UNREACHABLE = "Couldn't reach the server. Check your connection and try again.";

/** Why a request failed, in words for the user. */
export const reasonOf = (err: unknown) => (err instanceof Error && err.message) || "Something went wrong. Please try again.";

/** The reason a save will keep failing until the user does something; none when retrying is enough. */
export const lastingReason = (err: unknown) =>
  // 409: another save of the project was in progress; the next one gets through
  isTemporary(err) || (err instanceof ApiError && err.status === 409) ? undefined : reasonOf(err);

/** For putting a sentence after a reason, which may come without its full stop. */
export const sentence = (reason: string) => (/[.!?)]$/.test(reason) ? reason : `${reason}.`);

// A failure on our side comes with the ID that finds it in the logs: short enough to read out
function messageFrom(
  status: number,
  body: { message?: string; errors?: { message?: string }[]; requestId?: string } | null,
  fallback: string,
) {
  const message = body?.message || body?.errors?.[0]?.message || `${fallback} (${status})`;
  return body?.requestId ? `${message} (Reference: ${body.requestId.slice(0, 8)})` : message;
}

/** The response, once the server accepted the request; otherwise throws its message. */
export async function send(path: string, { json, fallback = "Request failed", ...init }: Options = {}): Promise<Response> {
  const res = await fetch(`/api/v1${path}`, {
    credentials: "include",
    ...(json !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(json) }),
    ...init,
  }).catch(() => {
    throw new Error(UNREACHABLE);
  });
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  throw new ApiError(res.status, messageFrom(res.status, body, fallback), body?.code);
}

/** The same, with the answer's JSON. */
export async function request<T>(path: string, options?: Options): Promise<T> {
  const res = await send(path, options);
  return res.json().catch(() => {
    throw new Error(UNREACHABLE); // the answer broke off
  });
}
