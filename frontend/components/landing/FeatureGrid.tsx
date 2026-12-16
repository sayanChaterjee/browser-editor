import { CloudOff, Gavel, MonitorPlay, ShieldCheck } from "lucide-react";

// Each picture only repeats what the text beside it says, so it is hidden from screen readers

const ConsolePicture = () => (
  <div className="rounded-lg border border-border bg-background p-3 font-mono text-[12px] leading-6">
    <p className="text-muted-foreground">Hello from script.js</p>
    <p className="text-warning">Image is missing alt text</p>
    <p className="text-destructive">TypeError: button is null</p>
  </div>
);

const SAVES = [
  { dot: "bg-success", text: "Saved in this browser", note: "every 2 s" },
  { dot: "bg-warning", text: "Not saved to the server. Retrying…", note: "offline" },
  { dot: "bg-success", text: "Saved to the server", note: "back online" },
];
const SavePicture = () => (
  <div className="space-y-2">
    {SAVES.map(({ dot, text, note }) => (
      <div key={text} className="flex items-center gap-2.5 rounded-lg border border-border bg-background px-3 py-2 text-[13px]">
        <span className={`size-1.5 shrink-0 rounded-full ${dot}`} />
        <span className="min-w-0 flex-1 truncate text-foreground">{text}</span>
        <span className="shrink-0 text-muted-foreground">{note}</span>
      </div>
    ))}
  </div>
);

const FairPicture = () => (
  <ol className="relative flex justify-between text-center text-[12px] text-muted-foreground before:absolute before:inset-x-8 before:top-[5px] before:h-px before:bg-border-strong">
    {["Room opens", "Target revealed", "Time is up"].map((label, i) => (
      <li key={label} className="relative w-24">
        <span className={`mx-auto mb-2 block size-[11px] rounded-full border-2 border-card ${i === 1 ? "bg-link" : "bg-muted-foreground"}`} />
        {label}
      </li>
    ))}
  </ol>
);

const RUBRIC = [
  { title: "Layout", points: 9, max: 10 },
  { title: "Colours", points: 4.5, max: 5 },
];
const RubricPicture = () => (
  <div className="space-y-3">
    {RUBRIC.map(({ title, points, max }) => (
      <div key={title} className="text-[13px]">
        <p className="flex justify-between text-muted-foreground">
          {title} <span className="tabular-nums text-foreground">{points} / {max}</span>
        </p>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-success" style={{ width: `${(points / max) * 100}%` }} />
        </div>
      </div>
    ))}
  </div>
);

const FEATURES = [
  {
    icon: MonitorPlay, title: "See it as you write it", Picture: ConsolePicture,
    body: "The preview updates when you pause typing, with your page's console and errors right below the code.",
  },
  {
    icon: CloudOff, title: "Your work survives a bad connection", Picture: SavePicture,
    body: "Code is kept in your browser and synced to the server. If a save fails you're told, and it keeps trying.",
  },
  {
    icon: ShieldCheck, title: "A fair start for everyone", Picture: FairPicture,
    body: "Nobody sees the target early, the server keeps the time, and each person gets exactly one entry.",
  },
  {
    icon: Gavel, title: "Graded by people", Picture: RubricPicture,
    body: "Judges compare your page with the target and score it by the contest's rubric, with comments for you.",
  },
];

export default function FeatureGrid() {
  return (
    <ul className="grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-2">
      {FEATURES.map(({ icon: Icon, title, body, Picture }) => (
        <li key={title} className="flex flex-col bg-card p-6 sm:p-8">
          <Icon className="size-5 text-link" aria-hidden />
          <h3 className="mt-4 text-lg font-medium tracking-tight text-foreground">{title}</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
          <div aria-hidden className="mt-auto pt-8">
            <Picture />
          </div>
        </li>
      ))}
    </ul>
  );
}
