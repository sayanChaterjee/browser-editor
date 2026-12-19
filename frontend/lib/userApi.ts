import { request } from "./api";

export interface Profile {
  id?: string;
  name: string;
  email: string;
  createdAt?: string;
  isAdmin?: boolean;
}

export const fetchProfile = () => request<Profile>("/user/profile");

/** Starts any sleeping backend service. Best effort: real requests still work without it, just slower. */
export const wakeServers = () =>
  fetch("/api/wake", { cache: "no-store" }).then(
    () => {},
    () => {},
  );
