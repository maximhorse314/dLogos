import { ROOT_METADATA, ROOT_VIEWPORT, RootDocument } from "@/app/_shared/primitives/RootDocument";
import { RootShellPrefetch } from "@/app/_shared/primitives/SavedShellPrefetch";
import { SiteWall } from "@/app/_shared/islands/siteWall/SiteWall";
import { markRenderKind } from "@/app/_shared/lib/renderKind";

/**
 * App Router ROOT layout: the document (`RootDocument`, shared with `global-not-found.tsx`).
 * Deliberately free of dynamic APIs: one call here makes every route dynamic
 * (docs/playbooks/caching.md §3).
 *
 * It also hands the router the App Shells of the routes `ROOT_SHELL_PREFETCH` lists
 * (`app/_shared/lib/rootShellPrefetch.ts`, the only source), once per visit, one at a time from
 * hydration, all CDN hits: the first tap to any of them shows its shell at once, from every
 * page, the standalone flows included (docs/playbooks/caching.md §7).
 *
 * Non-production builds also mount the preview site wall (`SiteWall`; `NEXT_PUBLIC_SITE_WALL`
 * is inlined at build time, so production compiles it out).
 *
 * It marks the render's kind first (`markRenderKind`, no request data): while a page is saved at
 * runtime, a failed cached read fails the save instead of saving a hole (caching.md §1).
 */

export const metadata = ROOT_METADATA;
export const viewport = ROOT_VIEWPORT;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  markRenderKind();
  return (
    <RootDocument>
      {children}
      <RootShellPrefetch />
      {process.env.NEXT_PUBLIC_SITE_WALL === "true" ? <SiteWall /> : null}
    </RootDocument>
  );
}
