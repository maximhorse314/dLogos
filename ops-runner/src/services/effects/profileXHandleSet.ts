import type { EffectPayload } from "@/constants/effect_registry";
import { callService } from "@/lib/services/callService";
import { enrichProfileFromX, type XEnrichDeps, type XEnrichOutcome } from "@/services/profiles";
import { storeXPhoto } from "@/services/profilePhotoService";
import { getProfile } from "@/services/xProfiles";
import { log } from "../../log";
import type { JobOutcome } from "../../queue/defineBackgroundJob";
import { externalSendsEnabled } from "./externalSends";

/**
 * `profile.xHandleSet`: a profile took an X handle; fill it from X (`profiles.enrichProfileFromX`,
 * over `services/xProfiles`' Apify scrape). The X call is external: with external sends off the
 * profile is left as the trigger set it (node type `fan`) and the job records `skipped`.
 */
export interface ProfileXHandleSetDeps {
  externalSends: () => Promise<boolean>;
  enrich: (profileId: string, deps: XEnrichDeps) => Promise<XEnrichOutcome>;
  x: XEnrichDeps;
}

const defaultDeps = (): ProfileXHandleSetDeps => ({
  externalSends: () => externalSendsEnabled(),
  enrich: async (profileId, deps) => (await callService(enrichProfileFromX, { profileId, deps })).data,
  x: { lookUp: getProfile, storePhoto: (url) => storeXPhoto(url) },
});

export async function runProfileXHandleSet(payload: EffectPayload<"profile.xHandleSet">, deps: ProfileXHandleSetDeps = defaultDeps()): Promise<JobOutcome> {
  const send = await deps.externalSends();
  const outcome = await deps.enrich(payload.profileId, send ? deps.x : { ...deps.x, lookUp: null });
  if (outcome.status === "skipped") log.info("effect profile.xHandleSet: X lookup skipped (external sends off)", { profileId: payload.profileId });
  return { result: { profileId: payload.profileId, ...outcome } };
}
