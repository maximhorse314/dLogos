import s from "@/app/_shared/styles/explore.module.css";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { BrowseActionHost } from "@/app/_shared/sections/browse/islands/BrowseActionHost";

/**
 * THE SIGNED-IN `/` — `prototypes/fan-home/components/FanHomeView.tsx` with
 * its data read on the server (`../../_lib/loaders.ts`) instead of a client waterfall.
 *
 * The page root and the effects host (share + carousel arrows) are the page's
 * static shell; the regions (`regions.tsx`) stream into it from the page's viewer
 * holes (`../../_lib/viewerHoles.tsx`), each behind its own skeleton (`skeletons.tsx`).
 */

export function FanDashboard({ children }: { children: React.ReactNode }) {
  return (
    // `data-home`: the skeleton fit's root (`_lib/skeletonFit.ts`); a screen tall, so the footer stays below
    // the fold while the regions stream in.
    <div className={`${s.root} min-h-screen`} data-home="">
      <BrowsePageEffects />
      <BrowseActionHost />
      {children}
    </div>
  );
}
