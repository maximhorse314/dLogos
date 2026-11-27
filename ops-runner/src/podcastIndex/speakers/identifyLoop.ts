// ops-runner/src/podcastIndex/speakers/identifyLoop.ts
// Spec §6.2 Step 5, as a durable queue worked by the index process (plan
// deviation 2). For one queued name on one show: web search, keep same-name
// results, pick by the episode's descriptor with a quoted headline phrase,
// create or find the profile through the app's mintPersonFromPick (X check,
// dedupe by handle, Wikidata id, exact name), then re-score each waiting row
// with that profile as its candidate. A created profile must still clear the
// link threshold, so one creation never links blindly.
import { identifyDailyCap, type PodcastIndexSettings } from "@/schemas/podcast-index";
import { log } from "../../log";
import type { CachedWebPerson } from "@/services/webPeopleSearch";
import { MAX_ATTEMPTS, nextUtcMidnight, retryAt } from "../jobs/backoff";
import type { SpendRepo, SpendRow } from "../spend/repo";
import { pickPerson, sameNamePeople } from "./identify";
import type { IdentifyGroupRow, IdentifyItem, IdentifyRepo, IdentifyRowUpdate } from "./identifyRepo";
import { llmCostUsd, type Generate } from "./llm";
import type { ResolverProfile } from "./profiles";
import { scoreProfile, type ScoredProfile } from "./score";
import { nameNorm } from "./text";

export interface WebSearchResult {
  people: CachedWebPerson[];
  query: string;
  provider: string;
  searchId: string | null;
}

export interface CreatedProfile {
  created: boolean;
  profile: ResolverProfile | null;
  existing_candidates?: ResolverProfile[];
}

export interface IdentifyDeps {
  repo: IdentifyRepo;
  getSettings: () => Promise<PodcastIndexSettings>;
  search(query: string): Promise<WebSearchResult>;
  generate: Generate;
  /** The pick as a person: minted from the search it came from (`searchId`), or the profiles that may already be them. */
  create(person: CachedWebPerson, from: { searchId: string | null; query: string; provider: string }): Promise<CreatedProfile>;
  spend: Pick<SpendRepo, "record" | "countToday">;
  now: () => Date;
}

export const IDENTIFY_CONCURRENCY = 2;
export const IDENTIFY_STUCK_MINUTES = 30;
const CREATION_OFF_WAIT_MS = 3_600_000;
const MAX_ERROR_CHARS = 300;
const NONE = new Set<string>();

/** The row scored with the identified profile as its only candidate, under the planner's rules. */
export function scoreIdentified(row: IdentifyGroupRow, profile: ResolverProfile): ScoredProfile {
  const norm = nameNorm(row.name);
  return scoreProfile(profile, {
    nameNorm: norm,
    spokenNorm: norm,
    fullName: true,
    descriptor: row.descriptor ?? "",
    credited: row.name_source === "title" || row.name_source === "description",
    showCategories: [],
    hostIds: NONE,
    nomineeIds: NONE,
    priorIds: NONE,
    identifiedIds: new Set([profile.id]),
    noteHandleIds: NONE,
    noteLinkIds: NONE,
    showAliasIds: NONE,
    globalAliasIds: NONE,
    publicExactCount: 0,
  });
}

async function applyToRows(
  repo: IdentifyRepo,
  rows: IdentifyGroupRow[],
  toUpdate: (row: IdentifyGroupRow) => IdentifyRowUpdate,
  reviewIdentity: unknown,
): Promise<void> {
  for (const row of rows) {
    if ((await repo.updateRow(toUpdate(row))) === "conflict") {
      await repo.updateRow({ id: row.id, profile_id: null, resolution: "needs_review", resolution_method: null, confidence: null, identity: reviewIdentity });
    }
  }
}

export async function runIdentifyItem(deps: IdentifyDeps, item: IdentifyItem): Promise<void> {
  const sp = (await deps.getSettings()).speakers;
  if (!sp?.enabled || !sp.creation.enabled) {
    return deps.repo.postpone(item, new Date(deps.now().getTime() + CREATION_OFF_WAIT_MS), "creation_disabled");
  }
  // One identification records a search row and a token row: count the searches.
  if ((await deps.spend.countToday(item.lane, "identify", "searches")) >= identifyDailyCap(sp, item.lane)) {
    return deps.repo.postpone(item, nextUtcMidnight(deps.now()), "cap_reached");
  }
  const record = (row: SpendRow) =>
    deps.spend.record(row).catch((err) => log.error("podcast-index: spend record failed", { name: item.name_norm, message: err instanceof Error ? err.message : String(err) }));

  try {
    const found = await deps.search(item.name);
    await record({ lane: item.lane, vendor: "web_search", operation: "identify", units: 1, unit: "searches", cost_usd: sp.creation.identifyCostUsd, episode_id: item.episode_id });
    const ctx = await deps.repo.context(item);
    const pick = await pickPerson(deps.generate, {
      name: item.name,
      descriptor: item.descriptor ?? "",
      showName: ctx.showName,
      episodeTitle: ctx.episodeTitle,
      people: sameNamePeople(found.people, item.name_norm),
    });
    if (pick.usage) {
      await record({ lane: item.lane, vendor: pick.usage.provider, operation: "identify", units: pick.usage.tokensIn + pick.usage.tokensOut, unit: "tokens", cost_usd: llmCostUsd([pick.usage], sp), episode_id: item.episode_id });
    }
    const rows = await deps.repo.groupRows(item.podcast_id, item.name_norm);

    if (!pick.person) {
      await applyToRows(deps.repo, rows, (row) => ({ id: row.id, profile_id: null, resolution: "not_found", resolution_method: null, confidence: null, identity: null }), null);
      await deps.repo.finish(item, { outcome: "not_found", profileId: null, identity: null });
      return;
    }

    const identity = { person: pick.person, query: found.query, provider: found.provider, search_id: found.searchId };
    const made = await deps.create(pick.person, { searchId: found.searchId, query: found.query, provider: found.provider });
    if (!made.profile) {
      const review = { ...identity, existing_profile_ids: (made.existing_candidates ?? []).map((p) => p.id) };
      await applyToRows(deps.repo, rows, (row) => ({ id: row.id, profile_id: null, resolution: "needs_review", resolution_method: null, confidence: null, identity: review }), review);
      await deps.repo.finish(item, { outcome: "needs_review", profileId: null, identity: review });
      return;
    }

    const profile = made.profile;
    const review = { ...identity, existing_profile_ids: [profile.id] };
    await applyToRows(
      deps.repo,
      rows,
      (row) => {
        const s = scoreIdentified(row, profile);
        return s.score >= sp.linkThreshold
          ? { id: row.id, profile_id: profile.id, resolution: "resolved", resolution_method: "web_search", confidence: s.score, identity }
          : { id: row.id, profile_id: null, resolution: "needs_review", resolution_method: null, confidence: null, identity: review };
      },
      review,
    );
    await deps.repo.finish(item, { outcome: "linked", profileId: profile.id, identity });
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, MAX_ERROR_CHARS);
    if (item.attempts >= MAX_ATTEMPTS) {
      log.warn("podcast-index: identification failed", { name: item.name_norm, attempts: item.attempts, error: message });
      await deps.repo.fail(item, message);
    } else {
      await deps.repo.retry(item, message, retryAt(item.attempts, deps.now()));
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function startIdentifyLoop(deps: IdentifyDeps & { tickMs?: number; reapEveryMs?: number }): { stop(graceMs?: number): Promise<void> } {
  const running = new Set<Promise<void>>();
  let stopped = false;
  const reap = () =>
    deps.repo
      .reapStuck(IDENTIFY_STUCK_MINUTES)
      .then((n) => {
        if (n > 0) log.warn("podcast-index: requeued stuck identifications", { count: n });
      })
      .catch((err) => log.warn("podcast-index: identify reap failed", { message: err instanceof Error ? err.message : String(err) }));
  void reap();
  const reapTimer = setInterval(() => void reap(), deps.reapEveryMs ?? 10 * 60_000);

  const loop = (async () => {
    while (!stopped) {
      try {
        const sp = (await deps.getSettings()).speakers;
        // Claiming only to postpone churns the queue: wait while creation is off.
        while (!stopped && sp?.enabled && sp.creation.enabled && running.size < IDENTIFY_CONCURRENCY) {
          const item = await deps.repo.claim();
          if (!item) break;
          const p: Promise<void> = runIdentifyItem(deps, item)
            .catch((err) => log.error("podcast-index: identification threw", { name: item.name_norm, message: err instanceof Error ? err.message : String(err) }))
            .finally(() => {
              running.delete(p);
            });
          running.add(p);
        }
      } catch (err) {
        log.error("podcast-index: identify pass failed", { message: err instanceof Error ? err.message : String(err) });
      }
      await sleep(deps.tickMs ?? 5_000);
    }
  })();

  return {
    async stop(graceMs = 20_000) {
      stopped = true;
      clearInterval(reapTimer);
      await loop;
      await Promise.race([Promise.all(Array.from(running)), sleep(graceMs)]);
    },
  };
}
