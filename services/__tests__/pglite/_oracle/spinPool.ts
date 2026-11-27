// FROZEN ORACLE (2026-10-21, base c8695cf4c): /spin's pool as `app/_shared/sections/play/load.ts` `readSpinPool`
// composed it before the admin top-up joined the first wave (the top-up read after the pool). Kept only so
// spinSwipeWaves.pglite.ts proves the new order returns the same bytes. Never import it from app code.
import type { Db } from "@/db/client";
import { listHiddenPairs } from "@/services/nominations";
import { loadPoolForDatabase, readSpinPool as readStoredPool, type PoolForDatabase } from "@/services/spin";
import { spinCards, spinShows, spinSpeakers, toCards, toSpeaker } from "@/lib/spin/data";
import { isHidden, type HiddenNomination } from "@/app/_shared/lib/hiddenNominations";
import type { SpinCard, SpinShow, SpinSpeaker } from "@/lib/spin/types";

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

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

/** The pool every read answered (no part fallen back), as the base served it. */
export async function readSpinPool(db: Db) {
  const committed = { speakers: spinSpeakers, shows: spinShows, cards: spinCards };
  const [pool, hidden]: [PoolForDatabase, HiddenNomination[]] = await Promise.all([loadPoolForDatabase(db, committed), listHiddenPairs(db)]);
  let generated: { speakers: SpinSpeaker[]; cards: SpinCard[] } = { speakers: [], cards: [] };
  if (!pool.testPool) {
    const stored = await readStoredPool(db);
    generated = { speakers: stored.speakers.map((x) => toSpeaker(x)), cards: toCards(stored.cards) };
  }
  const visible = (speakers: SpinSpeaker[], cards: SpinCard[]) => withoutHiddenCards(speakers, pool.shows, cards, hidden);
  return plain({
    ...pool,
    cards: visible(pool.speakers, pool.cards),
    generated: { ...generated, cards: visible([...pool.speakers, ...generated.speakers], generated.cards) },
  });
}
