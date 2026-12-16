import path from "path";
import type { NextConfig } from "next";

// A contest entry in a contest that allows files from other sites: libraries, styles, images and
// fonts load, but the code can't fetch anything else or open other pages
const externalFilesPolicy = [
  "frame-ancestors 'self'",
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "worker-src 'none'",
  "form-action 'none'",
].join("; ");

// Any other contest entry: only what is in the entry itself. A script from another site could
// bring help with it, and its author could change it after submitting
const contestPreviewPolicy = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "media-src data: blob:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");

// Sent with every response; pages also get a nonce-based Content-Security-Policy (middleware.ts)
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  // The repo root is the backend's npm workspace; this app is a separate project rooted here.
  turbopack: {
    root: path.join(__dirname),
  },
  outputFileTracingRoot: path.join(__dirname),

  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // The preview runs the user's code, so it gets no script restrictions; only this app
        // may frame it. It is always loaded sandboxed (opaque origin), see components/PreviewFrame.
        source: "/preview-frame.html",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
      },
      {
        // Each listed after the looser or more general one: for the same header, the last match wins
        source: "/preview-frame.html",
        has: [{ type: "query", key: "contest" }],
        headers: [{ key: "Content-Security-Policy", value: contestPreviewPolicy }],
      },
      {
        source: "/preview-frame.html",
        has: [{ type: "query", key: "contest", value: "external" }],
        headers: [{ key: "Content-Security-Policy", value: externalFilesPolicy }],
      },
    ];
  },
};

export default nextConfig;
