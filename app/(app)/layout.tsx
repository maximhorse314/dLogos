import { Suspense } from "react";
import { AppShell } from "./_components/shell/AppShell";
import { NavDepthTracker } from "@/app/_shared/sections/sectionNav/islands/NavDepthTracker";

/**
 * Every page that wears the app shell (nav or sidebar + top bar, and the site
 * footer). One layout for all of them, so the shell stays mounted while the
 * visitor moves between pages — see `AppShell`. Pages without the shell live
 * in `(standalone)`. NavDepthTracker sits beside the shell (renders nothing) so
 * the section nav's back arrow knows whether this tab has an in-app page behind it; it reads the
 * path, unknown while a page with an unbuilt dynamic param prerenders, so it sits in a `<Suspense>`.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Reads the path, unknown while a page with an unbuilt param prerenders; renders nothing. */}
      <Suspense fallback={null}>
        <NavDepthTracker />
      </Suspense>
      <AppShell>{children}</AppShell>
    </>
  );
}
