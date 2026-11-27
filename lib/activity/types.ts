/**
 * One row of the activity feed as the browser renders it (`/api/v2/activity`
 * plus the rows a nomination page injects). Shared by the Pages hook
 * (`hooks/useGlobalActivity.ts`, which re-exports it) and the App Router's
 * activity dialog, so neither imports the other.
 */
export interface GlobalActivity {
  id: string;
  type: "vote" | "topic" | "question" | "comment" | "pledge";
  actor: {
    name: string;
    image_url: string | null;
    x_handle: string | null;
  };
  target: string | null;
  target_handle: string | null;
  podcast_name: string | null;
  podcast_slug: string | null;
  detail: string | null;
  created_at: string;
  /** Client-injected boost activity — renders a gold ring + "boosted" verb. */
  boosted?: boolean;
  /** Paid boost amount (cents). Only set on client-injected boost activity. */
  boost_amount_cents?: number;
  /**
   * A REAL pledge's total, in cents (P6a U5, P6-R1).
   *
   * A separate field from `boost_amount_cents` on purpose: one field meaning two
   * kinds of money is how a boost row and a pledge row become indistinguishable.
   * The pair of discriminators is `type: "pledge"` PLUS `boosted` falsy for a
   * pledge, and `type: "pledge"` with `boosted: true` for the legacy boost
   * injection — which is why no row may ever carry both amount fields.
   *
   * The TOTAL only (D7): the RPC behind it returns no earmark, fee or
   * beneficiary column at all.
   */
  pledge_amount_cents?: number;
}

/** One row of a show's or a nomination's own feed (the podcast and nomination pages). */
export interface PodcastActivity {
  id: string;
  type: "vote" | "comment" | "share" | "topic" | "question" | "video_testimonial";
  actor: { name: string; image_url: string | null; x_handle: string | null };
  target: { name: string; image_url: string | null; x_handle: string | null };
  detail?: string;
  created_at: string;
}
