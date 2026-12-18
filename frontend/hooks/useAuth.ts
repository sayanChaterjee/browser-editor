import { useEffect, useRef } from "react";
import { useSession as useBetterSession } from "../lib/auth-client";
import { SERVERS_READY_EVENT } from "../lib/serverStatus";

// After a failed session check: try again after these waits (the last one repeats)
const RETRY_MS = [2_000, 4_000, 8_000, 15_000, 30_000];

/**
 * The signed-in user, from identity-service. A check that fails (the service waking up or
 * restarting, a network error) says nothing about the session, so it is reported as `unknown`
 * and retried, not as signed out: the rest of the app keeps working through the gateway's
 * session cache meanwhile, and a page that took it as "signed out" would look wrong or send the
 * user to the login page.
 */
export function useAuth() {
    const session = useBetterSession();
    const unknown = !!session.error && !session.data;

    const attempt = useRef(0);
    const { error, refetch } = session;
    useEffect(() => {
        if (!error) {
            attempt.current = 0;
            return;
        }
        const wait = RETRY_MS[Math.min(attempt.current, RETRY_MS.length - 1)];
        const timer = setTimeout(() => {
            attempt.current++;
            refetch();
        }, wait);
        // Or at once, when the servers are back (lib/serverStatus)
        const now = () => refetch();
        window.addEventListener(SERVERS_READY_EVENT, now);
        return () => {
            clearTimeout(timer);
            window.removeEventListener(SERVERS_READY_EVENT, now);
        };
    }, [error, refetch]);

    return {
        user: session.data?.user || null,
        isLoading: session.isPending,
        isAuthenticated: !!session.data?.user,
        // Neither signed in nor out as far as we know: the last check failed
        unknown,
        session: session.data,
    };
}
