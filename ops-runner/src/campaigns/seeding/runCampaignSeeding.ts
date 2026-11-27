// Orchestrates campaign-activate's AI seeding leg: for the nomination, speaker, and
// podcast pages, work out which sections are missing data and generate+write only
// those — direct to the DB, no admin-review queue. Runs entirely in-process (no
// HTTP hop), best-effort per section: a failed section is reported, never thrown,
// so one bad generation can't take the others down (product intent, see
// campaignActivate.ts's docstring: "we want as many things to succeed as possible").

import { promptRegistry, type PromptKey } from "@/constants/ai_prompt_registry";
import { generateStructured } from "../../services/structured";
import { runDebugGenerate } from "../../services/structured/debugGenerate";
import { postGenerate } from "../../services/structured/postGenerate";
import { validateOperations } from "../../services/writes/validate";
import { executeOperation } from "../../services/writes/execute";
import { callService } from "@/lib/services/callService";
import { getSeedingGuardrails } from "@/services/appConfig";
import { hydrateVariables, normalizeHandle } from "./hydrateVariables";
import { getCampaignSeedSection } from "./sections";
import {
  missingNominationSections,
  missingPodcastSections,
  missingSpeakerSections,
  NOMINATION_SECTION_IDS,
  PODCAST_SECTION_IDS,
  SPEAKER_SECTION_IDS,
} from "@/services/seeding";
import { log } from "../../log";
import { errorMessage } from "../../errorMessage";

export interface SeedSectionResult {
  sectionId: string;
  /**
   * `no_content` = generation succeeded but returned nothing to write (e.g. the
   * model answered `{items: []}`), so the section is still empty on the page.
   * It is deliberately NOT `seeded`: reporting an empty generation as seeded made
   * the Slack/Airtable report claim "5 seeded" for a nomination whose page showed
   * almost nothing, which is exactly the silent-success this codebase forbids.
   * It is not `failed` either — nothing broke, there was just nothing to say.
   */
  status: "already_seeded" | "seeded" | "no_content" | "failed";
  error?: string;
}
export interface SeedPageResult {
  page: "podcast" | "nomination" | "speaker";
  sections: SeedSectionResult[];
}
export interface CampaignSeedingReport {
  /** True when admin-management is disabled in this environment — no seeding was attempted. */
  disabled: boolean;
  pages: SeedPageResult[];
}

/** "Has data on the page" — the only thing this is claiming. Both `no_content` and
 *  `failed` mean the section is still empty, so neither counts; an allow-list (rather
 *  than `!== "failed"`) also means a future status can't silently start counting as
 *  done. Single source for the Slack report, the Airtable status write-back, and the
 *  Lifecycle field — all three must agree on what "seeded" means. */
export function isSectionSeeded(section: SeedSectionResult): boolean {
  return section.status === "seeded" || section.status === "already_seeded";
}

/** A page counts as fully seeded only when EVERY tracked section has data. */
export function isPageFullySeeded(page: SeedPageResult): boolean {
  return page.sections.every(isSectionSeeded);
}

export interface RunCampaignSeedingInput {
  podcastId: string;
  /** Guest X handle, any casing/prefix — normalized once here. */
  xHandle: string;
  profileId: string;
  attributionId: string;
  /** Brand-new nomination_signatures row created this activation — skip the
   *  missing-data check and seed all 5 nomination sections directly. */
  isNewNomination: boolean;
  /**
   * RAW Airtable NOMINATIONS fields. OPTIONAL — absent is normal (the admin path has
   * no Airtable record) and the prompts state the section may be empty.
   *
   * Raw, not pre-composed: the research block is selected PER SECTION
   * (campaignContext.FIELDS_BY_PROMPT), so a single formatted string cannot serve
   * catalysts and updates alike.
   */
  campaignFields?: Record<string, unknown>;
  /**
   * Which catalyst kinds to ask the model for — see hydrateVariables.ts's
   * {{catalyst_kind_instruction}}. Defaults to ["person"] (people-only) when
   * omitted, so existing behavior is unchanged until a caller explicitly asks
   * for orgs.
   */
  catalystKinds?: ("person" | "org")[];
}

/** update-action sections' formatRows returns one row shaped `{id, ...columns}` —
 *  split it into the update op's `values` (columns only) + `match` (the id), since
 *  `id` itself isn't an updatable column. */
function buildUpdateOp(table: string, row: Record<string, unknown>) {
  const { id, ...values } = row;
  return { table, action: "update" as const, values, match: { id } };
}

/** Same `{id, ...rest}` split as buildUpdateOp, but `rest` is a JSONB patch
 *  shallow-merged into the target column (podcasts.page_config) rather than a set
 *  of columns — so sibling keys written by other sections survive. */
function buildMergeOp(table: string, row: Record<string, unknown>) {
  const { id, ...patch } = row;
  return { table, action: "merge" as const, patch, match: { id } };
}

export async function generateSection(
  promptKey: PromptKey,
  variables: Record<string, string> | null,
  debug: boolean,
  ctx: { podcast_id?: string; profile_id?: string; x_handle: string; attribution_id: string },
): Promise<{ result?: unknown; error?: string }> {
  // Debug fixtures name fake people; resolving them would spend X lookups on nobody.
  if (debug) return runDebugGenerate(promptKey);
  const out = await generateStructured({
    schema: promptRegistry[promptKey].outputSchema,
    promptKey,
    variables: variables as Record<string, string>,
  });
  const post = await postGenerate(promptKey, out.data, ctx);
  return { result: post.data };
}

async function seedOneSection(
  sectionId: string,
  ctx: {
    podcast_id?: string;
    profile_id?: string;
    x_handle: string;
    attribution_id: string;
    campaign_fields?: Record<string, unknown>;
    /** Threaded to hydrateVariables' {{catalyst_kind_instruction}} — see
     *  RunCampaignSeedingInput.catalystKinds. */
    catalyst_kinds?: ("person" | "org")[];
  },
  debug: boolean,
): Promise<SeedSectionResult> {
  const section = getCampaignSeedSection(sectionId);
  if (!section) return { sectionId, status: "failed", error: `unknown section id: ${sectionId}` };
  try {
    const variables = debug ? null : await hydrateVariables(section.promptKey, ctx);
    const generated = await generateSection(section.promptKey, variables, debug, ctx);
    if (generated.error) return { sectionId, status: "failed", error: generated.error };
    const rows = section.formatRows(generated.result, ctx);
    // Generation worked but produced nothing writable — report it honestly rather
    // than as a successful seed (see SeedSectionResult.status).
    if (rows.length === 0) return { sectionId, status: "no_content" };
    if (section.action === "service") {
      await section.write!(rows, ctx);
      return { sectionId, status: "seeded" };
    }

    // `update` maps over EVERY row rather than taking rows[0]: a per-episode section
    // classifies a batch and emits one addressable UPDATE per episode. Single-row
    // update sections are unaffected — they return exactly one row, so this is the
    // same op they produced before. `merge` stays single-row: it shallow-merges one
    // JSONB patch into one row's page_config, and every merge section is a
    // whole-page-config writer by construction.
    const ops =
      section.action === "insert"
        ? [{ table: section.table, action: "insert" as const, rows }]
        : section.action === "upsert"
          ? [{ table: section.table, action: "upsert" as const, rows, onConflict: section.onConflict, ignoreDuplicates: section.ignoreDuplicates }]
          : section.action === "merge"
            ? [buildMergeOp(section.table, rows[0])]
            : rows.map((row) => buildUpdateOp(section.table, row));

    const validated = validateOperations(ops);
    if (!validated.ok) {
      return { sectionId, status: "failed", error: validated.issues.map((i) => i.error).join("; ") };
    }
    const results = await Promise.all(validated.operations.map(executeOperation));
    const failed = results.find((r) => r.error);
    if (failed) return { sectionId, status: "failed", error: failed.error };

    return { sectionId, status: "seeded" };
  } catch (err) {
    return { sectionId, status: "failed", error: errorMessage(err) };
  }
}

async function seedPage(
  page: SeedPageResult["page"],
  sectionIds: string[],
  ctx: {
    podcast_id?: string;
    profile_id?: string;
    x_handle: string;
    attribution_id: string;
    campaign_fields?: Record<string, unknown>;
    catalyst_kinds?: ("person" | "org")[];
  },
  alreadySeeded: string[],
  debug: boolean,
): Promise<SeedPageResult> {
  const toSeed = sectionIds.filter((id) => !alreadySeeded.includes(id));
  const seeded = await Promise.all(toSeed.map((id) => seedOneSection(id, ctx, debug)));
  const skipped = alreadySeeded.map((id) => ({ sectionId: id, status: "already_seeded" as const }));
  return { page, sections: [...seeded, ...skipped] };
}

export type SeedScope = "podcast" | "nomination" | "speaker";

export const SECTION_IDS_BY_SCOPE: Record<SeedScope, readonly string[]> = {
  podcast: PODCAST_SECTION_IDS,
  nomination: NOMINATION_SECTION_IDS,
  speaker: SPEAKER_SECTION_IDS,
};

export interface RunScopedSeedingInput {
  /** Which page scopes to seed. Order of the returned pages follows this list. */
  scopes: readonly SeedScope[];
  /** Required for the podcast and nomination scopes. */
  podcastId?: string;
  /** Required for the nomination and speaker scopes. */
  profileId?: string;
  /** Guest handle, any casing/prefix. "" / absent means the nominee has no X account. */
  xHandle?: string;
  attributionId: string;
  /**
   * Restrict to these section ids.
   *
   * OMITTED  → seed every section the missing-data check reports as absent. This is the
   *            campaign-activate behavior: fill the gaps, touch nothing that has data.
   * PROVIDED → seed exactly these, BYPASSING the missing-check. An explicit list is a
   *            backfill instruction, not a discovery request — it is how an already
   *            categorised podcast gets tags, which the missing-check deliberately
   *            refuses to trigger on its own (it would overwrite hand-picked categories
   *            on every activation). Ids outside the requested scopes are ignored.
   */
  sections?: readonly string[];
  /** Brand-new nomination: skip the nomination missing-check and seed all of its sections. */
  isNewNomination?: boolean;
  /** Campaign-activate only — raw Airtable NOMINATIONS fields for prompt hydration. */
  campaignFields?: Record<string, unknown>;
  /** Campaign-activate only — which catalyst kinds to request. Same union as
   *  RunCampaignSeedingInput.catalystKinds; hydrateVariables narrows on it. */
  catalystKinds?: ("person" | "org")[];
}

/**
 * The shared seeding orchestrator: resolve contexts, decide which sections to seed per
 * scope, seed them. Both entry points go through here — campaign-activate (all three
 * scopes, gap-filling) and the request-driven POST /seeding/ensure (any subset, and
 * optionally an explicit section list).
 *
 * BOTH app_configs guardrails are enforced HERE rather than at the HTTP edge, which is
 * why callers must wrap this and not /ai/generate: that route only defaults `debug` and
 * does NOT check admin_management_disabled (only /admin/write does), so a caller wired
 * straight to it would spend LLM tokens with the kill-switch on and only fail at the
 * write.
 */
export async function runScopedSeeding(input: RunScopedSeedingInput): Promise<CampaignSeedingReport> {
  const { data: guardrails } = await callService(getSeedingGuardrails, undefined);
  if (guardrails.adminManagementDisabled) {
    log.info("seeding: admin_management_disabled, skipping", { podcastId: input.podcastId, profileId: input.profileId });
    return { disabled: true, pages: [] };
  }

  // Nomination/speaker/podcast are all keyed by the nominee's profile id, which is
  // always present (nomination_signatures.nominee_profile_id, populated for both
  // handled and X-less nominees). x_handle is carried ONLY for prompt hydration
  // (SeedContext) — never as an identity key and never written: SeedWriteCtx has
  // no x_handle, and the DB triggers derive the handle columns from the profile.
  // "" here means "this nominee has no X account".
  const xHandle = (input.xHandle ?? "").trim() ? normalizeHandle(input.xHandle as string) : "";
  const campaign_fields = input.campaignFields;
  const explicit = input.sections ? new Set(input.sections) : null;

  const ctxFor = (scope: SeedScope) => {
    switch (scope) {
      case "nomination":
        return {
          podcast_id: input.podcastId,
          profile_id: input.profileId,
          x_handle: xHandle,
          attribution_id: input.attributionId,
          campaign_fields,
          catalyst_kinds: input.catalystKinds,
        };
      case "speaker":
        return { profile_id: input.profileId, x_handle: xHandle, attribution_id: input.attributionId, campaign_fields };
      case "podcast":
        return { podcast_id: input.podcastId, x_handle: "", attribution_id: input.attributionId };
    }
  };

  // Which sections to seed for a scope. An explicit list wins over the missing-check
  // entirely; otherwise ask the DB what is absent.
  async function targetsFor(scope: SeedScope): Promise<{ toSeed: string[]; alreadySeeded: string[] }> {
    const all = SECTION_IDS_BY_SCOPE[scope];
    if (explicit) {
      const toSeed = all.filter((id) => explicit.has(id));
      // Nothing is reported as already_seeded here: the caller asked for these
      // specifically, so "you already have data" is not the answer they wanted.
      return { toSeed, alreadySeeded: [] };
    }
    let missing: string[];
    if (scope === "nomination") {
      missing = input.isNewNomination
        ? [...NOMINATION_SECTION_IDS]
        : (await callService(missingNominationSections, { podcastId: input.podcastId as string, profileId: input.profileId as string })).data;
    } else if (scope === "speaker") {
      missing = (await callService(missingSpeakerSections, { profileId: input.profileId as string })).data;
    } else {
      missing = (await callService(missingPodcastSections, { podcastId: input.podcastId as string })).data;
    }
    return { toSeed: missing, alreadySeeded: all.filter((id) => !missing.includes(id)) };
  }

  const pages = await Promise.all(
    input.scopes.map(async (scope) => {
      const { toSeed, alreadySeeded } = await targetsFor(scope);
      return seedPage(scope, toSeed, ctxFor(scope), alreadySeeded, guardrails.opsRunnerSeedingDebug);
    }),
  );

  return { disabled: false, pages };
}

/**
 * Campaign-activate's seeding leg: all three scopes, gap-filling. A thin wrapper over
 * runScopedSeeding so this path's behavior is unchanged — same scopes, same
 * missing-checks, same report.
 *
 * The scope order is kept as (podcast, nomination, speaker) to match what this function
 * returned before the refactor. Nothing depends on it: every consumer resolves pages by
 * NAME (`report.pages.find(p => p.page === …)` in seedingReport.ts and
 * writeSeedingStatusToAirtable.ts), so a reordering would be invisible rather than
 * silently wrong. Preserved anyway so a diff of the Slack output is empty.
 */
export async function runCampaignSeeding(input: RunCampaignSeedingInput): Promise<CampaignSeedingReport> {
  return runScopedSeeding({
    scopes: ["podcast", "nomination", "speaker"],
    podcastId: input.podcastId,
    profileId: input.profileId,
    xHandle: input.xHandle,
    attributionId: input.attributionId,
    isNewNomination: input.isNewNomination,
    campaignFields: input.campaignFields,
    catalystKinds: input.catalystKinds,
  });
}
