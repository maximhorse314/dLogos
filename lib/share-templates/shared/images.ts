/**
 * Canvas Share candidates — the loaded images a draw receives.
 *
 * Arrays are index-aligned with the data arrays they decorate (`people[i]` is
 * `topGuests[i]`'s photo); a failed load is `null` and the mark draws initials.
 */

import type { AnyImage } from "./draw-shared";

export interface CandidateImages {
  /** The full dLogos lockup for the theme (black on light, white on dark). */
  wordmark: AnyImage;
  /** The card's own full-bleed background art (the cream field of the 2026-10 vote card). */
  cardArt?: AnyImage;
  /** An optional admin background photo (per-render override); drawn under a paper scrim. */
  background?: AnyImage;
  /** The guest / speaker photo. */
  person?: AnyImage;
  /** The podcast artwork. */
  show?: AnyImage;
  /** Recent voters' photos, aligned with `recentVoters`. */
  fans?: AnyImage[];
  /** Top guests' photos, aligned with `topGuests`. */
  people?: AnyImage[];
  /** Top shows' artwork, aligned with `topShows` / `topShowsInWindow` / `priorShows`. */
  shows?: AnyImage[];
  /** Quote speakers' photos, aligned with `quotes` (voices card). */
  voices?: AnyImage[];
  /** The catalyst's photo. */
  catalyst?: AnyImage;
  /** The episode / video thumbnail (16:9 plate). */
  thumb?: AnyImage;
}

/** A slot that pictures an entity: every image field above except the card's own wordmark, art and admin background. */
export type PhotoSlot = Exclude<keyof CandidateImages, "wordmark" | "cardArt" | "background">;

/**
 * What a dead photo in a slot does to a stored card (`renderCardJpeg`):
 *  - `primary`: the card's subject (the guest or speaker photo, the podcast artwork,
 *    the episode art, a cause's logo). A dead one withholds the card.
 *  - `secondary`: a small avatar of a fan, voter, backer or asker. A dead one draws
 *    the initials placeholder the template uses for a person with no photo, and the
 *    card is stored.
 */
export type PhotoRole = "primary" | "secondary";

/** One template's photo slots, each classified. */
export type PhotoSlots = Partial<Record<PhotoSlot, PhotoRole>>;

/** One photo a template asks the loader for: its slot, that slot's role, and (for an avatar) the profile it pictures. */
export interface PhotoAsk {
  slot: PhotoSlot;
  role: PhotoRole;
  /** The pictured profile's slug, so a dead avatar can be logged for a re-fetch. */
  slug?: string | null;
}
