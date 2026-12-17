"use client";

import ErrorScreen from "@/components/ErrorScreen";

// A crashed page outside the main layout (sign-in pages, admin)
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen error={error} reset={reset} />;
}
