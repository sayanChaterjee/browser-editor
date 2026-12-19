import { ImageResponse } from "next/og";
import { INK, kiteScene, SCENES } from "@/components/landing/kiteScene";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

// The picture shown when a link to the site is shared
export const alt = `${SITE_NAME}: ${SITE_TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const SCENE = {
  ...SCENES.banner,
  height: size.height,
  sun: { ...SCENES.banner.sun, y: 460 },
  kites: SCENES.banner.kites.map((kite) => ({ ...kite, x: kite.x + 60, y: kite.y + 70 })),
};

export default function Image() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", color: INK }}>
      <div style={{ position: "absolute", top: 0, left: 0, display: "flex" }}>{kiteScene(SCENE)}</div>
      <div style={{ display: "flex", flexDirection: "column", padding: 72, gap: 36 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 40 }}>
          <svg width="60" height="60" viewBox="0 0 24 24">
            <rect width="24" height="24" rx="6" fill={INK} />
            <path
              d="M9.5 8 6 12l3.5 4M14.5 8 18 12l-3.5 4"
              fill="none"
              stroke="#f7a957"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {SITE_NAME}
        </div>
        <div style={{ display: "flex", fontSize: 76, lineHeight: 1.08, letterSpacing: -3, maxWidth: 620 }}>{SITE_TAGLINE}</div>
      </div>
    </div>,
    size,
  );
}
