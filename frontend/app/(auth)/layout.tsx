import Navbar from "@/components/Navbar";

// Sign-in pages have the navigation bar too, so there is always a way back home. Signed-in users
// never see these pages (middleware.ts sends them on), so the bar is the signed-out one.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Navbar signedInHint={false} />
      <main>{children}</main>
    </>
  );
}
