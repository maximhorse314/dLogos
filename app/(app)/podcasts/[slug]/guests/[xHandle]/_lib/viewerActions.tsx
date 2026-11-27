"use server";

import { z } from "zod";
import { guard, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { getNominationGate } from "@/services/nominations";
import { readSessionViewer } from "@/app/_shared/lib/viewer/session";
import { ViewerHoles } from "@/app/_shared/lib/viewer/slots";
import { seesHiddenNomination } from "./liveModel";
import { loadNominationPageModel } from "./pageModel";
import { nominationViewerHoles } from "./viewerHoles";
import { NominationBody } from "../_components/NominationBody";

/**
 * A HIDDEN PAGE, for an admin or the show's manager: `generateMetadata` 404s it for everyone (no
 * metadata render reads the session), and its `not-found.tsx` asks this once the shell knows the
 * viewer is signed in. `guard` (signed in, a per-IP limit, the route's two segments) → the page model
 * → the pair's hidden flag read now (`services/nominations` `getNominationGate`) → may this viewer see
 * it. Null for anyone else, or a page that is not hidden.
 */
const Segment = z.string().trim().min(1).max(200);
const PREVIEW = { schema: z.object({ slug: Segment, xHandle: Segment }), auth: "viewer" as const, limit: { key: "nomination-hidden-preview", max: 30 } };

export async function loadHiddenNominationPreview(route: Record<string, string>) {
  try {
    const { input } = await guard({ slug: route?.slug, xHandle: route?.xHandle }, PREVIEW);
    const result = await loadNominationPageModel(input.slug, input.xHandle);
    if (result.kind !== "ok") return null;
    const { data: gate } = await callService(getNominationGate, { podcastSlug: input.slug, nomineeSlug: result.model.routeParams.xHandle });
    const viewer = await readSessionViewer();
    if (!gate?.hidden || !(await seesHiddenNomination(gate.podcastId, viewer))) return null;
    const live = { params: Promise.resolve(input), searchParams: Promise.resolve({}) };
    return (
      <ViewerHoles render={nominationViewerHoles(live)}>
        <NominationBody live={{ ...live, viewer }} />
      </ViewerHoles>
    );
  } catch (error) {
    toEnvelope(error);
    return null;
  }
}
