/** The product's name as people see it. Change the name here and it changes everywhere. */
export const SITE_NAME = "FrameRush";
export const SITE_TAGLINE = "Rebuild the page before the clock runs out";
export const SITE_DESCRIPTION =
  "Write HTML, CSS and JavaScript with a live preview and automatic saving, or race the clock in scheduled coding contests. Nothing to install.";

// Set by Vercel to the production domain; link previews need absolute URLs
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = host ? `https://${host}` : "http://localhost:3005";

/** Sections of the home page, for the navigation bar and the footer. */
export const HOME_SECTIONS = [
  { href: "/#how", label: "How it works" },
  { href: "/#results", label: "Results" },
  { href: "/#features", label: "Features" },
] as const;
