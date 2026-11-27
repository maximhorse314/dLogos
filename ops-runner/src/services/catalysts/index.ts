import type { Catalysts } from "@/schemas/seeding";
import { callService } from "@/lib/services/callService";
import { listResearchCatalysts } from "@/services/catalysts";
import { resolvePerson } from "@/services/profiles";
import { platformProfileId } from "@/services/seeding";
import { createCatalystResolverDeps } from "./db";
import { resolveCatalystCandidates } from "./resolve";
import type { CatalystRejection, CatalystResolverDeps } from "./types";

export * from "./types";
export { resolveCatalystCandidates, resolveExistingCatalyst, normalizeCandidateHandle, xNameMatches } from "./resolve";
export { createCatalystResolverDeps, findProfileByHandle, indexMadePerson } from "./db";

export interface GeneratedCatalystsContext {
  podcast_id?: string;
  profile_id?: string;
  x_handle?: string;
}

/** After any catalysts generation: keep only people resolution could verify. The admin seed may
 *  name the nominee by profile_id OR x_handle (its contract); a handle is resolved to the id once, here. */
export async function resolveGeneratedCatalysts(
  data: Catalysts,
  ctx: GeneratedCatalystsContext,
  deps: CatalystResolverDeps = createCatalystResolverDeps(),
): Promise<{ data: Catalysts; rejected: CatalystRejection[] }> {
  const nomineeProfileId = ctx.profile_id ?? (ctx.x_handle ? (await callService(resolvePerson, ctx.x_handle)).data?.id : undefined) ?? "";
  const existing =
    ctx.podcast_id && nomineeProfileId ? (await callService(listResearchCatalysts, { podcastId: ctx.podcast_id, nomineeProfileId })).data : [];
  const out = await resolveCatalystCandidates(deps, {
    candidates: data.catalysts,
    nomineeProfileId,
    existingCatalystProfileIds: existing.map((e) => e.catalyst_profile_id).filter((id): id is string => Boolean(id)),
    existingCatalystNames: existing.map((e) => e.name),
    platformProfileId: (await callService(platformProfileId, undefined)).data,
  });
  return { data: { catalysts: out.accepted.map((a) => a.item) }, rejected: out.rejected };
}
