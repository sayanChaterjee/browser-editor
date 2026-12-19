import { cn } from "@/lib/utils";

/**
 * The product as a tilted, out-of-focus wall behind the hero and the closing banner. Everything is
 * drawn in currentColor, so it works in white on black and in black on white. Pure decoration.
 */

const Tile = ({ className, children }: { className?: string; children: React.ReactNode }) => (
  <div className={cn("rounded-2xl border border-current/15 bg-current/[0.03] p-5", className)}>{children}</div>
);
const Label = ({ children }: { children: React.ReactNode }) => (
  <p className="text-[11px] uppercase tracking-[0.16em] opacity-60">{children}</p>
);
const Pill = ({ solid, children }: { solid?: boolean; children: React.ReactNode }) => (
  <span className={cn("rounded-full border border-current/25 px-3 py-1 text-[13px]", solid && "bg-current/25")}>{children}</span>
);

const CODE = [16, 44, 60, 52, 38, 56, 24];
const CodeTile = () => (
  <Tile>
    <Label>styles.css</Label>
    <div className="mt-4 space-y-2.5">
      {CODE.map((width, i) => (
        <div key={i} className="flex gap-2" style={{ paddingLeft: i % 6 ? 16 : 0 }}>
          <span className="h-2 rounded-full bg-brand" style={{ width: `${width * 0.6}%` }} />
          <span className="h-2 rounded-full bg-brand-2" style={{ width: `${width * 0.4}%` }} />
        </div>
      ))}
    </div>
  </Tile>
);

const PageTile = () => (
  <Tile className="p-3">
    <div className="h-2 w-1/3 rounded-full bg-current/40" />
    <div className="mt-3 flex h-24 items-center justify-center rounded-xl bg-brand/70 text-xl font-bold">Hello, world</div>
    <div className="mt-3 grid grid-cols-3 gap-2">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-12 rounded-lg bg-current/15" />
      ))}
    </div>
  </Tile>
);

const TimerTile = () => (
  <Tile className="text-center">
    <Label>Time left</Label>
    <p className="mt-2 text-5xl font-bold tabular-nums">32:17</p>
    <div className="mt-4 flex justify-center gap-2">
      <Pill>0 / 4 strikes</Pill>
      <Pill solid>Submit</Pill>
    </div>
  </Tile>
);

const BoardTile = () => (
  <Tile>
    <Label>Leaderboard</Label>
    {[
      ["Asha", "18"],
      ["Meera", "15.5"],
      ["Rohan", "15.5"],
      ["Kabir", "13.5"],
    ].map(([name, score], i) => (
      <p key={name} className="mt-3 flex justify-between border-b border-current/10 pb-2 text-[15px]">
        <span>
          {i + 1}&ensp;{name}
        </span>
        <b>{score}</b>
      </p>
    ))}
  </Tile>
);

const RubricTile = () => (
  <Tile>
    <Label>Rubric</Label>
    {[
      ["Layout", 95],
      ["Colours", 90],
      ["Small screens", 70],
    ].map(([title, width]) => (
      <div key={title} className="mt-3 text-[14px]">
        {title}
        <div className="mt-1.5 h-2 rounded-full bg-current/15">
          <div className="h-full rounded-full bg-linear-to-r from-brand to-brand-2" style={{ width: `${width}%` }} />
        </div>
      </div>
    ))}
  </Tile>
);

const TagsTile = () => (
  <Tile>
    <Label>In this page</Label>
    <div className="mt-3 flex flex-wrap gap-2">
      {["<main>", "grid", "flex", "hover", "onclick", "<button>", "gap"].map((tag, i) => (
        <Pill key={tag} solid={i % 3 === 0}>
          {tag}
        </Pill>
      ))}
    </div>
  </Tile>
);

const SavedTile = () => (
  <Tile className="flex items-center gap-3">
    <span className="size-3 rounded-full bg-success" /> <span className="text-lg font-bold">Saved</span>{" "}
    <span className="ml-auto text-[13px] opacity-60">just now</span>
  </Tile>
);

const COLUMNS = [
  [CodeTile, BoardTile, SavedTile, PageTile],
  [PageTile, TagsTile, TimerTile, CodeTile],
  [TimerTile, RubricTile, CodeTile, SavedTile, BoardTile],
  [BoardTile, SavedTile, PageTile, RubricTile],
  [RubricTile, CodeTile, TagsTile, TimerTile],
];

export default function ProductWall({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 select-none overflow-hidden text-left blur-[1.5px]", className)}>
      <div className="absolute left-1/2 top-1/2 w-[1900px] -translate-x-1/2 -translate-y-1/2 [perspective:1400px]">
        <div className="grid grid-cols-5 items-start gap-6 [transform:rotateX(42deg)_rotateZ(-14deg)]">
          {COLUMNS.map((tiles, column) => (
            <div key={column} className="space-y-6" style={{ marginTop: (column % 2) * 70 }}>
              {tiles.map((Tile, i) => (
                <Tile key={i} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
