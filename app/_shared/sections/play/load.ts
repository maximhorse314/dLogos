import { cache } from "react";
import { cacheLife } from "next/cache";
import { callService } from "@/lib/services/callService";
import { loadPoolForDatabase, loadSpinScope as readSpinScope, loadSwipeDeck, readSpinPool as readStoredPool, type Play, type PoolForDatabase } from "@/services/spin";
import { spinCards, spinShows, spinSpeakers, toCards, toSpeaker } from "@/lib/spin/data";
import type { SpinScopeData } from "@/lib/spin/scopeLogic";
import type { SpinCard, SpinShow, SpinSpeaker } from "@/lib/spin/types";
import type { SwipeDeckData, SwipeScope } from "@/lib/swipe/types";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { degradedIf, MISS_LIFE, nullOnFailure, type Degraded } from "@/app/_shared/lib/nullOnFailure";
import { timedQuery } from "@/app/_shared/lib/timing";
import { isHidden, loadHiddenNominations, type HiddenNomination } from "@/app/_shared/lib/hiddenNominations";

/**
 * THE PLAY SECTIONS' READS, on the server (docs/features/page-play/architecture.md). Each is public
 * (nominations and their counts, nothing about the visitor), so each is cached: a page's Spin pool and
 * Swipe deck in the content tier, keyed by the page's subject, and /spin's pool in the content tier too
 * (the admin top-up row changes between deploys). A failed read is held seconds and answers `null`,
 * never thrown inside the cache (a throw there fails the build's prerender, caching.md §1); a pool
 * served with a part fallen back (`Degraded`) is held seconds too. No card,
 * room or landing is a hidden nomination (its page is a 404; `hiddenNominations.ts`, as the reads
 * behind them cannot leave it out).
 */

const log = <T>(label: string, read: Promise<T>) => timedQuery(label, read, { page: "play" });

/** JSON across the server/client boundary: the pool's optional fields are often undefined. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Spin's cards without a hidden pair's: the machine lands only on a card (or a new candidate). */
function withoutHiddenCards(speakers: SpinSpeaker[], shows: SpinShow[], cards: SpinCard[], hidden: readonly HiddenNomination[]): SpinCard[] {
  if (hidden.length === 0) return cards;
  const speakerBy = new Map(speakers.map((sp) => [sp.key, sp]));
  const showBy = new Map(shows.map((sh) => [sh.key, sh]));
  return cards.filter((card) => {
    const speaker = speakerBy.get(card.speakerKey);
    const show = showBy.get(card.showKey);
    return !(speaker && show && isHidden(hidden, { id: show.dlogosId ?? undefined, slug: show.dlogosSlug ?? undefined }, speaker.dlogosSlug));
  });
}

/** A Spin scope without the hidden pairs' cards, as the page's Spin serves it. */
const spinWithoutHidden = (scope: SpinScopeData, hidden: readonly HiddenNomination[]): SpinScopeData =>
  plain({ ...scope, cards: withoutHiddenCards(scope.speakers, scope.shows, scope.cards, hidden) });

/** A deck without the hidden pairs' rooms, as the page's Swipe serves it. */
const deckWithoutHidden = (deck: SwipeDeckData, hidden: readonly HiddenNomination[]): SwipeDeckData =>
  plain({ ...deck, rooms: deck.rooms.filter((r) => !isHidden(hidden, { id: r.podcastId }, r.nomineeProfileId ?? r.nomineeSlug)) });

/**
 * A page's Spin and Swipe from ONE read (`services/spin` `readPlay` / `playColumns` with `hidden`), as
 * `loadSpinScope` and `loadSwipeDeckFor` serve them: the hidden pairs dropped.
 */
export function pagePlayOf(play: Play): { spin: SpinScopeData | null; swipe: SwipeDeckData | null } {
  const hidden = play.hidden ?? [];
  return { spin: play.spin && spinWithoutHidden(play.spin, hidden), swipe: play.swipe && deckWithoutHidden(play.swipe, hidden) };
}

async function spinScopeCached(kind: "podcast" | "speaker", id: string): Promise<SpinScopeData | null> {
  "use cache";
  const data = await nullOnFailure(
    "spin scope",
    async () => {
      const [{ data: scope }, hidden] = await Promise.all([
        callService(readSpinScope, kind === "podcast" ? { podcastId: id } : { profileId: id }),
        loadHiddenNominations(),
      ]);
      // A hidden pair stays one of the page's own nominations, so it is never offered as a new pairing either.
      return scope ? spinWithoutHidden(scope, hidden) : null;
    },
    { page: "play", kind, id },
  );
  if (data) cacheLife("content");
  else cacheLife(MISS_LIFE); // a miss; a failed read is already held seconds (nullOnFailure)
  return data;
}

/** A page's own Spin: the page's side held, its nominations, Spin's pairings for it, new candidates. */
export const loadSpinScope = cache((kind: "podcast" | "speaker", id: string) => log("spin scope", spinScopeCached(kind, id)));

async function swipeDeckCached(podcastId: string | null, nomineeProfileId: string | null): Promise<SwipeDeckData | null> {
  "use cache";
  cacheLife("content");
  const scope: SwipeScope = { podcastId: podcastId ?? undefined, nomineeProfileId: nomineeProfileId ?? undefined };
  return nullOnFailure(
    "swipe deck",
    async () => {
      // The site's deck is its three rankings alone, which leave a hidden pair out in SQL (`notHidden`); only a
      // page's deck can take one in, through its Spin top-up, so only a page's deck reads the hidden pairs.
      const scoped = Boolean(podcastId || nomineeProfileId);
      const [{ data: deck }, hidden] = await Promise.all([callService(loadSwipeDeck, scope), scoped ? loadHiddenNominations() : []]);
      return deckWithoutHidden(deck, hidden);
    },
    { page: "play", podcastId, nomineeProfileId },
  );
}

/** A Swipe deck: the whole site's (/swipe), or a page's own (`podcastId` or `nomineeProfileId`). */
export const loadSwipeDeckFor = cache((podcastId: string | null, nomineeProfileId: string | null) =>
  log("swipe deck", swipeDeckCached(podcastId, nomineeProfileId)),
);

export interface SpinPool extends PoolForDatabase {
  /** Pairings admins generated after the committed pool was built (empty on a test pool). */
  generated: { speakers: SpinSpeaker[]; cards: SpinCard[] };
}

async function spinPoolCached(): Promise<SpinPool | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("spin pool", readSpinPool, { page: "play" });
}

/**
 * The committed pool as it exists in this deploy's database (`loadPoolForDatabase`: the pinned shows' check, and on a
 * test database the re-pointing lookups). The pool is committed, so it changes only with a deploy: checked once per
 * deploy (`deploy` tier), not on every regeneration of /spin's 5-minute read. A show deleted since stays pinned until
 * the next deploy, which the half-present rule tolerates (`isSourceDatabase`). Null when the read failed (held seconds).
 */
async function poolHereCached(): Promise<PoolForDatabase | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("spin pool check", async () => (await callService(loadPoolForDatabase, { speakers: spinSpeakers, shows: spinShows, cards: spinCards })).data, {
    page: "play",
  });
}

/** /spin's pool; `Degraded` (held for seconds) when the pool is served as built, or the hidden pairs or the top-up failed. */
async function readSpinPool(): Promise<SpinPool | Degraded<SpinPool>> {
  const failed: string[] = [];
  const committed = { speakers: spinSpeakers, shows: spinShows, cards: spinCards };
  // The top-up starts in the first wave beside the pool (services.md §4, rule 2); a test database drops it unread.
  const storedRead = callService(readStoredPool, undefined).then(
    (r) => r.data,
    (error: unknown) => ({ error }),
  );
  const [pool, hidden, stored] = await Promise.all([
    // A failed read serves the pool as built: right on production, a test set's votes miss elsewhere.
    poolHereCached().then((here): PoolForDatabase => {
      if (here) return here;
      failed.push("pool");
      return { ...committed, testPool: false };
    }),
    loadHiddenNominations().catch((error: unknown): HiddenNomination[] => {
      rethrowNextErrors(error);
      console.error("[play] hidden nominations failed", { error: String(error) });
      failed.push("hidden nominations");
      return [];
    }),
    storedRead,
  ]);
  let generated: SpinPool["generated"] = { speakers: [], cards: [] };
  // A test database gets the small test set only: generated rows carry production ids.
  if (!pool.testPool) {
    try {
      if ("error" in stored) throw stored.error;
      generated = { speakers: stored.speakers.map((x) => toSpeaker(x)), cards: toCards(stored.cards) };
    } catch (error) {
      rethrowNextErrors(error);
      console.error("[play] spin generated pool failed", { error: String(error) });
      failed.push("generated pool");
    }
  }
  const visible = (speakers: SpinSpeaker[], cards: SpinCard[]) => withoutHiddenCards(speakers, pool.shows, cards, hidden);
  return degradedIf(
    plain({
      ...pool,
      cards: visible(pool.speakers, pool.cards),
      generated: { ...generated, cards: visible([...pool.speakers, ...generated.speakers], generated.cards) },
    }),
    failed,
  );
}

/** The committed pool as built, when the read failed outright. */
const asBuilt = (): SpinPool => plain({ speakers: spinSpeakers, shows: spinShows, cards: spinCards, testPool: false, generated: { speakers: [], cards: [] } });

/** /spin's pool: the committed pool, re-pointed at this deploy's database, plus the admin top-up. */
export const loadSpinPool = cache(async () => (await log("spin pool", spinPoolCached())) ?? asBuilt());
