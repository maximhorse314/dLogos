import { and, eq } from "drizzle-orm";
import { appConfigs } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import type { SpinCard, SpinSpeaker } from "@/lib/spin/types";

/**
 * Cards an admin generates live in ONE app_configs row, as JSON: the same
 * one-row-of-validated-JSON pattern as `polls_generation_settings`. No table,
 * no migration. The committed pool (lib/spin/pool/spinData.json) is the base;
 * this row is only what was added since.
 *
 * Drizzle (the app role bypasses RLS, as the service-role client did). Moves onto
 * `appConfig.readConfig` once that core lands (service map D17).
 */
export const SPIN_POOL_KEY = "spin_generated_pool";
/** A ceiling so a runaway loop cannot grow the row without bound. */
export const STORED_CARD_LIMIT = 1500;

export interface StoredPool {
  version: 1;
  updatedAt: string | null;
  speakers: SpinSpeaker[];
  cards: SpinCard[];
}

export const EMPTY_STORED: StoredPool = { version: 1, updatedAt: null, speakers: [], cards: [] };

/** Tolerant: anything unreadable is an empty pool, never a crash on the page. */
export function parseStored(raw: unknown): StoredPool {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return EMPTY_STORED;
    }
  }
  const v = value as Partial<StoredPool> | null;
  if (!v || !Array.isArray(v.cards) || !Array.isArray(v.speakers)) return EMPTY_STORED;
  const speakers = v.speakers.filter((s): s is SpinSpeaker => Boolean(s && typeof s.key === "string" && typeof s.name === "string" && typeof s.imageUrl === "string"));
  const keys = new Set(speakers.map((s) => s.key));
  const cards = v.cards.filter((c): c is SpinCard => Boolean(c && keys.has(c.speakerKey) && typeof c.showKey === "string" && typeof c.line === "string"));
  return { version: 1, updatedAt: typeof v.updatedAt === "string" ? v.updatedAt : null, speakers, cards };
}

/** Fold a batch into the stored pool: new people added, a pairing already there never duplicated. */
export function mergeStored(base: StoredPool, add: { speakers: SpinSpeaker[]; cards: SpinCard[] }, now: string): StoredPool {
  const speakers = [...base.speakers];
  const have = new Set(speakers.map((s) => s.key));
  for (const s of add.speakers) if (!have.has(s.key)) (speakers.push(s), have.add(s.key));
  const cards = [...base.cards];
  const pairs = new Set(cards.map((c) => `${c.speakerKey}|${c.showKey}`));
  for (const c of add.cards) {
    const id = `${c.speakerKey}|${c.showKey}`;
    if (!pairs.has(id)) (cards.push(c), pairs.add(id));
  }
  return { version: 1, updatedAt: now, speakers, cards: cards.slice(-STORED_CARD_LIMIT) };
}

/** The generated pairings saved so far (`app_configs`, service map: `readSpinPool`). */
export async function readSpinPool(db: Db): Promise<StoredPool> {
  const [row] = await db.select({ value: appConfigs.value }).from(appConfigs).where(eq(appConfigs.key, SPIN_POOL_KEY)).limit(1);
  return row ? parseStored(row.value) : EMPTY_STORED;
}

/** Tries before a save gives up. Each lost race costs one re-read, never a batch. */
const SAVE_ATTEMPTS = 8;

/**
 * Read, merge, write, as a compare-and-swap on `updated_at`: the write only lands if nobody saved
 * since we read, otherwise we read again and merge on top of theirs. That is what lets the Admin
 * Hub run several lanes at once without one batch overwriting another. `conflict` after
 * `SAVE_ATTEMPTS` lost races.
 */
export async function appendSpinPool(db: Db, add: { speakers: SpinSpeaker[]; cards: SpinCard[] }): Promise<StoredPool> {
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
    const [row] = await db
      .select({ value: appConfigs.value, updatedAt: appConfigs.updatedAt })
      .from(appConfigs)
      .where(eq(appConfigs.key, SPIN_POOL_KEY))
      .limit(1);
    const now = new Date().toISOString();
    const next = mergeStored(row ? parseStored(row.value) : EMPTY_STORED, add, now);
    const value = JSON.stringify(next);
    const landed = row
      ? await db
          .update(appConfigs)
          .set({ value, updatedAt: now })
          .where(and(eq(appConfigs.key, SPIN_POOL_KEY), eq(appConfigs.updatedAt, row.updatedAt)))
          .returning({ key: appConfigs.key })
      : // Another batch may create the row first: then nothing lands and the next try merges into theirs.
        await db.insert(appConfigs).values({ key: SPIN_POOL_KEY, value, updatedAt: now }).onConflictDoNothing().returning({ key: appConfigs.key });
    if (landed.length > 0) return next;
    await new Promise((r) => setTimeout(r, 100 + Math.random() * 300));
  }
  throw new AppError("conflict", { details: { what: "spin pool save" } });
}
