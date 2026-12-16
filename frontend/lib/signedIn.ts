import { cookies } from "next/headers";

// Same cookies the middleware checks
const SESSION_COOKIES = ["better-auth.session_token", "__Secure-better-auth.session_token"];

/** Whether there is a session cookie: good enough to choose which links to show, not to allow anything. */
export async function hasSessionCookie(): Promise<boolean> {
  const jar = await cookies();
  return SESSION_COOKIES.some((name) => jar.get(name)?.value);
}
