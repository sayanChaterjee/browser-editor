"use client";

import ErrorScreen from "@/components/ErrorScreen";

// A page with the navigation bar that crashed: the bar stays, so there is a way on
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen error={error} reset={reset} />;
}
