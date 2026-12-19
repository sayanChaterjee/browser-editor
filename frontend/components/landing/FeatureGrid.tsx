import { CloudOff, Gavel, MonitorPlay, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

// Each picture only repeats what the text beside it says, so it is hidden from screen readers

const PreviewPicture = () => (
  <div className="overflow-hidden rounded-xl border border-border bg-card">
    <div className="grid grid-cols-2">
      <div className="space-y-1.5 border-r border-border p-4 font-mono text-[12px] leading-5 text-muted-foreground">
        <p>button {"{"}</p>
        <p className="rounded bg-brand/15 pl-3 text-foreground">
          color: <span className="text-brand">white</span>;
        </p>
        <p>{"}"}</p>
      </div>
      <div className="flex items-center justify-center bg-white">
        <span className="rounded-full bg-indigo-700 px-5 py-2 text-[13px] text-white">Join</span>
      </div>
    </div>
    <div className="space-y-0.5 border-t border-border p-4 font-mono text-[12px] leading-5">
      <p className="text-muted-foreground">› Welcome aboard</p>
      <p className="text-destructive">› TypeError: button is null</p>
    </div>
  </div>
);

const Node = ({ x, y, width, solid, children }: { x: number; y: number; width: number; solid?: boolean; children: string }) => (
  <g>
    <rect
      x={x - width / 2}
      y={y - 17}
      width={width}
      height={34}
      rx={17}
      className={solid ? "fill-foreground" : "fill-card stroke-border-strong"}
    />
    <text x={x} y={y + 4.5} textAnchor="middle" fontSize={13} className={solid ? "fill-background" : "fill-muted-foreground"}>
      {children}
    </text>
  </g>
);
const SavePicture = () => (
  <svg viewBox="0 0 440 170" className="w-full">
    <path d="M100 85 C150 85 150 34 210 34" fill="none" strokeWidth={2} strokeDasharray="5 5" className="stroke-foreground" />
    <path d="M250 34 H360" fill="none" strokeWidth={2} strokeDasharray="5 5" className="stroke-foreground" />
    <path d="M100 85 C150 85 150 136 210 136" fill="none" strokeWidth={1.5} className="stroke-border-strong" />
    <path d="M250 136 C320 136 310 34 360 34" fill="none" strokeWidth={1.5} className="stroke-border-strong" />
    <Node x={62} y={85} width={100} solid>
      You type
    </Node>
    <Node x={222} y={34} width={120} solid>
      Your browser
    </Node>
    <Node x={384} y={34} width={90} solid>
      Server
    </Node>
    <Node x={222} y={136} width={150}>
      Offline? Retrying
    </Node>
  </svg>
);

const FairPicture = () => (
  <div className="space-y-2.5">
    {[
      ["Room opens", "Join early", "w-[28%]", "bg-muted-foreground"],
      ["Target revealed", "Same moment for all", "w-[28%]", "bg-success"],
      ["Time is up", "One entry each", "w-full", "bg-foreground"],
    ].map(([title, note, , dot]) => (
      <div key={title} className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-[13px]">
        <span className={cn("size-1.5 rounded-full", dot)} />
        <span className="flex-1 text-foreground">{title}</span>
        <span className="text-muted-foreground">{note}</span>
      </div>
    ))}
  </div>
);

const RubricPicture = () => (
  <div className="rounded-xl border border-border bg-card p-5">
    {[
      ["Matches the layout", 9.5, 10],
      ["Colours and type", 4.5, 5],
      ["Works on small screens", 4, 5],
    ].map(([title, points, max]) => (
      <div key={title} className="mb-4 text-[13px]">
        <p className="flex justify-between text-muted-foreground">
          {title}{" "}
          <span className="tabular-nums text-foreground">
            {points} / {max}
          </span>
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full rounded-full bg-linear-to-r from-warning/60 to-warning"
            style={{ width: `${(Number(points) / Number(max)) * 100}%` }}
          />
        </div>
      </div>
    ))}
    <p className="border-t border-border pt-4 text-[13px] text-muted-foreground">
      &ldquo;Lovely spacing. Check the cards on a phone.&rdquo;
    </p>
  </div>
);

const FEATURES = [
  {
    icon: MonitorPlay,
    title: "See it as you write it",
    Picture: PreviewPicture,
    tone: "text-brand bg-brand/15",
    glow: "from-brand/20",
    body: "The preview follows your typing, and your page's console and errors sit right under the code.",
  },
  {
    icon: CloudOff,
    title: "Work that survives bad Wi-Fi",
    Picture: SavePicture,
    tone: "text-brand-2 bg-brand-2/15",
    glow: "from-brand-2/20",
    body: "Code is kept in your browser and synced to the server. If a save fails you're told, and it keeps trying.",
  },
  {
    icon: ShieldCheck,
    title: "The same start for everyone",
    Picture: FairPicture,
    tone: "text-success bg-success/15",
    glow: "from-success/20",
    body: "Nobody sees the target early, the server keeps the time, and each person gets exactly one entry.",
  },
  {
    icon: Gavel,
    title: "Scored by people",
    Picture: RubricPicture,
    tone: "text-warning bg-warning/15",
    glow: "from-warning/15",
    body: "Judges put your page next to the target, score it by the contest's rubric and leave you a comment.",
  },
];

export default function FeatureGrid() {
  return (
    <ul className="grid gap-px overflow-hidden rounded-2xl border border-border-strong bg-border md:grid-cols-2">
      {FEATURES.map(({ icon: Icon, title, body, Picture, tone, glow }) => (
        <li key={title} className="relative flex flex-col overflow-hidden bg-background p-6 sm:p-8">
          <div aria-hidden className={cn("absolute -right-24 -top-24 size-80 rounded-full bg-radial to-transparent to-70%", glow)} />
          <span className={cn("relative flex size-9 items-center justify-center rounded-xl", tone)}>
            <Icon className="size-4" aria-hidden />
          </span>
          <h3 className="relative mt-6 text-lg font-bold tracking-tight text-foreground">{title}</h3>
          <p className="relative mt-2 max-w-md text-[15px] leading-6 text-muted-foreground">{body}</p>
          <div aria-hidden className="relative mt-auto pt-10">
            <Picture />
          </div>
        </li>
      ))}
    </ul>
  );
}
