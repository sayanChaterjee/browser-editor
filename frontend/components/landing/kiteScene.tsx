/**
 * Kites over rooftops at sunset: the example page that the home page rebuilds, and its closing
 * banner. Plain functions returning SVG elements, so the link preview (app/opengraph-image.tsx),
 * whose renderer doesn't run components inside an SVG, can use the same drawing.
 */

export const INK = "#26122f";

type Kite = { x: number; y: number; size: number; tilt: number; colours: [string, string]; held: number };

const RED: [string, string] = ["#d7263d", "#ef5a4c"];
const TEAL: [string, string] = ["#12697a", "#2a97a0"];
const PURPLE: [string, string] = ["#5a2a82", "#8349ad"];

export type Scene = {
  width: number;
  height: number;
  sun: { x: number; y: number; r: number };
  /** `held` is where along the bottom the kite's string ends */
  kites: Kite[];
  rooftops?: boolean;
};

export const SCENES = {
  page: {
    width: 600,
    height: 360,
    sun: { x: 470, y: 250, r: 92 },
    kites: [
      { x: 392, y: 128, size: 1.15, tilt: 18, colours: RED, held: 250 },
      { x: 508, y: 66, size: 0.62, tilt: -14, colours: TEAL, held: 470 },
      { x: 318, y: 150, size: 0.42, tilt: 26, colours: PURPLE, held: 215 },
    ],
  },
  banner: {
    width: 1200,
    height: 560,
    sun: { x: 1010, y: 390, r: 130 },
    kites: [
      { x: 820, y: 200, size: 1.7, tilt: 16, colours: RED, held: 560 },
      { x: 1065, y: 120, size: 0.95, tilt: -16, colours: TEAL, held: 930 },
      { x: 650, y: 96, size: 0.62, tilt: 24, colours: PURPLE, held: 470 },
    ],
  },
  // The banner on a phone: the words take the upper half
  tall: {
    width: 350,
    height: 560,
    sun: { x: 255, y: 470, r: 72 },
    kites: [
      { x: 110, y: 370, size: 0.75, tilt: 16, colours: RED, held: 40 },
      { x: 285, y: 300, size: 0.5, tilt: -16, colours: TEAL, held: 200 },
    ],
  },
  sky: {
    width: 330,
    height: 190,
    sun: { x: 250, y: 150, r: 44 },
    kites: [
      { x: 268, y: 62, size: 0.5, tilt: 16, colours: RED, held: 230 },
      { x: 56, y: 52, size: 0.34, tilt: -16, colours: TEAL, held: 90 },
    ],
    rooftops: false,
  },
} satisfies Record<string, Scene>;

// Rooftop outlines as [distance along the width, height above the bottom], each up to the next one
const BACK = [
  [0, 70],
  [0.1, 104],
  [0.2, 60],
  [0.31, 128],
  [0.36, 150],
  [0.41, 128],
  [0.47, 52],
  [0.6, 92],
  [0.74, 66],
  [0.83, 120],
  [0.93, 80],
];
const FRONT = [
  [0, 34],
  [0.15, 56],
  [0.28, 26],
  [0.52, 48],
  [0.66, 20],
  [0.88, 44],
];
const WINDOWS = [
  [0.13, 92],
  [0.16, 92],
  [0.335, 112],
  [0.43, 112],
  [0.65, 78],
  [0.7, 78],
  [0.87, 104],
  [0.9, 104],
];

const outline = (steps: number[][], width: number, height: number) =>
  `M0 ${height}${steps.map(([x, up]) => `H${width * x}V${height - up}`).join("")}H${width}V${height}Z`;

const STRING = { stroke: "#2b1636", fill: "none" };

const string = ({ x, y, held }: Kite, height: number, end: number) => (
  <path
    key={`string-${x}`}
    d={`M${x} ${y} Q${(x + held) / 2 + 30} ${(y + height) / 2 + 50} ${held} ${end}`}
    {...STRING}
    strokeOpacity={0.5}
    strokeWidth={1.4}
  />
);

const kite = ({ x, y, size, tilt, colours: [dark, light] }: Kite) => (
  <g key={`kite-${x}`} transform={`translate(${x} ${y}) rotate(${tilt}) scale(${size})`}>
    <path className="kite-tail" d="M0 62C-14 92 16 112 2 142C-10 166 12 180 4 200" fill="none" stroke={dark} strokeWidth={3} />
    <path d="M0 -60L46 0L0 62L-46 0Z" fill={dark} />
    <path d="M0 -60L46 0L0 62Z" fill={light} />
    <path d="M0 -60V62M-46 0Q0 -26 46 0" {...STRING} strokeOpacity={0.55} strokeWidth={2} />
    <path d="M0 62L-13 84H13Z" fill={dark} />
  </g>
);

/** A kite that sways with its string, around the hand that holds it (globals.css, .kite-sway). */
const flying = (k: Kite, i: number, height: number) => (
  <g
    key={`flying-${k.x}`}
    className="kite-sway"
    style={{ transformOrigin: `${k.held}px ${height}px`, animationDuration: `${6 + i * 1.7}s`, animationDelay: `${i * -2.3}s` }}
  >
    {string(k, height, height - 30)}
    <g className="kite-tilt" style={{ transformOrigin: `${k.x}px ${k.y}px`, animationDuration: `${4.2 + i * 0.9}s` }}>
      {kite(k)}
    </g>
  </g>
);

/** `fly` lets the kites move, inside a WhileVisible. */
export function kiteScene({ width, height, sun, kites, rooftops = true }: Scene, className?: string, fly = false) {
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      className={className}
    >
      <rect width={width} height={height} fill="#f7a957" />
      <rect y={height * 0.42} width={width} height={height} fill="#f48f55" />
      <rect y={height * 0.68} width={width} height={height} fill="#e66f58" />
      <circle cx={sun.x} cy={sun.y} r={sun.r} fill="#ffe0a0" />
      {/* Down behind the rooftops, or out of the picture */}
      {!fly && kites.map((k) => string(k, height, rooftops ? height - 30 : height + 60))}
      {fly ? kites.map((k, i) => flying(k, i, height)) : kites.map(kite)}
      {rooftops && <path d={outline(BACK, width, height)} fill="#3a1c45" />}
      {rooftops && <path d={outline(FRONT, width, height)} fill={INK} />}
      {rooftops && WINDOWS.map(([x, up]) => <rect key={x} x={width * x} y={height - up} width={9} height={12} fill="#ffc861" />)}
    </svg>
  );
}
