import { Check } from "lucide-react";
import { SERVICE_LABELS, type ServiceName, type ServiceState } from "@/lib/serverStatus";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

/** One line per backend service: ready, or still starting. */
export default function ServerChecklist({ services, className }: { services: Record<ServiceName, ServiceState>; className?: string }) {
  return (
    <ul className={cn("grid grid-cols-2 gap-2", className)}>
      {(Object.keys(SERVICE_LABELS) as ServiceName[]).map((name) => {
        const ready = services[name] === "ready";
        return (
          <li key={name} className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm">
            {ready ? (
              <Check className="size-4 shrink-0 text-success" aria-hidden />
            ) : (
              <Spinner className="size-4 shrink-0" />
            )}
            <span className="text-foreground">{SERVICE_LABELS[name]}</span>
            <span className={cn("ml-auto text-[12px]", ready ? "text-success" : "text-muted-foreground")}>{ready ? "Ready" : "Starting"}</span>
          </li>
        );
      })}
    </ul>
  );
}
