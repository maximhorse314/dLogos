import type { Db } from "@/db/client";
import { AppError, isAppError, logEvent } from "@/lib/errors";
import { isDemoMode } from "@/mocks/demo/flags";
import { demoLaneBatch } from "@/mocks/demo/boundaries/spinResearch";
import { spinCards, spinShows, spinSpeakers } from "@/lib/spin/data";
import { LANE_LABEL, type SpinLane } from "@/lib/spin/research/lanes";
import { indexPerson, searchSpeakers } from "@/services/search";
import { mintPersonByName } from "@/services/webPeopleSearch";
import { personName } from "@/services/profiles/identity";
import { renderableImage } from "@/lib/images/renderable";
import { runLaneBatch, type PoolSnapshot } from "./research/generate";
import type { PeopleLookup, ProfileCandidate } from "./research/people";
import { appendSpinPool, readSpinPool } from "./store";

/**
 * Spin's admin top-up (docs/routes/spin.md): new pairings written by the SAME research prompt that built the
 * committed pool, saved to the `spin_generated_pool` app_configs row (`store.ts`, compare-and-swap, so lanes running
 * at once merge). One call is one ROUND: up to three lanes researched in parallel, about three minutes. The Admin Hub
 * runs rounds until about a hundred pairings have landed; one round per call because the browser sends Server Actions
 * one at a time.
 *
 * Research runs on Claude with web search (ANTHROPIC_API_KEY). People are matched to THIS database's profiles
 * through the search service; a person with no profile is dropped, or minted from the web when
 * SPIN_CREATE_SPEAKERS=1 (`webPeopleSearch` `mintPersonByName`). No HTTP to our own routes or to
 * production (service map X8). Demo mode runs `demoLaneBatch` instead and reaches no outside host.
 */

export const SPIN_ROUND_MAX_LANES = 3;
/** People researched per lane. A 10-person lane runs about 3 minutes, inside the function's 300 s ceiling. */
export const SPIN_PEOPLE_PER_LANE = 10;

/** Why a lane failed (its result says it; the round itself fails only when nothing can run: `spin_not_configured`). */
export type SpinLaneErrorCode = "out_of_credit" | "research_failed" | "store_failed" | "generate_failed";

export interface SpinLaneResult {
  lane: SpinLane;
  added: number;
  /** People the research found who did not become a card (no dLogos page, already paired, unsourced). */
  dropped: number;
  /** Null when the lane ran; `out_of_credit` means every later lane would fail the same way. */
  error: SpinLaneErrorCode | null;
  message: string;
}

export interface SpinRound {
  lanes: SpinLaneResult[];
  added: number;
  /** Generated pairings stored after this round; null when no lane could read the store. */
  storedTotal: number | null;
}

const OUT_OF_CREDIT_MESSAGE = "Generation is paused: the research account is out of credit.";

function laneFailure(lane: SpinLane, e: unknown): SpinLaneResult {
  const label = LANE_LABEL[lane];
  if (isAppError(e) && e.code === "spin_out_of_credit") {
    logEvent("error", "[spin-generate] research account out of credit");
    return { lane, added: 0, dropped: 0, error: "out_of_credit", message: OUT_OF_CREDIT_MESSAGE };
  }
  const error: SpinLaneErrorCode = isAppError(e) && e.code === "spin_research_failed" ? "research_failed" : isAppError(e) && e.code === "conflict" ? "store_failed" : "generate_failed";
  logEvent("error", "[spin-generate] lane failed", { lane, error, reason: e instanceof Error ? e.message : String(e) });
  return { lane, added: 0, dropped: 0, error, message: `Couldn't generate ${label} pairings. Try that lane again.` };
}

/** The research's people lookups, over the services (this database's profiles; minting from the web). */
function peopleLookup(db: Db): PeopleLookup {
  const candidate = (p: { id: string; slug?: string | null; first_name?: string | null; last_name?: string | null; x_handle?: string | null; image_url?: string | null; x_follower_count?: number | null }): ProfileCandidate => ({
    id: p.id,
    slug: p.slug ?? null,
    name: personName(p.first_name, p.last_name),
    xHandle: p.x_handle ?? null,
    imageUrl: renderableImage(p.image_url, "person"),
    followers: p.x_follower_count ?? 0,
  });
  return {
    searchPeople: async (name) => (await searchSpeakers(db, { name, limit: 10 })).profiles.map(candidate),
    mintFromWeb: async (name) => {
      try {
        const minted = await mintPersonByName(db, { name, surface: "spin_research" });
        const profile = minted.create.profile;
        // A created person is indexed for search here: generation runs off any request path.
        if (profile && minted.create.created) await indexPerson(profile);
        if (profile) return { status: minted.create.created ? "created" : "existing", profile: candidate(profile), searchedName: minted.person.name };
        return { status: "needs_review", matches: (minted.create.existing_candidates ?? []).map((m) => m.slug ?? "?") };
      } catch (e) {
        if (isAppError(e) && (e.code === "no_web_results" || e.code === "unknown_person_key")) return { status: "no_results" };
        throw e;
      }
    },
  };
}

async function runLane(db: Db, lane: SpinLane, apiKey: string): Promise<{ result: SpinLaneResult; stored: number | null }> {
  try {
    const stored = await readSpinPool(db);
    const pool: PoolSnapshot = {
      speakers: [...spinSpeakers, ...stored.speakers.filter((s) => !spinSpeakers.some((b) => b.key === s.key))],
      shows: spinShows,
      cards: [...spinCards, ...stored.cards],
    };
    const batch = isDemoMode()
      ? await demoLaneBatch(pool, lane, SPIN_PEOPLE_PER_LANE)
      : await runLaneBatch({ apiKey, lookup: peopleLookup(db), today: new Date().toISOString().slice(0, 10) }, pool, lane, SPIN_PEOPLE_PER_LANE);
    const saved = batch.cards.length > 0 ? await appendSpinPool(db, batch) : stored;
    const added = batch.cards.length;
    const label = LANE_LABEL[lane];
    const message = added > 0 ? `Added ${added} ${label} pairing${added === 1 ? "" : "s"}.` : `No new ${label} pairings this time.`;
    return { result: { lane, added, dropped: batch.dropped.length, error: null, message }, stored: saved.cards.length };
  } catch (e) {
    return { result: laneFailure(lane, e), stored: null };
  }
}

/** One round over `lanes` (deduplicated, at most three). Throws `spin_not_configured` only when nothing can run. */
export async function generateSpinRound(db: Db, { lanes, env = process.env }: { lanes: readonly SpinLane[]; env?: NodeJS.ProcessEnv }): Promise<SpinRound> {
  const apiKey = env.ANTHROPIC_API_KEY ?? "";
  if (!apiKey && !isDemoMode()) throw new AppError("spin_not_configured");
  const round = Array.from(new Set(lanes)).slice(0, SPIN_ROUND_MAX_LANES);
  const ran = await Promise.all(round.map((lane) => runLane(db, lane, apiKey)));
  const totals = ran.map((r) => r.stored).filter((n): n is number => n !== null);
  return {
    lanes: ran.map((r) => r.result),
    added: ran.reduce((sum, r) => sum + r.result.added, 0),
    storedTotal: totals.length > 0 ? Math.max(...totals) : null,
  };
}
