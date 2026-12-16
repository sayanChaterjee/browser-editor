/** The product's name and links as people see them. Change the name here and it changes everywhere. */
export const SITE_NAME = "FrameRush";
export const SITE_TAGLINE = "Build for the web, right in your browser";
export const SITE_DESCRIPTION =
  "Write HTML, CSS and JavaScript with a live preview and automatic saving, or race the clock in scheduled coding contests. Nothing to install.";
export const REPO_URL = "https://github.com/sayanChaterjee/browser-editor";

// Set by Vercel to the production domain; link previews need absolute URLs
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = host ? `https://${host}` : "http://localhost:3005";

/** Sections of the home page, for the navigation bar and the footer. */
export const HOME_SECTIONS = [
  { href: "/#how", label: "How it works" },
  { href: "/#results", label: "Results" },
  { href: "/#features", label: "Features" },
] as const;
