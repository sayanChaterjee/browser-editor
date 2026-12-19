import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { INK, kiteScene, SCENES } from "./kiteScene";

/** What the CSS typed so far does to the page (HeroDemo.tsx). */
export type Styled = {
  height: boolean;
  background: boolean;
  padding: boolean;
  fontSize: boolean;
  lineHeight: boolean;
  buttonBackground: boolean;
  buttonColour: boolean;
  buttonRadius: boolean;
};

const PLACES = [
  { name: "Old town", free: "40 places", colour: "#ffffff" },
  { name: "Riverside", free: "25 places", colour: "#bfe0dc" },
  { name: "Station road", free: "60 places", colour: "#f6c7bd" },
];

// Drawn 600 wide and scaled to its box: lengths are fractions of the box's width
const u = (px: number) => `${px / 6}cqw`;

/**
 * The page a contest could ask for: the finished target, or an unfinished attempt at it (`styled`).
 * A picture, hidden from screen readers: what contains it describes it.
 */
export default function KitePage({ styled, className }: { styled?: Styled; className?: string }) {
  const target = !styled;
  const s = styled ?? { height: true, background: true, padding: true, fontSize: true, lineHeight: true };
  const button: CSSProperties = styled
    ? {
        background: styled.buttonBackground ? INK : "#e4e4e4",
        color: styled.buttonColour ? "#ffffff" : INK,
        borderRadius: styled.buttonRadius ? u(99) : 0,
      }
    : { background: INK, color: "#ffffff", borderRadius: u(99) };

  return (
    <div aria-hidden className={cn("@container aspect-[600/560] select-none overflow-hidden rounded-lg", className)}>
      <div
        className="h-full"
        style={{
          background: target ? "#fff6e6" : "#ffffff",
          color: INK,
          fontFamily: target ? undefined : 'Georgia, "Times New Roman", serif',
        }}
      >
        <div className="flex items-center" style={{ height: u(60), padding: `0 ${u(32)}`, gap: u(24), fontSize: u(16), lineHeight: 1 }}>
          <b className="mr-auto" style={{ fontSize: u(20) }}>
            Kite Day
          </b>
          <span>Rooftops</span>
          <span>Times</span>
          <span>Join</span>
        </div>
        <div
          className="relative overflow-hidden"
          style={{ height: u(s.height ? 360 : 190), background: s.background ? "#f7a957" : "#ffffff" }}
        >
          {target && kiteScene(SCENES.page, "absolute inset-0 size-full")}
          <div className="absolute" style={s.padding ? { left: u(32), top: u(40) } : { left: 0, top: 0 }}>
            <p
              style={{
                fontSize: u(s.fontSize ? 46 : 30),
                lineHeight: s.lineHeight ? 1.04 : 1.27,
                letterSpacing: target ? "-0.02em" : undefined,
              }}
            >
              Look up on
              <br />
              14 January
            </p>
            <span
              className="inline-block"
              style={{ ...button, marginTop: u(20), padding: `${u(14)} ${u(20)}`, fontSize: u(17), lineHeight: 1 }}
            >
              Join a rooftop
            </span>
          </div>
        </div>
        <div className="grid grid-cols-3" style={{ gap: u(16), padding: `${u(24)} ${u(32)}` }}>
          {(target ? PLACES : PLACES.slice(0, 2)).map(({ name, free, colour }) => (
            <div
              key={name}
              style={{
                height: u(92),
                padding: `${u(22)} ${u(16)}`,
                fontSize: u(15),
                lineHeight: 1.5,
                ...(target ? { background: colour, borderRadius: u(14) } : { border: `${u(1)} solid #cdbfae` }),
              }}
            >
              <b className="block whitespace-nowrap" style={{ fontSize: u(17), lineHeight: 1.3 }}>
                {name}
              </b>
              {free}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
