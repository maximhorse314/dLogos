"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import type { Db } from "@/db/client";
import { getNominationCounts, resolvePair } from "@/services/nominations";
import { listPublicSignatures, listViewerVotes, pairKey } from "@/services/votes";
import { findSpinPerson, findSpinShow, type SpinPersonRow, type SpinShowRow } from "@/services/spin";
import { ROOM_ROWS, roomFromSignatures, type Crowd } from "@/lib/spin/crowd";
import type { TagCatalyst } from "@/lib/nominate/liveData";
import { loadCatalystsOfPair } from "@/app/_shared/lib/pairEntities";

/**
 * THE PLAY SECTIONS' ON-DEMAND READS (Spin, Swipe; docs/features/page-play/architecture.md). The
 * vote is the shared `castVoteAction` (`app/_shared/votes/actions.ts`); settings search stays the
 * site's GET typeahead (actions.md §6). Each keeps its route's rate limit and parses every input.
 */

const slug = z.string().trim().min(1).max(200).regex(/^[a-z0-9][a-z0-9-]*$/);

const RoomInput = z.object({ podcastId: z.string().uuid(), nominee: slug });

/**
 * How many back the pairing: every signature, private ones included (counted, never named), as
 * the nomination page counts it. Null when it can't be read; the room then falls back to the
 * listing's public total.
 */
async function roomCount(podcastId: string, nomineeProfileId: string): Promise<number | null> {
  try {
    const { data } = await callService(getNominationCounts, { podcastId, nomineeProfileId });
    return data.signatureCount;
  } catch (error) {
    console.error("[play] room count failed", { podcastId, error: String(error) });
    return null;
  }
}

/** A pairing's real room: who has backed it (public signatures, newest first), what they wrote, how many (all of them). */
export async function loadPlayRoom(raw: unknown): Promise<Envelope<Crowd>> {
  try {
    const { input } = await guard(raw, {
      schema: RoomInput,
      limit: { key: "/api/v2/podcasts/[id]/nominations/[xHandle]/signatures", max: 60 },
      messages: { invalid_input: "This pairing's room couldn't be read." },
    });
    const reply = await callService(listPublicSignatures, { podcastId: input.podcastId, nominee: input.nominee, limit: ROOM_ROWS }, async (r) => {
      if (!r.ok) return { message: "This pairing's room couldn't be read." };
      // A nominee nobody can resolve is an empty room.
      if (!r.data) return { data: roomFromSignatures([], 0) };
      const count = await roomCount(input.podcastId, r.data.nomineeProfileId);
      const rows = r.data.rows.map((s) => ({ id: s.id, display_name: s.displayName, comment: s.comment, signer: { image_url: s.signer?.imageUrl ?? null } }));
      return { data: roomFromSignatures(rows, count ?? r.data.total ?? rows.length) };
    });
    return ok(reply as { data: Crowd; message?: string });
  } catch (error) {
    return toEnvelope(error);
  }
}

const PriorInput = z
  .array(z.object({ podcast_id: z.string().uuid(), nominee_profile_id: z.string().uuid() }))
  .min(1)
  .max(50);

/** Which pairs the fan voted on, keyed `podcastId:nomineeProfileId` (the deck's `statusKey`). */
export interface PriorVotes {
  statuses: Record<string, boolean>;
}

/**
 * Which of these pairs the signed-in fan has voted on, private votes included (`services/votes`
 * `listViewerVotes`), for the identity cookie's own profile and address only: never an identity
 * from the browser, never anyone else's rows.
 */
export async function loadPriorVotes(raw: unknown): Promise<Envelope<PriorVotes>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: PriorInput,
      auth: "viewer",
      limit: { key: "/api/v2/batch-vote-status", max: 60 },
      messages: { invalid_input: "Your earlier votes couldn't be read.", sign_in: "Sign in to see your votes." },
    });
    const pairs = input.map((p) => ({ podcastId: p.podcast_id, nomineeProfileId: p.nominee_profile_id }));
    const reply = await callService(listViewerVotes, { viewer: { profileId: viewer?.profile_id ?? null, email: viewer?.email ?? null }, pairs }, (r) => {
      if (!r.ok) return { message: "Your earlier votes couldn't be read." };
      const voted = new Set(r.data.voted);
      return { data: { statuses: Object.fromEntries(pairs.map((p) => [pairKey(p), voted.has(pairKey(p))])) } };
    });
    return ok(reply as { data: PriorVotes; message?: string });
  } catch (error) {
    return toEnvelope(error);
  }
}

const LookupInput = z.object({ speakers: z.array(slug).max(12), shows: z.array(slug).max(12) });

export interface SpinSlugLookup {
  speakers: Record<string, SpinPersonRow | null>;
  shows: Record<string, SpinShowRow | null>;
}

/**
 * The people and shows a shared link names by slug that the pool does not have (`services/spin`
 * `findSpinPerson` / `findSpinShow`, one call per slug). A slug answered `null` is not on dLogos;
 * a slug whose read failed is left out (it may work later; reported by `callService`).
 */
export async function lookupSpinSlugs(raw: unknown): Promise<Envelope<SpinSlugLookup>> {
  try {
    const { input } = await guard(raw, {
      schema: LookupInput,
      limit: { key: "/api/v2/profiles/[username]", max: 60 },
      messages: { invalid_input: "Those picks couldn't be read." },
    });
    const settle = async <T>(slugs: string[], service: (db: Db, slug: string) => Promise<T | null>) => {
      const results = await Promise.allSettled(slugs.map((s) => callService(service, s)));
      const out: Record<string, T | null> = {};
      results.forEach((r, i) => {
        if (r.status === "fulfilled") out[slugs[i]] = r.value.data;
      });
      return out;
    };
    const [speakers, shows] = await Promise.all([settle(input.speakers, findSpinPerson), settle(input.shows, findSpinShow)]);
    return ok({ data: { speakers, shows } });
  } catch (error) {
    return toEnvelope(error);
  }
}

const PairInput = z.object({ podcast: slug, guest: slug });

/** A live nomination's taggable catalysts, for a share sheet's Tag row (the pair by `nominations.resolvePair`). */
export async function loadPairCatalysts(raw: unknown): Promise<Envelope<TagCatalyst[]>> {
  try {
    const { input } = await guard(raw, { schema: PairInput, messages: { invalid_input: "Those catalysts couldn't be read." } });
    const reply = await callService(resolvePair, { podcastSlug: input.podcast, nominee: input.guest }, async (r) => {
      if (!r.ok) return { message: "Those catalysts couldn't be read." };
      // A pair that is not on dLogos has none.
      return { data: r.data ? await loadCatalystsOfPair(r.data.podcastId, r.data.nomineeProfileId) : [] };
    });
    return ok(reply as { data: TagCatalyst[]; message?: string });
  } catch (error) {
    return toEnvelope(error);
  }
}
