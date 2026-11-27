// The on-demand research run for one nomination. Spec §4.4.

import { CATALYST_MIN_TAGGABLE, type CatalystResearchStatus } from "@/constants/catalystResearch";
import { CatalystsSchema, type Catalysts } from "@/schemas/seeding";
import { callService } from "@/lib/services/callService";
import { getSeedingGuardrails } from "@/services/appConfig";
import { addCatalysts, draftOfItem, finishCatalystResearch, linkCatalystProfile, listResearchCatalysts, type CatalystDraft, type ResearchCatalystRow as ExistingCatalyst } from "@/services/catalysts";
import { resolvePerson, type PersonRow } from "@/services/profiles";
import { platformProfileId } from "@/services/seeding";
import { generateStructured } from "../structured";
import { hydrateVariables } from "../../campaigns/seeding/hydrateVariables";
import { createCatalystResolverDeps } from "./db";
import { normalizeCandidateHandle, resolveCatalystCandidates, resolveExistingCatalyst } from "./resolve";
import type { CatalystRejection, CatalystResolverDeps } from "./types";
import { errorMessage } from "../../errorMessage";

export interface ResearchReport {
  status: CatalystResearchStatus;
  found: number;
  rejected: CatalystRejection[];
  searches: number | null;
  error?: string;
}

export interface ResearchDeps {
  guardrails(): Promise<{ adminManagementDisabled: boolean; opsRunnerSeedingDebug: boolean }>;
  loadCatalysts(podcastId: string, nomineeProfileId: string): Promise<ExistingCatalyst[]>;
  /** false when the link would duplicate a person already linked on this nomination. */
  linkCatalyst(row: ExistingCatalyst, profile: PersonRow): Promise<boolean>;
  generate(podcastId: string, nomineeProfileId: string): Promise<{ data: Catalysts; searches: number | null }>;
  /** `addCatalysts` (services/catalysts): how many became the nomination's rows (new, or adopted). */
  addCatalysts(podcastId: string, nomineeProfileId: string, drafts: CatalystDraft[]): Promise<number>;
  finalize(podcastId: string, nomineeProfileId: string, report: ResearchReport): Promise<void>;
  platformProfileId(): Promise<string>;
  resolver: CatalystResolverDeps;
}

function existingRowHandle(row: ExistingCatalyst): string | null {
  const urls = [
    ...(Array.isArray(row.social_links) ? row.social_links.map((l) => l?.url ?? "") : []),
    row.social_url ?? "",
  ].filter(Boolean);
  for (const u of urls) {
    const h = normalizeCandidateHandle(u);
    if (h) return h;
  }
  return null;
}

/** What the model is told about this nomination. People AND organizations: the
 *  grounded notes are mostly outlets and institutions, and a people-only format step
 *  threw them away, leaving two or three names a run. */
export function researchSeedContext(podcastId: string, nomineeProfileId: string, xHandle: string) {
  return {
    podcast_id: podcastId,
    profile_id: nomineeProfileId,
    x_handle: xHandle,
    catalyst_kinds: ["person", "org"] as ("person" | "org")[],
  };
}

async function research(podcastId: string, nomineeProfileId: string, deps: ResearchDeps): Promise<ResearchReport> {
  const g = await deps.guardrails();
  if (g.adminManagementDisabled || g.opsRunnerSeedingDebug) {
    return { status: "skipped", found: 0, rejected: [], searches: null, error: g.adminManagementDisabled ? "admin_management_disabled" : "seeding_debug" };
  }

  const rows = await deps.loadCatalysts(podcastId, nomineeProfileId);
  let taggable = rows.filter((r) => r.catalyst_profile_id && r.linked_x_handle).length;
  let found = 0;
  const rejected: CatalystRejection[] = [];
  const linkedIds = new Set(rows.map((r) => r.catalyst_profile_id).filter((id): id is string => Boolean(id)));

  // 1. Link rows that already name someone (no Gemini), in the page's own order.
  const unlinked = rows
    .filter((r) => !r.catalyst_profile_id)
    .map((r) => ({ row: r, handle: existingRowHandle(r) }))
    .filter((u): u is { row: ExistingCatalyst; handle: string } => u.handle !== null)
    .sort((a, b) => (a.row.display_order ?? Number.MAX_SAFE_INTEGER) - (b.row.display_order ?? Number.MAX_SAFE_INTEGER));

  const link = async (row: ExistingCatalyst, p: PersonRow): Promise<boolean> => {
    if (p.id === nomineeProfileId || linkedIds.has(p.id)) return false;
    if (!(await deps.linkCatalyst(row, p))) return false;
    linkedIds.add(p.id);
    if (p.x_handle) {
      taggable++;
      found++;
    }
    return true;
  };

  // 1a. Everyone our database already knows costs nothing: link them all.
  const needLookup: typeof unlinked = [];
  for (const u of unlinked) {
    const known = await deps.resolver.findProfileByHandle(`@${u.handle}`);
    if (known) await link(u.row, known);
    else needLookup.push(u);
  }
  // 1b. A paid X lookup only while still short of the target.
  for (const u of needLookup) {
    if (taggable >= CATALYST_MIN_TAGGABLE) break;
    const r = await resolveExistingCatalyst(deps.resolver, { name: u.row.name, handle: u.handle });
    if ("reason" in r) {
      rejected.push({ name: u.row.name, handle: u.handle, reason: r.reason });
      continue;
    }
    await link(u.row, r);
  }
  if (taggable >= CATALYST_MIN_TAGGABLE) return { status: "done", found, rejected, searches: null };

  // 2. Find new people.
  const generated = await deps.generate(podcastId, nomineeProfileId);
  const fresh = await deps.loadCatalysts(podcastId, nomineeProfileId);
  const platform = await deps.platformProfileId();
  const out = await resolveCatalystCandidates(deps.resolver, {
    candidates: generated.data.catalysts,
    nomineeProfileId,
    existingCatalystProfileIds: fresh.map((r) => r.catalyst_profile_id).filter((id): id is string => Boolean(id)),
    existingCatalystNames: fresh.map((r) => r.name),
    platformProfileId: platform,
  });
  rejected.push(...out.rejected);

  let added = 0;
  if (out.accepted.length > 0) {
    const nextOrder = Math.max(-1, ...fresh.map((r) => r.display_order ?? -1)) + 1;
    added = await deps.addCatalysts(
      podcastId,
      nomineeProfileId,
      out.accepted.map((a, i) => draftOfItem(a.item, { displayOrder: nextOrder + i, createdBy: platform, xHandle: a.profile.x_handle })),
    );
    found += added;
  }

  // An outage is not an answer: while the nomination is still short of taggable
  // catalysts, any lookup the outage blocked means retry in hours, not in 30 days.
  const taggableAfter = taggable + added;
  if (taggableAfter < CATALYST_MIN_TAGGABLE && rejected.some((r) => r.reason === "lookup_unavailable")) {
    return { status: "failed", found, rejected, searches: generated.searches, error: "x_lookup_unavailable" };
  }
  return { status: "done", found, rejected, searches: generated.searches };
}

export async function runCatalystResearch(
  podcastId: string,
  nomineeProfileId: string,
  deps: ResearchDeps = createResearchDeps(),
): Promise<ResearchReport> {
  let report: ResearchReport;
  try {
    report = await research(podcastId, nomineeProfileId, deps);
  } catch (err) {
    report = { status: "failed", found: 0, rejected: [], searches: null, error: errorMessage(err) };
  }
  await deps.finalize(podcastId, nomineeProfileId, report);
  return report;
}

const pairOf = (podcastId: string, nomineeProfileId: string) => ({ podcastId, nomineeProfileId });

export function createResearchDeps(): ResearchDeps {
  return {
    guardrails: async () => (await callService(getSeedingGuardrails, undefined)).data,
    loadCatalysts: async (podcastId, nomineeProfileId) => (await callService(listResearchCatalysts, pairOf(podcastId, nomineeProfileId))).data,
    linkCatalyst: async (row, profile) =>
      (await callService(linkCatalystProfile, { catalystId: row.id, profileId: profile.id, imageUrl: profile.image_url })).data,
    async generate(podcastId, nomineeProfileId) {
      const { data: nominee } = await callService(resolvePerson, nomineeProfileId);
      const variables = await hydrateVariables(
        "nomination.catalysts",
        researchSeedContext(podcastId, nomineeProfileId, nominee?.x_handle ?? ""),
      );
      const out = await generateStructured({ schema: CatalystsSchema, promptKey: "nomination.catalysts", variables });
      // generateStructured infers the schema's INPUT type (defaults optional); parse for the output type.
      return { data: CatalystsSchema.parse(out.data), searches: out.stats.searches ?? null };
    },
    async addCatalysts(podcastId, nomineeProfileId, drafts) {
      const added = (await callService(addCatalysts, { podcastId, nomineeProfileId, drafts })).data;
      return added.filter((a) => a.status === "created" || a.status === "linked").length;
    },
    async finalize(podcastId, nomineeProfileId, report) {
      await callService(finishCatalystResearch, { ...pairOf(podcastId, nomineeProfileId), outcome: report });
    },
    platformProfileId: async () => (await callService(platformProfileId, undefined)).data,
    resolver: createCatalystResolverDeps(),
  };
}
