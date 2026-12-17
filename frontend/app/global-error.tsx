"use client";

import "./globals.css";
import ErrorScreen from "@/components/ErrorScreen";

// The root layout itself failed: this replaces the whole document
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-background font-sans text-foreground antialiased">
        {/* A full reload: reset() would re-render the same failed layout */}
        <ErrorScreen error={error} />
      </body>
    </html>
  );
}
