import { Spinner } from "../ui/spinner";

/** What covers the contest workspace while it is being set up or submitted. */

export function SettingUp({ retrying }: { retrying: boolean }) {
  return (
    <div className="flex h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3 text-center">
        <Spinner className="size-5" />
        <span className="text-sm font-medium text-foreground">
          {retrying ? "Starting the contest server… this can take up to a minute" : "Setting up your contest workspace…"}
        </span>
        <span className="text-[13px] text-muted-foreground">Your contest time is already running; you won&apos;t lose your place.</span>
      </div>
    </div>
  );
}

export function Submitting({ retrying }: { retrying: boolean }) {
  return (
    <div role="status" className="fixed inset-0 z-[9998] flex items-center justify-center bg-background/80 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-3">
        <Spinner className="size-5" />
        <span className="text-sm font-medium text-foreground">Submitting your code…</span>
        {retrying && (
          <span className="text-[13px] text-muted-foreground">The server is busy. Trying again; keep this page open.</span>
        )}
      </div>
    </div>
  );
}

export function CannotLeave({ visible }: { visible: boolean }) {
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed left-1/2 top-16 z-[9997] -translate-x-1/2">
      {visible && (
        <span className="animate-fadeIn block rounded-full border border-border-strong bg-popover px-4 py-2 text-sm text-foreground shadow-2xl shadow-black">
          You can&apos;t leave during the contest. Submit to finish.
        </span>
      )}
    </div>
  );
}
