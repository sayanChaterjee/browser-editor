import { ImageResponse } from "next/og";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

// The picture shown when a link to the site is shared
export const alt = `${SITE_NAME}: ${SITE_TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 80,
        color: "#ededed",
        backgroundColor: "#000",
        backgroundImage:
          "radial-gradient(circle at 15% 0%, #1b2f8f 0%, transparent 55%), radial-gradient(circle at 95% 10%, #0b5c6e 0%, transparent 50%)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 40 }}>
        <svg width="64" height="64" viewBox="0 0 24 24">
          <rect width="24" height="24" rx="6" fill="#ededed" />
          <path
            d="M9.5 8 6 12l3.5 4M14.5 8 18 12l-3.5 4"
            fill="none"
            stroke="#000"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {SITE_NAME}
      </div>
      <div style={{ display: "flex", fontSize: 84, lineHeight: 1.1, letterSpacing: -3, maxWidth: 960 }}>{SITE_TAGLINE}.</div>
      <div style={{ display: "flex", fontSize: 32, color: "#a1a1a1" }}>Live preview · Automatic saving · Timed contests</div>
    </div>,
    size,
  );
}
