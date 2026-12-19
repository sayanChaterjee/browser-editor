/** How the app talks to the backend (through app/api/[...proxy]). One module per area uses it:
 *  projectsApi, contestApi, gradingApi, adminApi, userApi. */

/** The server answered, and it was a no. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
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

/** The response, once the server accepted the request; otherwise throws its message. */
export async function send(path: string, { json, fallback = "Request failed", ...init }: Options = {}): Promise<Response> {
  const res = await fetch(`/api/v1${path}`, {
    credentials: "include",
    ...(json !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(json) }),
    ...init,
  });
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  throw new ApiError(res.status, body?.message || `${fallback} (${res.status})`);
}

/** The same, with the answer's JSON. */
export async function request<T>(path: string, options?: Options): Promise<T> {
  return (await send(path, options)).json();
}
