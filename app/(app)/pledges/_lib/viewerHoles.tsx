import { connection } from "next/server";
import type { PageHoleRenderer } from "@/app/_shared/lib/viewer/slots";
import { SkeletonFitStyle } from "@/app/_shared/lib/skeletonFit";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { readPledgeDeepLinkId } from "@/lib/pledges/deepLink";
import { callService } from "@/lib/services/callService";
import { getBackerPledgeDetail, getSelectedBackerPledgeDetail, listBackerPledges } from "@/services/pledges";
import {
  FIT_LANDED,
  PLEDGE_SCREEN_FIT_ID,
  PLEDGE_SCREEN_FIT_ROOT,
  pledgeScreenFitVars,
  PLEDGES_FIT_ID,
  PLEDGES_FIT_ROOT,
  pledgesFitVars,
  SCREEN_FIT_LANDED,
  type PledgeScreen,
} from "./skeletonFit";

/**
 * THE PLEDGES PAGES' ONE VIEWER HOLE: `fit`, the skeleton fit for the signed-in fan
 * (`skeletonFit.ts`), a sub-500 B `<style>` streamed in the page's own response, so the skeletons
 * have the fan's shape from the first paint. It reads the fan's pledges by the identity cookie's
 * profile and writes layout numbers only (how many cards, how tall each part is): the pledges
 * themselves are still read in the browser with the fan's Supabase token. Every answer shows the
 * cards (`FIT_LANDED`): a failed read keeps the default skeletons (the slot's default).
 * Request time only (`connection()` before the reads): the runtime prerender Next runs after each
 * render can resolve the cookie store, and would abort the uncached reads it started.
 */
export function pledgesViewerHoles(searchParams: Promise<Record<string, string | string[] | undefined>>): PageHoleRenderer {
  return async (hole, viewer) => {
    if (hole.id !== "fit" || !viewer.identity) return null;
    await connection();
    try {
      const profileId = viewer.identity.profile_id;
      // One wave: the list and the pledge the dashboard opens on (the deep link when it is theirs, else their newest).
      const deepLinked = readPledgeDeepLinkId((await searchParams).pledge);
      const selected = deepLinked && UUID.test(deepLinked) ? deepLinked : null;
      const [{ data: pledges }, detail] = await Promise.all([
        callService(listBackerPledges, { profileId }),
        callService(getSelectedBackerPledgeDetail, { profileId, selected }).then((r) => r.data).catch(fitReadFailed),
      ]);
      const vars = pledgesFitVars(pledges, detail ? { pledge: detail.pledge, events: detail.events.map((e) => e.description ?? "") } : null, new Date().toISOString());
      return <SkeletonFitStyle root={PLEDGES_FIT_ROOT} id={PLEDGES_FIT_ID} vars={vars} />;
    } catch (error) {
      rethrowNextErrors(error);
      console.error("[pledges] skeleton fit failed", error);
      return null;
    }
  };
}

/** The hole's answer when there is no fit (signed out, no identity, a failed read): the cards show at their defaults. */
export function PledgesFitLanded() {
  return <SkeletonFitStyle root={PLEDGES_FIT_ROOT} id={PLEDGES_FIT_ID} vars={FIT_LANDED} />;
}

/**
 * The per-pledge screens' `fit` hole: the pledge in the URL, read only as the viewer's own (a
 * foreign or unknown id fits the not-found box, as the island will show), sized for `screen`.
 * Request time only, as above.
 */
export function pledgeScreenViewerHoles(screen: PledgeScreen, params: Promise<{ id: string }>): PageHoleRenderer {
  return async (hole, viewer) => {
    if (hole.id !== "fit" || !viewer.identity) return null;
    await connection();
    try {
      const { id } = await params;
      const profileId = viewer.identity.profile_id;
      const read = UUID.test(id) ? await callService(getBackerPledgeDetail, { profileId, pledgeId: id }).then((r) => r.data).catch(fitReadFailed) : null;
      return <SkeletonFitStyle root={PLEDGE_SCREEN_FIT_ROOT} id={PLEDGE_SCREEN_FIT_ID} vars={pledgeScreenFitVars(screen, read ? read.pledge : null)} />;
    } catch (error) {
      rethrowNextErrors(error);
      console.error("[pledges] screen skeleton fit failed", error);
      return null;
    }
  };
}

/** A detail read that fails sizes the default (null); Next's own signals pass through. */
function fitReadFailed(error: unknown): null {
  rethrowNextErrors(error);
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The screens' answer when there is no fit: the skeleton shows at its defaults. */
export function PledgeScreenFitLanded() {
  return <SkeletonFitStyle root={PLEDGE_SCREEN_FIT_ROOT} id={PLEDGE_SCREEN_FIT_ID} vars={SCREEN_FIT_LANDED} />;
}

