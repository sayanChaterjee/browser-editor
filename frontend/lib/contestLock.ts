/**
 * Set while a student is in a contest (components/contest/ContestWorkspace): the site's
 * navigation bar is hidden then, so a click can't take them to their practice projects or
 * anywhere else in the app mid-contest. Moving within the app doesn't leave full screen or the
 * tab, so it would otherwise go unnoticed.
 */
let active = false;
const listeners = new Set<() => void>();

export function setContestActive(next: boolean) {
  if (active === next) return;
  active = next;
  listeners.forEach((listener) => listener());
}
export const isContestActive = () => active;
export const subscribeContestActive = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
