import { strToU8, zipSync } from "fflate";
import { BASE_STYLES, META, withHead } from "./previewDocument";

export type ProjectCode = { html: string; css: string; js: string };

/**
 * index.html as it opens from the user's own folder, looking as it does in the preview: the
 * preview's starting styles, then styles.css, and script.js once the page has parsed (defer, as
 * the preview runs it). Files the markup already links aren't linked twice.
 */
export function downloadHtml(html: string): string {
  const links = (file: string) => new RegExp(`(href|src)\\s*=\\s*["']?(\\./)?${file.replace(".", "\\.")}["'\\s>]`, "i").test(html);
  const css = links("styles.css") ? "" : `<link rel="stylesheet" href="styles.css">`;
  const js = links("script.js") ? "" : `<script src="script.js" defer></script>`;
  return withHead(html, `${META}<style>${BASE_STYLES}</style>${css}${js}`);
}

// Characters that can't be in a file name on Windows, macOS or Linux, and control characters
const UNSAFE = /[\\/:*?"<>|\u0000-\u001f]+/g;

/** A name for the zip and its folder; "project" when nothing is left of it. */
export function fileName(projectName: string): string {
  return projectName.replace(UNSAFE, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 80).trim() || "project";
}

/** The project as a zip: one folder with index.html, styles.css and script.js. */
export function projectZip(name: string, { html, css, js }: ProjectCode): Uint8Array {
  const folder = fileName(name);
  return zipSync({
    [folder]: {
      "index.html": strToU8(downloadHtml(html)),
      "styles.css": strToU8(css),
      "script.js": strToU8(js),
    },
  });
}

/** Saves the project as `<name>.zip`, made in the browser: nothing is sent anywhere. */
export function downloadProject(name: string, code: ProjectCode): void {
  const zip = projectZip(name, code);
  const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${fileName(name)}.zip`;
  link.click();
  // Some browsers start the download only after this click event has finished
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
