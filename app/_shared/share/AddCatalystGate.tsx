import { Suspense } from "react";
import { CATALYST_ADDERS } from "@/constants/catalystResearch";
import { podcastRole } from "@/lib/guard/roles";
import { callService } from "@/lib/services/callService";
import type { PageViewerIdentity } from "@/app/_shared/lib/viewer/holes";
import { AddCatalystButton } from "./AddCatalystButtonLazy";

/**
 * THE + ON "TAG KEY CATALYSTS", DECIDED ON THE SERVER (CLAUDE.md §3 rule 19): the viewer's role on the
 * show (`podcastRole`) against `CATALYST_ADDERS`, the same list `addCatalystAction`'s guard allows. It
 * streams in beside the label or renders nothing: no skeleton, no client check. Rendered only where
 * the viewer is known (the Rally step's viewer part); the viewer is the signed identity cookie's, which
 * only decides whether the button shows; the add itself is gated by the action's guard on the token.
 */
export function AddCatalystGate({ viewer, podcastId }: { viewer: PageViewerIdentity; podcastId: string }) {
  return (
    // No space: a role-gated + beside the label that streams in or renders nothing (noSpaceBoundaries.ts).
    <Suspense fallback={null}>
      <AddCatalystIfAllowed viewer={viewer} podcastId={podcastId} />
    </Suspense>
  );
}

/** The gate's answer: the button for a role in `CATALYST_ADDERS`, else nothing (a failed read is nothing). */
export async function AddCatalystIfAllowed({ viewer, podcastId }: { viewer: PageViewerIdentity; podcastId: string }) {
  const role = await callService(podcastRole, { actor: { email: viewer.email, profileId: viewer.profileId }, podcastId })
    .then((r) => r.data)
    .catch(() => null);
  return role && (CATALYST_ADDERS as readonly string[]).includes(role) ? <AddCatalystButton /> : null;
}
