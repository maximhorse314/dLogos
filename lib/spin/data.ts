import { normalizeCategorySlugs } from "@/constants/categories";
import { cleanLanes, isSpinLane } from "./research/lanes";
import { cleanCopy, displayName } from "./research/copy";
import showsRaw from "./pool/shows.json";
import raw from "./pool/spinData.json";
import type { SpinCard, SpinShow, SpinSpeaker, Verdict } from "./types";

/**
 * The pool. Shows come from lib/spin/pool/shows.json, the ONE verified list (every
 * show pinned to its real dLogos podcast page); people and cards come from
 * spinData.json, which research/buildPool.ts writes with the research prompt.
 * Every person has a real dLogos profile. Cards an admin generates later arrive
 * at runtime from the API and are merged in by the arena.
 */

const VERDICTS: Verdict[] = ["hilarious", "absurd", "timely", "great_pick", "jackpot"];

type RawSpeaker = SpinSpeaker & { whyNow?: string };
type RawShow = SpinShow & { prodCategories?: string[] };

export const spinShows: SpinShow[] = (showsRaw as { shows: RawShow[] }).shows.map((s) => ({
  key: s.key,
  name: s.name,
  host: s.host,
  imageUrl: s.imageUrl,
  dlogosId: s.dlogosId ?? null,
  dlogosSlug: s.dlogosSlug ?? null,
  itunesId: s.itunesId ?? null,
  lanes: cleanLanes(s.lanes),
  categories: normalizeCategorySlugs(s.prodCategories ?? s.categories ?? []),
}));

export function toSpeaker(s: RawSpeaker): SpinSpeaker {
  return {
    key: s.key,
    name: displayName(s.name),
    tagline: cleanCopy(s.tagline, { exclaim: false }),
    imageUrl: s.imageUrl,
    dlogosSlug: s.dlogosSlug ?? null,
    xHandle: s.xHandle ?? null,
    lanes: cleanLanes(s.lanes),
    categories: normalizeCategorySlugs(s.categories ?? []),
    followers: s.followers,
  };
}

/** A card with a verdict the machine does not know, or no sentence, is left out rather than guessed at. */
/** Card copy in the house register, and ending on a full stop like the hand-written set (generated copy often skips it). */
function stopped(text: string): string {
  const t = cleanCopy(text, { exclaim: false });
  return /[.?]$/.test(t) ? t : `${t}.`;
}

const clean = (text: string | undefined) => (text === undefined ? undefined : cleanCopy(text, { exclaim: false }));

export function toCards(list: unknown[]): SpinCard[] {
  return (list as Array<Omit<SpinCard, "verdict"> & { verdict: string }>)
    .filter((c) => VERDICTS.includes(c.verdict as Verdict) && Boolean(c.line?.trim()))
    .map((c) => ({
      speakerKey: c.speakerKey,
      showKey: c.showKey,
      verdict: c.verdict as Verdict,
      headline: stopped(c.headline),
      line: stopped(c.line),
      sources: (c.sources ?? []).map((src) => ({ publisher: src.publisher, title: src.title, url: src.url, date: src.date })),
      existing: c.existing ?? null,
      lane: isSpinLane(c.lane) ? c.lane : undefined,
      whyNow: clean(c.whyNow),
      share: c.share && { hype: cleanCopy(c.share.hype, { exclaim: false }), ask: cleanCopy(c.share.ask, { exclaim: false }), direct: cleanCopy(c.share.direct, { exclaim: false }) },
      origin: c.origin,
      promptVersion: c.promptVersion,
      createdAt: c.createdAt,
    }));
}

export const spinSpeakers: SpinSpeaker[] = (raw.speakers as RawSpeaker[]).map(toSpeaker);
export const spinCards: SpinCard[] = toCards(raw.cards as unknown[]);
