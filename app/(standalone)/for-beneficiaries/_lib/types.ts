/**
 * The data /for-beneficiaries renders. Every image is render-ready (`renderableImage`), so no
 * component resolves a raw URL.
 */

import type { Fan } from "../../_audience/media";

/** A real nomination for the hero's orbit: the guest fans asked for and the show they asked for. */
export interface Conversation {
  key: string;
  guest: string;
  guestInitials: string;
  /** A photo that answered a HEAD check when the page was built, else null (the ring draws initials). */
  guestImage: string | null;
  show: string;
  showInitials: string;
  /** Artwork that answered a HEAD check when the page was built, else null. */
  showImage: string | null;
  /** Fan votes on the nomination: weights the thread from the cause. */
  votes: number;
}

/** A real fan who voted in public and has a photo that still loads. */
export type FanFace = Fan;

/** Nominations and votes on dLogos. */
export interface BeneficiariesTotals {
  nominations: number;
  votes: number;
}
