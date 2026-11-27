import { useEffect, useState } from "react";
import { guestCardFromOpts } from "@/lib/share-templates/shared/fromGenerateOpts";
import { renderCandidate } from "@/lib/share-templates/render";
import { resolvePersonImage, resolveShowImage } from "@/lib/share-templates/shared/resolve";
import { candidateAvailability } from "@/lib/share-templates/shared/availability";
import type { CandidateData, NominationPair } from "@/lib/share-templates/shared/types";
import type { SpinLanding } from "./types";

export interface ShareCardState {
  /** A data: URL drawn in this tab. null while drawing or on failure. */
  src: string | null;
  failed: boolean;
}

/** A draw that never answers would park the screen on its skeleton forever. */
const RENDER_TIMEOUT_MS = 8000;
/** Cards kept drawn in this tab. A session backs a handful of pairings; this is plenty. */
const CACHE_LIMIT = 24;

interface Entry {
  promise: Promise<string>;
  src: string | null;
}

const cache = new Map<string, Entry>();

function keyOf(landing: SpinLanding, voteCount: number): string {
  return `${landing.id}|${voteCount}|${landing.speaker.imageUrl}|${landing.show.imageUrl}`;
}

/**
 * Start drawing a pairing's share card now, so it is already there when the
 * share screen opens. The arena calls this the moment a fan votes; the share
 * screen asks for the same card and gets the finished image (or joins the draw
 * still in flight). Safe to call repeatedly: one draw per card.
 *
 * Drawn on a LOCAL canvas with the production renderer. Never the `ensure*`
 * helpers in `lib/canvas-share/generate.ts`: those upload into the seo-images
 * bucket, and a prototype that writes nothing must not mint og:images.
 */
export function prewarmShareCard(landing: SpinLanding, voteCount: number): Promise<string> {
  return drawCached(
    keyOf(landing, voteCount),
    guestCardFromOpts({
      guestName: landing.speaker.name,
      podcastName: landing.show.name,
      voteCount,
      guestImageUrl: landing.speaker.imageUrl,
      podcastImageUrl: landing.show.imageUrl,
    })
  );
}

/** One draw per key, shared by every screen that asks for it. */
function drawCached(key: string, item: CandidateData): Promise<string> {
  const hit = cache.get(key);
  if (hit) return hit.promise;

  const canvas = document.createElement("canvas");
  const draw = renderCandidate(canvas, item, "light").then(() => canvas.toDataURL("image/jpeg", 0.9));
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("share card render timed out")), RENDER_TIMEOUT_MS));
  const entry: Entry = { promise: Promise.race([draw, timeout]), src: null };
  entry.promise.then(
    (src) => {
      entry.src = src;
    },
    // A failed draw is forgotten, so the share screen can try once more rather than inherit the failure.
    () => cache.delete(key)
  );
  cache.set(key, entry);
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  return entry.promise;
}

/** The share card for a pairing: instant when it was prewarmed, drawn now otherwise. */
export function useSpinShareCard(landing: SpinLanding, voteCount: number): ShareCardState {
  const key = keyOf(landing, voteCount);
  // Kept per key: a new card starts from the cache (or nothing) instead of the last card's image.
  const [state, setState] = useState<{ key: string; card: ShareCardState } | null>(null);

  useEffect(() => {
    let cancelled = false;
    // `key` covers everything the card is drawn from; a cached card resolves at once.
    const done = cache.get(key)?.src;
    (done ? Promise.resolve(done) : prewarmShareCard(landing, voteCount)).then(
      (src) => !cancelled && setState({ key, card: { src, failed: false } }),
      () => !cancelled && setState({ key, card: { src: null, failed: true } })
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  return state?.key === key ? state.card : { src: cache.get(key)?.src ?? null, failed: false };
}

/* ── The deck: every card a fan can post for one pairing ───────────── */

/** Which card in the deck. The families mirror the admin share-card gallery (`/admin/share-cards`). */
export type DeckCardId =
  | "yours"
  | "count"
  | "hype"
  | "rally"
  | "rally-poster"
  | "to-the-host"
  | "first-movers"
  | "next-rung"
  | "milestone"
  | "why"
  | "ask";

export interface DeckCard {
  id: DeckCardId;
  /** Everything the card is drawn from. Its share param is derived from this. */
  key: string;
  label: string;
  src: string | null;
  failed: boolean;
}

export interface DeckInput {
  landing: SpinLanding;
  /** Real votes on the pairing, or null when it has none we know of (every counting card is then withheld). */
  votes: number | null;
  /** The fan's own why, once they wrote one. Leads the deck. */
  comment?: string;
  /** How the comment is signed on its card. */
  commenter?: string;
}

const LABELS: Record<DeckCardId, string> = {
  yours: "Your comment",
  count: "The count",
  hype: "Hype",
  rally: "Rally",
  "rally-poster": "Rally poster",
  "to-the-host": "To the host",
  "first-movers": "First movers",
  "next-rung": "Next rung",
  milestone: "Milestone",
  why: "The pitch",
  ask: "The ask",
};

function pairOf(landing: SpinLanding): NominationPair {
  return {
    guest: { name: landing.speaker.name, imageUrl: resolvePersonImage(landing.speaker.imageUrl) },
    podcast: { name: landing.show.name, imageUrl: resolveShowImage(landing.show.imageUrl) },
  };
}

/**
 * Every card a fan can post for a pairing, in the order offered. The families
 * are the admin gallery's own, and each one passes through the same
 * `candidateAvailability` gate the gallery uses, so a card only appears when
 * the facts it states are real (no count card without real votes, no "first
 * movers" once a pairing is past it, no milestone that was not crossed).
 */
export function deckItems({ landing, votes, comment, commenter }: DeckInput): Array<{ id: DeckCardId; key: string; item: CandidateData }> {
  const pair = pairOf(landing);
  const base = `${landing.id}|${landing.speaker.imageUrl}|${landing.show.imageUrl}`;
  const counted = { ...pair, votes };
  const all: Array<{ id: DeckCardId; key: string; item: CandidateData }> = [];
  const own = comment?.trim();
  if (own) {
    const name = commenter?.trim() || "A fan";
    all.push({ id: "yours", key: `yours|${base}|${name}|${own}`, item: { kind: "nomination-voices", data: { ...pair, quotes: [{ text: own, name, imageUrl: null, role: "fan" }] } } });
  }
  // The pairing's own two cards lead, before the gallery families.
  // An Uncharted pairing has no researched take ("You tell us."), which says nothing on a card.
  if (landing.card.verdict !== "uncharted") all.push({ id: "why", key: `why|${base}|${landing.card.headline}`, item: { kind: "nomination-generic", data: { ...pair, headline: landing.card.headline, body: landing.card.line } } });
  all.push({ id: "ask", key: `ask|${base}`, item: { kind: "nomination-invitation", data: pair } });
  if (votes !== null && votes > 0) {
    all.push({ id: "count", key: keyOf(landing, votes), item: guestCardFromOpts({ guestName: landing.speaker.name, podcastName: landing.show.name, voteCount: votes, guestImageUrl: landing.speaker.imageUrl, podcastImageUrl: landing.show.imageUrl }) });
    all.push({ id: "hype", key: `hype|${base}|${votes}`, item: { kind: "nomination-default", data: { ...counted, tone: "hype" } } });
    all.push({ id: "rally", key: `rally|${base}|${votes}`, item: { kind: "nomination-default", data: { ...counted, tone: "rally" } } });
  }
  // At zero these two misread ("0 votes so far"; "your audience named the guest" when nobody has), so they wait for
  // a first vote. First movers is the zero-vote card: "You could be vote 1".
  if (votes !== null && votes > 0) {
    all.push({ id: "rally-poster", key: `rally-poster|${base}|${votes}`, item: { kind: "nomination-rally-poster", data: counted } });
    all.push({ id: "to-the-host", key: `to-the-host|${base}|${votes}`, item: { kind: "nomination-to-the-host", data: counted } });
  }
  all.push({ id: "first-movers", key: `first-movers|${base}|${votes}`, item: { kind: "nomination-first-movers", data: counted } });
  all.push({ id: "next-rung", key: `next-rung|${base}|${votes}`, item: { kind: "nomination-next-rung", data: counted } });
  all.push({ id: "milestone", key: `milestone|${base}|${votes}`, item: { kind: "nomination-milestone", data: counted } });
  return all.filter((c) => candidateAvailability(c.item).available);
}

/** Draws the whole deck, each card appearing as it finishes. */
export function useSpinShareDeck(input: DeckInput): DeckCard[] {
  const items = deckItems(input);
  const sig = items.map((i) => i.key).join("\n");
  const [done, setDone] = useState<Record<string, string | "failed">>(() => {
    const ready: Record<string, string> = {};
    for (const i of items) {
      const src = cache.get(i.key)?.src;
      if (src) ready[i.key] = src;
    }
    return ready;
  });

  useEffect(() => {
    let cancelled = false;
    for (const i of items) {
      const cached = cache.get(i.key)?.src;
      (cached ? Promise.resolve(cached) : drawCached(i.key, i.item)).then(
        (src) => !cancelled && setDone((d) => ({ ...d, [i.key]: src })),
        () => !cancelled && setDone((d) => ({ ...d, [i.key]: "failed" }))
      );
    }
    return () => {
      cancelled = true;
    };
    // `sig` covers every card's inputs.
  }, [sig]);

  return items.map((i) => {
    const v = done[i.key];
    return { id: i.id, key: i.key, label: LABELS[i.id], src: v && v !== "failed" ? v : null, failed: v === "failed" };
  });
}
