import { useSyncExternalStore } from "react";
import { getServerStatus, subscribeServerStatus, type ServerStatus } from "@/lib/serverStatus";

const SERVER_SNAPSHOT: ServerStatus = {
  phase: "checking",
  services: { gateway: "unknown", identity: "unknown", code: "unknown", contest: "unknown" },
  since: null,
  checkedAt: null,
  askedAt: null,
};

export const useServerStatus = () => useSyncExternalStore(subscribeServerStatus, getServerStatus, () => SERVER_SNAPSHOT);
