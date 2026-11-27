import { ChevronLeft } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Bone } from "@/app/_shared/primitives/SectionSkeleton";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { PLEDGE_CARD_UPDATE_COPY } from "@/lib/pledges/pledgeSurfaceCopy";
import type { PledgeScreen } from "../_lib/skeletonFit";

/** Before first paint the layout hint (`html[data-auth]`) picks one: bones signed in, the not-found box signed out. */
const IN_ONLY = "hidden [html[data-auth=in]_&]:block";
const OUT_ONLY = "block [html[data-auth=in]_&]:hidden";

/** What each screen says when the pledge is not the viewer's (the islands' own sentences). */
export const SCREEN_NOT_FOUND: Record<PledgeScreen, string> = {
  complete: "We couldn't find that pledge.",
  "update-card": PLEDGE_CARD_UPDATE_COPY.notFound(),
};
/** The header's blurb height by default, per screen (`SCREEN_DEFAULTS.blurb`): the fit changes it only for a retry. */
const BLURB: Record<PledgeScreen, string> = {
  complete: "[--sh:var(--sk-shm,40)] sm:[--sh:var(--sk-shd,20)]",
  "update-card": "[--sh:var(--sk-shm,60)] sm:[--sh:var(--sk-shd,40)]",
};
export const SCREEN_CARD_TITLE: Record<PledgeScreen, string> = { complete: "Pledge summary", "update-card": "Card details" };

/** The not-found box, as the islands draw it. */
export function ScreenNotFound({ screen }: { screen: PledgeScreen }) {
  return <div className="rounded-2xl border border-dashed border-gray-300 p-6 text-sm text-muted-foreground dark:border-white/10">{SCREEN_NOT_FOUND[screen]}</div>;
}

/**
 * A per-pledge screen until its pledge is read (`/pledges/[id]/complete`, `/update-card`): the back
 * link, the header and the card, with bones for the summary box and the box under it. Fitted to the
 * viewer's pledge by the page's `fit` hole (`_lib/skeletonFit.ts` `pledgeScreenFitVars`: the blurb,
 * the summary and the box under it, or the not-found box); signed in, it stays invisible until the
 * fit lands (`--sk-sv`), so a late fit cannot resize what was painted.
 */
export function PledgeScreenSkeleton({ screen }: { screen: PledgeScreen }) {
  return (
    <div
      data-skeleton="pledge-screen"
      aria-busy="true"
      aria-label="Loading the pledge"
      className={
        "mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8 [html[data-auth=in]_&]:[visibility:var(--sk-sv,hidden)] " +
        `${BLURB[screen]} [--ss:var(--sk-ssm,142)] sm:[--ss:var(--sk-ssd,142)] [--sb:var(--sk-sbm,110)] sm:[--sb:var(--sk-sbd,110)]`
      }
    >
      <SiteLink href="/pledges" className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ChevronLeft className="h-4 w-4" />
        Back to pledges
      </SiteLink>

      <div className="space-y-2">
        <Bone className="h-9 w-72 max-w-full rounded-lg" />
        <Bone className="w-full max-w-2xl rounded-md" style={{ height: "calc(var(--sh) * 1px)" }} />
      </div>

      <Card className="border border-gray-200/70 bg-white/90 shadow-sm dark:border-white/10 dark:bg-[#0e0b16]">
        <CardHeader>
          <CardTitle className="text-lg font-semibold">{SCREEN_CARD_TITLE[screen]}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className={IN_ONLY}>
            <div className="space-y-4 [display:var(--sk-pk,block)]">
              <Bone className="w-full rounded-2xl" style={{ height: "calc(var(--ss) * 1px)" }} />
              <Bone className="w-full rounded-2xl" style={{ height: "calc(var(--sb) * 1px)" }} />
            </div>
            <div className="[display:var(--sk-pe,none)]">
              <ScreenNotFound screen={screen} />
            </div>
          </div>
          <div className={OUT_ONLY}>
            <ScreenNotFound screen={screen} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
