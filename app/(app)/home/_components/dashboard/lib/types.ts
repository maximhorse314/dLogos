/**
 * THE APP ROUTER COPY of `prototypes/fan-home/components/types.ts` (§2c).
 *
 * Fan home "Launchpad" prototype — types.
 *
 * The core object is the CAMPAIGN the fan backs (a nomination they voted for
 * or favorited), and the core mechanic is its engagement checklist: the SIX
 * actions a fan can take on a nomination today.
 *
 * `pledged` joined in P6a (U7, P6-R5). It was absent because pledging was not
 * live; what made it addable is not that it went live -- saving is still off --
 * but that a per-user READ exists: `useUserPledges` returns the caller's whole
 * pledge history, so the page can answer "does this fan have a STANDING pledge
 * here" rather than guess. With saving off that answer is "no" for everybody,
 * and the step therefore renders as an invitation on every card, which is what
 * it should be.
 */

/**
 * Order matters: it is the order steps are offered as "next".
 *
 * TWO steps are here because the per-user reads they were waiting on now exist,
 * and the reasoning is the same for both: until a read could answer "has THIS
 * fan done it here", the step would have rendered UNDONE for someone who had,
 * which is a false statement about them.
 *
 *  - `boosted` → GET /api/v2/nomination-boosts/mine, the caller's own completed
 *    boosts across every nomination.
 *  - `pledged` → `useUserPledges` (GET /api/v2/pledges), the caller's whole
 *    pledge history, filtered through `pledgeStandsNow` (P6-R5): it ticks only
 *    while a pledge STANDS, so a revocation or a lapse UN-ticks it. A shrinking
 *    checklist is honest, and the re-offer is an invitation, never a claim that
 *    the fan failed.
 *
 * Both are batch reads over the fan's WHOLE history, which is what puts them in
 * the `stepsKnown` EXEMPT class below alongside `voted`.
 */
export type ChecklistStepId =
  | "voted"
  | "commented"
  | "topic"
  | "shared"
  | "boosted"
  | "pledged";

export interface Campaign {
  id: string;
  /**
   * The show this nomination sits on. OPTIONAL because the seeded demo rows
   * carry no real ids; a card without one shares as generic content rather than
   * naming a guest target it cannot identify.
   */
  podcastId?: string;
  /** `null`/absent for an X-less nominee. Carried only so a share can name them. */
  nomineeXHandle?: string | null;
  /**
   * The nominee's profiles.id. Present for every real row (the favourites feed
   * is profile-keyed) and absent on the seeded demo rows. It is what keys this
   * campaign's live-activity lookup, and the only identity an X-less nominee has.
   */
  nomineeProfileId?: string | null;
  /**
   * The nomination's public money position, ABSENT at zero — the same
   * empty-at-zero shape every other card surface receives (P6a's display law,
   * see lib/pledging/nominationTotals). Read off the podcast's nomination board,
   * which already returns both figures, so the dashboard applies the same
   * money-outranks-votes rule as /explore rather than a local approximation.
   */
  pledgeTotalCents?: number;
  boostTotalCents?: number;
  guestName: string;
  /** Raw external URL — components proxy at render time. Null → initials. */
  guestImageUrl: string | null;
  podcastName: string;
  podcastImageUrl: string;
  /** Real nomination page, slug-first: /podcasts/<slug>/guests/<guestKey>. */
  href: string;
  votes: number;
  /**
   * False while NO read has answered with this nomination's total yet.
   *
   * Required and explicit rather than inferred from `votes === 0`, because the
   * two are different claims and only one of them is safe to render: 0 says
   * "nobody wants this", which is a statement about a nomination this fan
   * chose to back. A card with `votesKnown: false` shows a shimmer in the
   * numeral slot and NEVER a zero, and it never drops the stat block either --
   * losing the block costs the card ~45px and smears the difference across the
   * row (the height law in the card redesign spec).
   *
   * Two reads can fill it: the whole-history batch (`POST
   * /api/v2/batch-vote-status` with `include_counts`), which answers for every
   * campaign, and the per-podcast board, which answers only for the top 100 of
   * each show. The batch wins where both do.
   */
  votesKnown: boolean;
  /**
   * Votes in the last 7 days. OPTIONAL because no shipping endpoint returns a
   * per-nomination weekly delta — the seeded demo carries one, live data does
   * not, and every surface that renders it hides the cell when it is absent
   * rather than printing a zero it cannot stand behind.
   */
  votesThisWeek?: number;
  /**
   * ISO timestamp of the fan's own vote, or null when the feed never recorded
   * one for this campaign (it pages at 10 rows, so a vote can be real and
   * still undated here). Components format it; they never invent it.
   */
  votedOn: string | null;
  /**
   * When each step happened, where it is known. A step can be done with no
   * date: `voted` and `boosted` come from batch reads and only the boost read
   * carries a timestamp, and the feed can resolve a step without one. The
   * drill-downs show the date when present and say nothing when absent.
   */
  stepDates?: Partial<Record<ChecklistStepId, string>>;
  steps: Record<ChecklistStepId, boolean>;
  /**
   * Why this fan's pledge on this campaign no longer stands, or `null` when it
   * does, or ABSENT when they never pledged here (P6a U7).
   *
   * Three-valued on purpose. The stat cell counts only STANDING pledges, so it
   * shrinks on a revocation; `spec:357` makes the drill-down the one place a
   * state may be labelled, and it can only label what it can see. `undefined`
   * keeps a fan who never pledged out of that list entirely, which `null` would
   * not.
   *
   * From `pledgeStateLabel`, so the wording has one source.
   */
  pledgeState?: string | null;
  /**
   * What this pledge is for, in cents (Ankit, 2026-08-13). The drill-down used to say
   * "You pledged" with no figure, which is the fan's own money withheld from the fan.
   *
   * Undefined wherever `pledgeState` is undefined — the two travel together, from the
   * same contract — so a row can never show an amount without the state that qualifies
   * it, or a state whose amount is a guess.
   */
  pledgeAmountCents?: number | null;
  /**
   * False when the fan's activity could not be resolved for this campaign —
   * the activity feed pages at 10 rows and keys nominees by `x_handle`, so a
   * long history or an X-less nominee leaves the steps genuinely UNKNOWN.
   * Unknown must not render as "not done": it would nag a fan to redo work
   * they have already done. Callers show the card without a checklist instead.
   *
   * NOTE `voted`, `boosted` and `pledged` are exempt: all three come from batch
   * reads over the fan's WHOLE history (batch-vote-status,
   * nomination-boosts/mine, and useUserPledges), so they are known even when the
   * paginated feed says nothing about this campaign. There were two; P6a made it
   * three.
   */
  stepsKnown: boolean;
  /** Detail behind the done steps — what the stat modals list. */
  myComment?: string;
  sharedOn?: string;
  myTopic?: string;
}

/** A row in "Updates on your campaigns". Actor names are FICTIONAL — real
 * supporters are never named in a prototype dataset (the match rule). */
export interface UpdateRow {
  id: string;
  kind: "vote" | "comment" | "milestone" | "topic";
  actorName: string | null;
  text: string;
  campaignId: string;
  timeAgo: string;
}

export interface WatchEpisode {
  id: string;
  title: string;
  podcastName: string;
  imageUrl: string;
  /** Where the row lands the fan — the show's page (episodes live there). */
  href: string;
  durationMin: number;
  takeawaysCount: number;
  factChecked: boolean;
  kind: "watchlist" | "favorite";
}

export interface DeliveredEpisode {
  guestName: string;
  guestImageUrl: string | null;
  podcastName: string;
  votedOn: string;
  airedOn: string;
  href: string;
}

export interface Suggestion {
  id: string;
  /** Absent on the seeded demo rows; a share falls back to a content target. */
  podcastId?: string;
  /** Needed to build a vote target; absent on the seeded demo rows. */
  podcastSlug?: string;
  nomineeXHandle?: string | null;
  /** Canonical identity — the only one an X-less nominee has. */
  nomineeProfileId?: string | null;
  /**
   * The nominee's profiles.slug. Carried for the VOTE TARGET: the nominate flow
   * locks the pair only when it can key the speaker, and its key is
   * `slug || x_handle` — so a handle-only target drops an X-less nominee into
   * the full picker from a card that knew exactly who they were.
   */
  nomineeSlug?: string | null;
  /** Absent at zero, same shape as Campaign's. The recommender returns no money
   *  figures today, so these are unset in practice and the card leads with votes. */
  pledgeTotalCents?: number;
  boostTotalCents?: number;
  guestName: string;
  guestImageUrl: string;
  podcastName: string;
  podcastImageUrl: string;
  votes: number;
  /** Mirrors the recommender's ranking sources (speaker / podcast / trending top-up). */
  reason: string;
  href: string;
}

export interface ActionRow {
  id: string;
  chip: string;
  label: string;
  detail: string;
  href: string;
}
