import { cn } from "@/lib/utils";
import KitePage, { type Styled } from "./KitePage";

// Sample data: pictures of the real screens, not a live contest
const RULES = ["Build the page in one go", "No frameworks", "45 minutes, full screen", "The target appears at the start"];
const BOARD = [
  { rank: 1, name: "Asha V.", score: "18.0", time: "41m 08s" },
  { rank: 2, name: "You", score: "15.5", time: "38m 52s", me: true },
  { rank: 3, name: "Rohan D.", score: "15.5", time: "44m 10s" },
  { rank: 4, name: "Kabir S.", score: "13.5", time: "43m 31s" },
];
const UNFINISHED: Styled = {
  height: true,
  background: true,
  padding: true,
  fontSize: true,
  lineHeight: true,
  buttonBackground: true,
  buttonColour: true,
  buttonRadius: false,
};

const Room = () => (
  <>
    <p>24 people in the room</p>
    <ul className="mt-4 text-[15px] text-muted-foreground">
      {RULES.map((rule) => (
        <li key={rule} className="border-t border-border py-3">
          {rule}
        </li>
      ))}
    </ul>
  </>
);

const Build = () => (
  <>
    <div className="grid grid-cols-2 gap-3 text-sm text-muted-foreground">
      <div className="space-y-2">
        <p>Your page</p>
        <KitePage styled={UNFINISHED} className="rounded-md" />
      </div>
      <div className="space-y-2">
        <p>Target</p>
        <KitePage className="rounded-md" />
      </div>
    </div>
    <p className="mt-6 flex justify-between gap-4 border-t border-border pt-4 text-[15px] text-muted-foreground">
      <span>Saved just now</span>
      <span>0 of 4 strikes</span>
    </p>
  </>
);

const Results = () => (
  <>
    <table className="w-full">
      <caption className="sr-only">Example leaderboard</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Rank</th>
          <th scope="col">Name</th>
          <th scope="col">Points</th>
          <th scope="col">Time</th>
        </tr>
      </thead>
      <tbody className="text-muted-foreground">
        {BOARD.map(({ rank, name, score, time, me }) => (
          <tr
            key={rank}
            className={cn("h-12 border-t border-border first:border-t-0", me && "border-transparent bg-secondary text-foreground")}
          >
            <td className="w-9 pl-3 tabular-nums">{rank}</td>
            <td>{name}</td>
            <td className="text-right tabular-nums">{score}</td>
            <td className="pr-3 text-right font-mono text-sm tabular-nums">{time}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <p className="mt-3 text-[15px] leading-6 text-muted-foreground">
      Judge&rsquo;s comment: clean layout, check the spacing on small screens
    </p>
  </>
);

const STEPS = [
  { clock: "04:59", title: "Join", body: "Enter the room early and wait for the start together", Screen: Room },
  { clock: "32:17", title: "Build", body: "Recreate the target in full screen before time runs out", Screen: Build },
  { clock: "00:00", title: "Results", body: "Judges score every entry, then everyone sees the ranking", Screen: Results },
];

/** The three parts of a contest, along its clock. */
export default function ContestSteps() {
  return (
    <ol className="grid gap-x-6 gap-y-12 lg:grid-cols-[1fr_1.15fr_1.5fr]">
      {STEPS.map(({ clock, title, body, Screen }) => (
        <li key={title} className="group flex min-w-0 flex-col">
          <p aria-hidden className="flex items-center gap-3 pb-5 font-mono text-xl leading-6 tabular-nums text-clock">
            {clock}
            <span className="h-px flex-1 bg-border lg:-mr-6 lg:group-last:mr-0" />
          </p>
          <h3 className="text-[22px] leading-7">{title}</h3>
          <p className="mt-2 text-muted-foreground lg:min-h-12">{body}</p>
          <div className="mt-6 flex-1 rounded-2xl border border-border bg-card p-5 sm:p-6">
            <Screen />
          </div>
        </li>
      ))}
    </ol>
  );
}
