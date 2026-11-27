import { Suspense } from "react";
import { Providers } from "@/app/providers";
import { SvgDefs } from "@/app/_shared/primitives/SvgDefs";
import { SiteFooter } from "@/app/_shared/sections/siteFooter/SiteFooter";
import { SiteMobileBar } from "./SiteMobileBar";
import { SiteSidebar } from "./SiteSidebar";
import { SiteTopBar } from "./SiteTopBar";
import { SiteNav } from "./SiteNav";
import { TestnetBanner } from "./TestnetBanner";
import { MobileTabBar } from "./islands/MobileTabBar";
import { OnboardingLauncher } from "./islands/OnboardingLauncher";
import { ReturnScroll } from "./islands/ReturnScroll";
import tabBar from "./mobileTabBar.module.css";
import { ViewerProvider } from "@/app/_shared/islands/viewer/ViewerProvider";
import { ViewAsFanSlot } from "./viewerSlots";

/**
 * THE APP SHELL — the chrome around every page in the `(app)` route group, mounted once by
 * `app/(app)/layout.tsx` (and by `ShellNotFound`, the site 404's). It reads no request data, so it is
 * part of every page's static shell (docs/playbooks/caching.md §3):
 *
 * - Both frames are in the HTML: the signed-out `SiteNav`, and the signed-in sidebar, top bar
 *   and mobile bar. `html[data-auth]`, set before first paint from the hint cookie
 *   (`utils/authHint.ts`), shows one; `ViewerProvider` checks a signed-in hint against the
 *   verified session (a signed-out one asks nothing; `proxy.ts` keeps the hint with the session).
 * - Everything about the viewer is a client slot (`viewerSlots.tsx`) that shows a skeleton until
 *   the viewer action answers, after hydration: the shell is the same HTML for every visitor.
 * - Below md, both frames share the bottom tabs (`MobileTabBar`); the spacer after the footer holds
 *   their height.
 * - `{children}` never sits inside a viewer-dependent branch.
 */

/** Signed in, md+: section jumps land below the fixed top bar; pages read `--shell-top`. */
const SHELL_CSS = "@media (min-width:768px){html[data-auth=in]{--shell-top:3.5rem;scroll-padding-top:3.5rem}}";

const SIGNED_OUT_ONLY = "contents [html[data-auth=in]_&]:hidden";
const SIGNED_IN_ONLY = "hidden [html[data-auth=in]_&]:contents";
const CONTENT_COLUMN = [
  "flex flex-grow flex-col",
  "[html[data-auth=in]_&]:min-h-screen [html[data-auth=in]_&]:bg-[#fbf6f0] [html.dark[data-auth=in]_&]:bg-[#0e0b16]",
  "md:[html[data-auth=in]_&]:pt-14 md:[html[data-auth=in]_&]:ml-16 md:transition-[margin-left] md:duration-300",
  "md:[html[data-auth=in][data-sidebar=expanded]_&]:ml-64",
].join(" ");

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <ViewerProvider>
        <style dangerouslySetInnerHTML={{ __html: SHELL_CSS }} />
        <SvgDefs />
        <TestnetBanner />
        {/* No output until onboarding opens: nothing to hold. */}
        <Suspense fallback={null}>
          <OnboardingLauncher />
        </Suspense>
        {/* Reads the path, unknown while a page with an unbuilt param prerenders; renders nothing. */}
        <Suspense fallback={null}>
          <ReturnScroll />
        </Suspense>
        <div className="min-h-screen flex flex-col">
          <div className={SIGNED_OUT_ONLY}>
            <SiteNav />
          </div>
          <div className={SIGNED_IN_ONLY}>
            <SiteSidebar />
            <SiteTopBar />
            <SiteMobileBar />
          </div>
          <div className={CONTENT_COLUMN}>
            {/* Admins only (the view-as-fan banner): nothing for anyone else, so no space to hold. */}
            <ViewAsFanSlot />
            <div className="flex-grow">{children}</div>
            <SiteFooter />
            <div className={tabBar.spacer} aria-hidden="true" />
          </div>
          <MobileTabBar />
        </div>
      </ViewerProvider>
    </Providers>
  );
}
