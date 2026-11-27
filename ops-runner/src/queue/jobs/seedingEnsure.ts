import { defineBackgroundJob } from "../defineBackgroundJob";
import {
  runScopedSeeding,
  SECTION_IDS_BY_SCOPE,
  type CampaignSeedingReport,
  type SeedScope,
} from "../../campaigns/seeding/runCampaignSeeding";
import { callService } from "@/lib/services/callService";
import { platformProfileId } from "@/services/seeding";

export const SEEDING_ENSURE_TYPE = "seeding-ensure";

const SCOPES: readonly SeedScope[] = ["podcast", "nomination", "speaker"];

export interface SeedingEnsureBody {
  /** Which page scopes to seed. Defaults to every scope the ids allow. */
  scopes?: SeedScope[];
  podcast_id?: string;
  profile_id?: string;
  /** Guest handle, any casing/prefix. Optional — an X-less nominee has none. */
  x_handle?: string;
  /**
   * Restrict to these section ids. Omitted = seed whatever the missing-data check says
   * is absent. Provided = seed exactly these regardless of whether they already have
   * data, which is how a backfill (e.g. adding tags to already-categorised pages) is
   * requested. See RunScopedSeedingInput.sections.
   */
  sections?: string[];
  /**
   * Attribution for the rows written. Defaults to the platform profile (@dlogosxyz),
   * the same author campaign-activate's seeding uses — never a caller-supplied id, so an
   * unauthenticated upstream cannot attribute content to a real person.
   */
  attribution_id?: string;
}

interface SeedingEnsurePayload extends SeedingEnsureBody {
  jobId: string;
}

/** Which scopes a given set of ids can actually serve. podcast needs a podcast_id;
 *  speaker needs a profile_id; nomination needs both. */
export function resolvableScopes(body: { podcast_id?: string; profile_id?: string }): SeedScope[] {
  const out: SeedScope[] = [];
  if (body.podcast_id) out.push("podcast");
  if (body.podcast_id && body.profile_id) out.push("nomination");
  if (body.profile_id) out.push("speaker");
  return out;
}

/**
 * Validate a request without touching the DB, so the route can 400 with something
 * actionable instead of failing deep inside a job. Returns an error STRING (not a
 * throw) because the caller turns it into the API envelope's `error`.
 */
export function validateSeedingEnsure(body: SeedingEnsureBody): { scopes: SeedScope[] } | { error: string } {
  if (!body.podcast_id && !body.profile_id) {
    return { error: "podcast_id or profile_id is required" };
  }
  const available = resolvableScopes(body);
  const requested = body.scopes?.length ? body.scopes : available;

  const unknown = requested.filter((s) => !SCOPES.includes(s));
  if (unknown.length > 0) {
    return { error: `unknown scope(s): ${unknown.join(", ")}` };
  }

  // Fail rather than silently dropping a scope the caller explicitly asked for — a
  // request for "nomination" with no profile_id is a bug upstream, and quietly seeding
  // only the podcast would look like success.
  const unsatisfiable = requested.filter((s) => !available.includes(s));
  if (unsatisfiable.length > 0) {
    return {
      error: `scope(s) ${unsatisfiable.join(", ")} need ids that were not supplied (podcast requires podcast_id, speaker requires profile_id, nomination requires both)`,
    };
  }
  if (requested.length === 0) return { error: "no scope could be resolved from the supplied ids" };

  // An explicit section list that matches nothing in the requested scopes would run a
  // job that does nothing and report success.
  if (body.sections) {
    const valid = new Set(requested.flatMap((s) => SECTION_IDS_BY_SCOPE[s]));
    const matched = body.sections.filter((id) => valid.has(id));
    if (matched.length === 0) {
      return { error: `none of the requested sections exist in scope(s) ${requested.join(", ")}` };
    }
  }

  return { scopes: requested };
}

/**
 * Request-driven "make sure this page is seeded" — the generalized counterpart to
 * campaign-activate's seeding leg, for callers that are not activating a campaign:
 * a page-view discovering it has no topics, or an admin backfilling a section.
 *
 * It deliberately wraps runScopedSeeding rather than calling /ai/generate, so BOTH
 * app_configs guardrails apply: /ai/generate only defaults `debug` and does not enforce
 * admin_management_disabled, so going straight there would burn LLM tokens with the
 * kill-switch on and fail only at the write.
 */
export async function runSeedingEnsure(body: SeedingEnsureBody): Promise<CampaignSeedingReport> {
  const validated = validateSeedingEnsure(body);
  if ("error" in validated) throw new Error(validated.error);

  return runScopedSeeding({
    scopes: validated.scopes,
    podcastId: body.podcast_id,
    profileId: body.profile_id,
    xHandle: body.x_handle,
    // Attribution is resolved HERE, never taken from the request body unless explicitly
    // supplied by a trusted admin caller.
    attributionId: body.attribution_id ?? ((await callService(platformProfileId, undefined)).data),
    sections: body.sections,
  });
}

export const seedingEnsureJob = defineBackgroundJob<SeedingEnsureBody, SeedingEnsurePayload>({
  type: SEEDING_ENSURE_TYPE,
  // Deliberately low: each section is an LLM call, and this endpoint can be triggered by
  // page views, so a burst of visitors must not fan out into dozens of concurrent
  // generations. The dedupe key (see the route) already collapses repeats for one target.
  concurrency: 2,
  work: async (payload) => {
    const validated = validateSeedingEnsure(payload);
    if ("error" in validated) return { error: validated.error };
    const result = await runSeedingEnsure(payload);
    return { result };
  },
});
