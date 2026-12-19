// Keyboard Lock (Chrome and Edge only): while it holds Escape in full screen, a quick press goes
// to the page and only holding the key leaves full screen. TypeScript's DOM types lack it.
interface KeyboardLock {
  lock(keys: string[]): Promise<void>;
  unlock(): void;
}
const keyboard = () => (navigator as Navigator & { keyboard?: Partial<KeyboardLock> }).keyboard;

// A browser that asks the user first gets this long; after it the contest starts without the lock
const ANSWER_MS = 15_000;

/** Resolves once Escape is held, or can't be. Await it before strikes count: the browser may ask. */
export async function holdEscape(): Promise<void> {
  const held = keyboard()
    ?.lock?.(["Escape"])
    .catch(() => {});
  await Promise.race([held, new Promise((resolve) => setTimeout(resolve, ANSWER_MS))]);
}

export const releaseEscape = () => keyboard()?.unlock?.();
