import { cn } from "@/lib/utils";
import { INK, kiteScene, SCENES } from "./kiteScene";

// The example page's colours (KitePage.tsx), used for the pictures only
const TEAL = "#bfe0dc";
const PINK = "#f6c7bd";
const CREAM = "#ffe6b8";

const Panel = ({ colour, children }: { colour: string; children: React.ReactNode }) => (
  <div
    className="flex flex-1 flex-col justify-evenly rounded-[10px] px-4 py-3 text-[15px] sm:px-6"
    style={{ background: colour, color: INK }}
  >
    {children}
  </div>
);

const Rows = ({ colour, rows }: { colour: string; rows: [string, string][] }) => (
  <Panel colour={colour}>
    {rows.map(([name, state], i) => (
      <p key={name} className={cn("flex justify-between gap-4 py-3", i > 0 && "border-t border-[#26122f]/15")}>
        <span>{name}</span>
        <span className="text-right">{state}</span>
      </p>
    ))}
  </Panel>
);

const PreviewPicture = () => (
  <div className="grid flex-1 overflow-hidden rounded-[10px] bg-background sm:grid-cols-2">
    <pre className="p-4 font-mono text-[13px] leading-6 text-muted-foreground sm:p-5">
      <span className="text-foreground">.join</span>
      {" {\n  color: "}
      <span className="text-[#e9b98f]">white</span>
      {";\n  border-radius: "}
      <span className="text-[#e9b98f]">99px</span>
      {";\n}"}
    </pre>
    <div className="relative flex min-h-44 items-center justify-center overflow-hidden">
      {kiteScene(SCENES.sky, "absolute inset-0 size-full")}
      <span className="relative rounded-full px-6 py-3 text-white" style={{ background: INK }}>
        Join a rooftop
      </span>
    </div>
    <p className="border-t border-border p-4 font-mono text-[13px] leading-6 text-[#f08c86] sm:col-span-2 sm:p-5">
      TypeError: button is null
    </p>
  </div>
);

const SavePicture = () => (
  <Rows
    colour={TEAL}
    rows={[
      ["In your browser", "Saved"],
      ["On the server", "Offline, retrying"],
      ["Back online", "Saved just now"],
    ]}
  />
);

const FairPicture = () => (
  <Rows
    colour={PINK}
    rows={[
      ["Room opens", "Join early"],
      ["Target revealed", "Same moment for all"],
      ["Time is up", "One entry each"],
    ]}
  />
);

const RubricPicture = () => (
  <Panel colour={CREAM}>
    {(
      [
        ["Matches the layout", 9.5, 10],
        ["Colours and type", 4.5, 5],
        ["Works on small screens", 4, 5],
      ] as const
    ).map(([title, points, max]) => (
      <div key={title} className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-2 py-2.5 sm:grid-cols-[190px_1fr_60px]">
        <span>{title}</span>
        <span className="h-1 overflow-hidden rounded-full bg-[#26122f]/15 max-sm:order-last max-sm:col-span-2">
          <span className="block h-full bg-[#c21f35]" style={{ width: `${(points / max) * 100}%` }} />
        </span>
        <span className="text-right tabular-nums">
          {points} / {max}
        </span>
      </div>
    ))}
  </Panel>
);

const FEATURES = [
  {
    title: "See it as you write it",
    body: "The preview follows your typing, and your page's console and errors sit right under the code.",
    Picture: PreviewPicture,
    span: "lg:col-span-7",
  },
  {
    title: "Work that survives bad Wi-Fi",
    body: "Code is kept in your browser and synced to the server. If a save fails you're told, and it keeps trying.",
    Picture: SavePicture,
    span: "lg:col-span-5",
  },
  {
    title: "The same start for everyone",
    body: "Nobody sees the target early, the server keeps the time, and each person gets exactly one entry.",
    Picture: FairPicture,
    span: "lg:col-span-5",
  },
  {
    title: "Scored by people",
    body: "Judges put your page next to the target, score it by the contest's rubric and leave you a comment.",
    Picture: RubricPicture,
    span: "lg:col-span-7",
  },
];

export default function FeatureGrid() {
  return (
    <ul className="grid gap-4 sm:gap-6 lg:grid-cols-12">
      {FEATURES.map(({ title, body, Picture, span }) => (
        <li key={title} className={cn("flex min-w-0 flex-col rounded-2xl border border-border bg-card p-5 sm:p-8", span)}>
          <h3 className="text-[22px] leading-7">{title}</h3>
          <p className="mt-2 max-w-md text-muted-foreground">{body}</p>
          {/* Each picture only repeats what the text above it says */}
          <div aria-hidden className="mt-8 flex flex-1 flex-col">
            <Picture />
          </div>
        </li>
      ))}
    </ul>
  );
}
