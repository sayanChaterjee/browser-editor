import Navbar from "@/components/Navbar";
import { hasSessionCookie } from "@/lib/signedIn";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a
        href="#content"
        className="sr-only z-[1001] rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
      >
        Skip to content
      </a>
      <Navbar signedInHint={await hasSessionCookie()} />
      {/* Focusable, so the skip link moves the keyboard here too */}
      <div id="content" tabIndex={-1} className="outline-none">
        {children}
      </div>
    </>
  );
}
