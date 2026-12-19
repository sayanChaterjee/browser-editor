// A part of the app that couldn't be downloaded: the connection dropped, or a new version was
// deployed while the page was open. A fresh load fixes both.
const CHUNK_FAILURE =
  /ChunkLoadError|Loading (CSS )?chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;
const RELOADED_KEY = "framerush:reloadedAfterError";
// One automatic reload per this long: if it fails again, the error page stays and waits
const RELOAD_EVERY_MS = 60_000;

export const isChunkFailure = (error: Error) => CHUNK_FAILURE.test(`${error.name} ${error.message}`);

/** Whether a fresh load may fix this error and hasn't just been tried. */
export function shouldReloadFor(error: Error): boolean {
  if (typeof window === "undefined" || !isChunkFailure(error)) return false;
  try {
    return Date.now() - Number(sessionStorage.getItem(RELOADED_KEY) || 0) >= RELOAD_EVERY_MS;
  } catch {
    // Without storage there's no way to tell a second failure from the first: don't loop
    return false;
  }
}

export function reloadForError() {
  try {
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return; // see shouldReloadFor
  }
  window.location.reload();
}
