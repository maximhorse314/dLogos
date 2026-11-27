// `PledgeCause` and the `causes` field are gone with the `pledge_causes` table:
// a pledge names a single verified recipient organization, and the cause list was
// a parallel, unenforced way to describe the same thing. Beneficiary choice now
// lives entirely in `recipient_organization_id`.

// SplitPresetId / PledgeSplitPreset are gone with the send-now presets (D1): every
// pledge is 0 now / 100 later, so there is nothing left to choose between.
// PledgeIntentType keeps BOTH values because retry.ts still returns "payment".
export type PledgeIntentType = "payment" | "setup";

/**
 * One curated link on an organization, in the shape `profiles.social_links` uses: a label and a
 * URL. Socials and arbitrary links (annual report, charity rating) share the one list because
 * each entry carries its own label.
 */
export interface OrganizationSocialLink {
  name: string;
  url: string;
}

/**
 * Which curated image column a write targets: the organization's mark, or the cause photograph
 * behind it. One name shared by the admin route, its hook and the editor, so the three cannot
 * drift into three spellings of the same two values.
 */
export type OrganizationImageSlot = "logo" | "backdrop";

export interface VerifiedOrganization {
  id: string;
  /** The LEGAL name off the EIN record. Unique, immutable through the admin editor. */
  name: string;
  /**
   * The admin-curated presentation name, or absent/null to use `name`. Optional in the type
   * because a database that has not applied `20260818090000` yet returns rows without the
   * column — every read of an organization is `select("*")`, so the row simply arrives narrower.
   */
  display_name?: string | null;
  website_url: string;
  display_description: string;
  /** Long-form mission copy, curated only. Never written by every.org enrichment. */
  long_description?: string | null;
  /** Curated socials/links as [{name, url}]. Never written by every.org enrichment. */
  social_links?: OrganizationSocialLink[] | null;
  cause_category?: string | null;
  ein?: string | null;
  is_active: boolean;
  is_501c3_verified: boolean;
  total_raised_cents: number;
  total_backers_count: number;
  /** Cloudinary-hosted logo URL mirrored from every.org */
  image_url?: string | null;
  /**
   * The cause photograph behind the beneficiary card's logo plate. Absent on a database that
   * has not applied `20260818100000`, and NULL means "paint the gradient", which is the
   * designed no-image state rather than a hole.
   *
   * FILLED BY ENRICHMENT SINCE 2026-08-19 (founder's ruling) from every.org's `coverImageUrl`,
   * fill-empty only, so an admin-set backdrop still wins. It was curated-only before that; see
   * `lib/pledging/enrichOrganization.ts` for the policy and what it gives up.
   */
  backdrop_image_url?: string | null;
  /** every.org slug for future re-syncs and the Donate Link fallback path */
  every_org_slug?: string | null;
  /** Full https://www.every.org/<slug> URL */
  every_org_profile_url?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type PledgeStatus = "pending" | "confirmed" | "failed" | "expired" | "canceled" | "refunded";
/**
 * `charging` is the CHARGE MUTEX (P4). The database has admitted it since P0, and the pair
 * CHECK has admitted `(confirmed, charging)` for just as long; TypeScript was one value
 * behind and compiled only because the two places mentioning the string treated it as a bare
 * `string` inside an array.
 *
 * It is the state a pledge occupies between `claim_pledge_for_charge` succeeding and Stripe
 * answering, and that is what closes the cross-run double charge: the claim transitions the
 * row out of the selectable set BEFORE the Stripe call, so a second batch run cannot match
 * it, and an UNKNOWN outcome deliberately leaves the row here, where no automated path will
 * touch it and `pledge_stale_charge_reservations()` surfaces it for a human.
 *
 * Adding the member is a forcing function rather than bookkeeping: it makes tsc name every
 * switch and every `Record` keyed on this type.
 */
export type ConditionalPledgeStatus =
  | "none"
  | "active"
  | "scheduled_for_charge"
  | "charging"
  | "charged"
  | "failed"
  | "expired"
  | "canceled"
  | "refunded";

/**
 * THE 16 (status, conditional_status) PAIRS THE DATABASE ADMITS — the TypeScript mirror of
 * `podcast_pledges_status_pair_check`, defined once here and asserted equal to the migration by
 * `lib/pledging/__tests__/p4UnionAgreement.test.ts`.
 *
 * It exists because a writer that computes a pair the CHECK rejects raises 23514 at UPDATE time,
 * and that error lands in the worst possible place: in the Stripe webhook it is a non-2xx, so the
 * event is redelivered forever against work already done; in the admin refund route it is a 500
 * AFTER the money has left, and the operator reads a failure about a refund that succeeded. A
 * writer that can consult the set instead refuses BEFORE the write and records the refusal.
 *
 * THE SET IS A FIXPOINT OVER WRITERS, NOT A DESIGN. Do not add a pair to make a write land: find
 * the writer that produced it, decide whether that writer is correct, and if it is, add the pair to
 * the migration WITH its provenance and let this mirror follow. Two earlier attempts to enumerate
 * this by reasoning each left a hole one writer-step away.
 */
export const ADMITTED_PLEDGE_STATE_PAIRS: ReadonlyArray<
  readonly [PledgeStatus, ConditionalPledgeStatus]
> = [
  ["pending", "none"],
  ["confirmed", "active"],
  ["confirmed", "scheduled_for_charge"],
  ["confirmed", "charging"],
  ["confirmed", "charged"],
  ["confirmed", "failed"],
  ["confirmed", "expired"],
  ["confirmed", "canceled"],
  ["confirmed", "refunded"],
  ["failed", "failed"],
  ["expired", "expired"],
  ["canceled", "canceled"],
  ["refunded", "charged"],
  ["refunded", "canceled"],
  ["refunded", "expired"],
  ["refunded", "refunded"],
];

/** `status|conditional_status`, the key both the mirror and the migration parser compare on. */
export function pledgeStatePairKey(
  status: PledgeStatus,
  conditionalStatus: ConditionalPledgeStatus
): string {
  return `${status}|${conditionalStatus}`;
}

const ADMITTED_PLEDGE_STATE_PAIR_KEYS: ReadonlySet<string> = new Set(
  ADMITTED_PLEDGE_STATE_PAIRS.map(([status, conditional]) => pledgeStatePairKey(status, conditional))
);

/** Whether the database will accept this pair. The single source every writer's guard consults. */
export function isAdmittedPledgeStatePair(
  status: PledgeStatus,
  conditionalStatus: ConditionalPledgeStatus
): boolean {
  return ADMITTED_PLEDGE_STATE_PAIR_KEYS.has(pledgeStatePairKey(status, conditionalStatus));
}

export interface PodcastPledge {
  id: string;
  podcast_id: string;
  /** Canonical nominee identity. `x_handle` is the legacy attribute; an X-less nominee has only this. */
  nominee_profile_id?: string | null;
  x_handle?: string | null;
  backer_id?: string | null;
  /** The money column. `amount_cents` was a legacy duplicate and is retired. */
  total_amount_cents: number;
  currency: string;
  status: PledgeStatus;
  stripe_payment_intent_id?: string | null;
  is_public: boolean;
  customer_email?: string | null;
  customer_name?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * What a surface may OFFER on a pledge. Every flag is derived server-side from the row, so a
 * button that cannot legally land is never rendered; the route re-checks regardless, because
 * this is advice to a renderer and not an authorization.
 *
 * The four P4 additions each answer a state that previously had no action at all: an expired
 * pledge could only be looked at, and a pledge whose card brand changed had no way back.
 */
export interface PledgeAllowedActions {
  can_cancel_later: boolean;
  can_retry: boolean;
  can_refund: boolean;
  can_pledge_more: boolean;
  /** R4: one renewal, and only while the pledge is live and its terms are current. */
  can_renew: boolean;
  /** Post-lapse reactivation. Its own writer with its own guard, never a relaxed arm-once. */
  can_reactivate: boolean;
  /** R3: a card-brand change voided the cardholder agreement, so the fan re-affirms. */
  can_reaffirm: boolean;
  /** Decline recovery: a fresh SetupIntent on the same pledge, terms unchanged. */
  can_update_card: boolean;
}

export interface PledgeContract {
  id: string;
  podcast_id: string;
  podcast_name: string;
  podcast_slug: string;
  guest_name: string;
  /**
   * Canonical nominee identity (S9). Every nominee has a profile row; only some
   * have an X handle, so this — not `guest_x_handle` — is what a pledge is keyed
   * and grouped by. Null for a podcast-level ("general") pledge.
   */
  nominee_profile_id: string | null;
  guest_x_handle?: string | null;
  total_amount_cents: number;
  send_now_amount_cents: number;
  send_later_amount_cents: number;
  split_now_percent: number;
  split_later_percent: number;
  fee_cents: number;
  /**
   * What the backer directs to the charity: `total_amount_cents - fee_cents` (D3).
   * Stored and CHECK-enforced rather than recomputed per surface, because it is the
   * figure the consent text authorizes and the figure a remittance has to match.
   */
  earmark_cents: number;
  currency: string;
  recipient_organization_id?: string | null;
  recipient_organization_name?: string | null;
  /** Snapshotted at draft time; the charity's identifier in the recipient-of-record chain. */
  recipient_organization_ein?: string | null;
  /**
   * The operative affirmed consent row (P2). Null on a draft and after any material
   * redraft. P4's charge claim requires it non-null.
   */
  current_consent_id?: string | null;
  status: PledgeStatus;
  conditional_status: ConditionalPledgeStatus;
  /**
   * READ FROM THE ROW, always (S23). A renewed pledge makes `PLEDGE_EXPIRY_WINDOW_DAYS` a
   * lie, and P4 is the phase that creates renewed pledges, so any surface deriving this
   * date from the constant would state a deadline the consent does not.
   *
   * NULLABLE, and the null is the point (P5-R7). The mapper used to fill a missing column with
   * `now + 90 days`, which made the leak invisible: every surface rendered a plausible date and
   * none of them could tell it had been invented. A null means the window is genuinely unassigned,
   * and a surface must say so rather than name a day. `components/pledges/pledgeWindow.ts` owns
   * that answer. `formatConsentDate` still refuses null at the type level, deliberately: it
   * composes the hashed consent preimage, and "Invalid Date" inside a legal artifact is worse than
   * a compile error.
   */
  expires_at: string | null;
  /**
   * A revocation the fan asked for that could not be applied yet, because a charge was in
   * flight when they asked (R6 of the contract). It is honoured by the charge-outcome
   * handler: a decline goes straight to revoked, a success records an anomaly instead of
   * pretending either answer.
   */
  revocation_requested_at?: string | null;
  /** R4: 0 or 1, DB-capped. The 180-day ceiling is arithmetic the renewal RPC does. */
  renewal_count?: number;
  /** R3: set by the card-brand-change listener; the claim refuses while it is set. */
  reaffirmation_required_at?: string | null;
  reaffirmation_reason?: string | null;
  created_at: string;
  updated_at?: string;
  release_verified_at?: string | null;
  episode_url?: string | null;
  is_public: boolean;
  latest_error_message?: string | null;
  retry_required?: boolean;
  conditional_charge_attempt_count?: number;
  send_now_disbursed_at?: string | null;
  send_now_disbursement_reference?: string | null;
  send_later_disbursed_at?: string | null;
  send_later_disbursement_reference?: string | null;
  /** Resolved from the podcasts table at query time — not stored on the pledge row. */
  podcast_image_url?: string | null;
  /** Resolved from the profiles table via x_handle at query time. */
  guest_image_url?: string | null;
  consent_render_snapshot?: {
    consent_text: string;
    send_now_amount_cents: number;
    send_later_amount_cents: number;
    fee_cents: number;
    recipient_organization_name: string;
    expires_at: string;
    split_now_percent: number;
    split_later_percent: number;
    /**
     * v2 fields (P2). Optional because a snapshot written under
     * `consent_text_version` "split-pledge-v1" genuinely does not have them: that
     * affirmation named no earmark and no beneficiary assignment. A reader showing
     * confirmed terms must treat absence as "not part of what they agreed to",
     * never as zero.
     */
    consent_text_version?: string;
    total_amount_cents?: number;
    earmark_cents?: number;
    beneficiary_assignment_id?: string;
    beneficiary_ein?: string | null;
    is_public?: boolean;
  } | null;
  allowed_actions?: PledgeAllowedActions;
}

/**
 * Who chose a beneficiary, as the fan-facing "Chosen by" label states it. Set per
 * beneficiary by a dLogos admin (20261008100000). A row with no value derives it from
 * `set_by_role`: podcaster -> show, otherwise dLogos.
 */
export type BeneficiaryChosenBy = "dlogos" | "speaker" | "show" | "fans";

export const BENEFICIARY_CHOSEN_BY_VALUES: readonly BeneficiaryChosenBy[] = [
  "dlogos",
  "speaker",
  "show",
  "fans",
];

/** A nomination (or show default) holds at most this many beneficiaries. */
export const MAX_NOMINATION_BENEFICIARIES = 3;

/**
 * A nomination's beneficiary assignment (D4).
 *
 * Set by a dLogos admin today; `set_by_role` carries the podcaster case from day one so
 * the surface that renders it can tell the fan WHO chose, and so a later podcaster
 * hand-off needs no schema change. A NULL `nominee_profile_id` is the podcast-level
 * default that every nomination on that show falls back to.
 */
export interface NominationBeneficiary {
  id: string;
  podcast_id: string;
  nominee_profile_id: string | null;
  organization_id: string;
  organization_name_snapshot: string;
  organization_ein_snapshot: string | null;
  set_by?: string | null;
  set_by_role: "admin" | "podcaster";
  /** 1-3, display order. Position 1 is the default a pledge falls back to. */
  position?: number;
  chosen_by?: BeneficiaryChosenBy | null;
  created_at: string;
  updated_at?: string | null;
}

/**
 * What the resolver returns, and what the pledge row's recipient columns are written
 * from. The client never supplies any of it.
 */
export interface ResolvedBeneficiary {
  /**
   * `nomination_beneficiaries.id`, hashed into the consent text so a later change is
   * provable.
   *
   * NULL ONLY FOR THE GLOBAL DEFAULT, which is an `app_configs` row rather than an
   * assignment row, so there is no id to name until one is materialized. Nothing on
   * the money path is allowed to keep that null: `materializeNominationBeneficiary`
   * (lib/pledging/service.ts) writes the real row at the pledge chokepoint and hands
   * back a `MaterializedBeneficiary`, whose id is non-null by type. The read-only
   * card is the one surface that legitimately sees the null.
   */
  assignment_id: string | null;
  set_by_role: "admin" | "podcaster";
  /** 1-3. The global default is always 1. The resolvers always set it; absent reads as 1. */
  position?: number;
  /** Already derived by the resolvers. Absent reads as derived from `set_by_role`. */
  chosen_by?: BeneficiaryChosenBy;
  /** True when the resolved assignment row is the show's default (a NULL nominee). */
  is_podcast_default: boolean;
  /**
   * WHICH TIER ANSWERED, relative to the nomination that was asked about.
   *
   * `nomination` means the assignment row is keyed to this exact nomination — the
   * only tier that needs no materialization. `podcast_default` and `global_default`
   * are both INHERITED, and inheritance is what the freeze cannot pin, so both are
   * materialized into a real per-nomination row the moment a pledge is prepared.
   */
  source: BeneficiarySource;
  organization: VerifiedOrganization;
  organization_name_snapshot: string;
  organization_ein_snapshot: string | null;
}

/** Which tier of the beneficiary chain answered. See `ResolvedBeneficiary.source`. */
export type BeneficiarySource = "nomination" | "podcast_default" | "global_default";

/** The public beneficiary read: `GET /api/v2/podcasts/[id]/beneficiary`. */
export interface PublicBeneficiaryResponse {
  organization: {
    id: string;
    /**
     * The FROZEN SNAPSHOT name — the legal name the consent text will name, so the card and
     * the consent must read identically on it.
     */
    name: string;
    /**
     * The live row's curated presentation name, when an admin set one. The card renders
     * `display_name || name`; the consent preimage keeps using `name`, which is the whole
     * reason these are two fields.
     */
    display_name?: string | null;
    ein: string | null;
    website_url: string;
    display_description: string;
    long_description?: string | null;
    social_links?: OrganizationSocialLink[] | null;
    image_url?: string | null;
    /**
     * The cause photograph for the card's imagery window. `null` when unset OR when the database
     * has not applied `20260818100000` yet — both mean the same thing to the card, which paints
     * its gradient.
     */
    backdrop_image_url?: string | null;
  };
  /**
   * `null` when the nomination is resolving through the GLOBAL DEFAULT, which has no
   * assignment row until a pledge is prepared. The card does not read it; the pledge
   * flow only uses it to key an idempotency attempt, and falls back to the
   * organization id.
   */
  assignment_id: string | null;
  set_by_role: "admin" | "podcaster";
  /** 1-3. Absent (an older payload) reads as 1. */
  position?: number;
  /** Absent (an older payload) reads as derived from `set_by_role`. */
  chosen_by?: BeneficiaryChosenBy;
}

/**
 * The public read with every beneficiary the fan can pick from. The top-level fields are
 * the PRIMARY (position 1), unchanged for older readers; `beneficiaries` lists all of
 * them, primary first.
 */
export interface PublicBeneficiaryListResponse extends PublicBeneficiaryResponse {
  /** Absent on an older payload, which means the top-level fields are the only option. */
  beneficiaries?: PublicBeneficiaryResponse[];
}

export type PledgeTransactionType = "send_now_charge" | "send_later_charge" | "refund";
export type PledgeTransactionStatus = "pending" | "succeeded" | "failed";

export interface PledgeTransaction {
  id: string;
  pledge_id: string;
  transaction_type: PledgeTransactionType;
  amount_cents: number;
  status: PledgeTransactionStatus;
  created_at: string;
  updated_at?: string;
  failure_code?: string | null;
  failure_message?: string | null;
  stripe_payment_intent_id?: string | null;
  stripe_refund_id?: string | null;
}

export interface PledgeEvent {
  id: string;
  pledge_id: string;
  event_type:
    | "pledge_created"
    | "send_now_charge_succeeded"
    | "later_portion_activated"
    | "release_verified"
    | "later_charge_attempted"
    | "later_charge_succeeded"
    | "later_charge_failed"
    | "later_charge_canceled"
    | "later_charge_expired"
    | "send_now_disbursed"
    | "send_later_disbursed"
    | "refund_issued"
    | "org_suggestion_submitted"
    | "reminder_day_60_sent"
    | "reminder_day_170_sent"
    /**
     * P3, R4. `recordPledgeConsent` wrote no event, so the single most consequential
     * thing a backer does was invisible in the timeline the dashboard renders: a pledge
     * went from drafted to affirmed with nothing recording that it happened.
     *
     * This is the ONLY value P3 adds. `communication_enqueued` / `communication_failed`
     * were considered and dropped: `podcast_pledge_communications` already IS the record
     * of what was said and whether it left, and mirroring each send into an append-only
     * events table with different mutability rules would double-write one fact into two
     * places that can then disagree. A unified timeline UNIONs the two tables instead.
     */
    | "consent_affirmed"
    /**
     * P4 adds exactly four, each because no existing value states the fact and the fact is
     * one an operator or a dispute would need to read off the timeline.
     *
     * `pledge_renewed` / `pledge_reactivated` — two different transitions with two different
     * authorities (a live pledge extending its window; a lapsed one coming back), and both
     * change `expires_at`, which is the date every receipt cites.
     * `pledge_closed_by_admin` — carries the closure REASON (R1). The revocation it causes
     * is recorded separately, so the two halves of an admin-close read apart.
     * `reaffirmation_required` — R3. Nothing else marks a pledge as needing a fresh
     * affirmation, and the claim refuses on it, so a timeline without it would show a
     * pledge that silently stopped being chargeable.
     *
     * REJECTED, with reasons, so the next phase does not re-litigate them: `episode_confirmed`
     * (`release_verified` already means exactly this), `charge_claimed`
     * (`later_charge_attempted` covers it and the attempt key goes in the payload), a
     * refund-partial value (`refund_issued` plus the refund id in the payload, one event per
     * refund row), and an expiry value (`later_charge_expired` is unchanged by the sweeper's
     * move to writing both axes).
     */
    | "pledge_renewed"
    | "pledge_reactivated"
    | "pledge_closed_by_admin"
    | "reaffirmation_required";
  description: string;
  created_at: string;
  payload?: Record<string, unknown>;
}

/**
 * WHAT a communication is. Mirrors the `kind` CHECK on
 * `podcast_pledge_communications` — the two lists are asserted equal by
 * `lib/pledging/__tests__/communicationsContract.test.ts`, because S13 is exactly this
 * lesson: `event_type` was bare TEXT with its union living only in TypeScript, and it went
 * unconstrained in the database for months.
 *
 * P3 ships renderers for the first two only. The rest are DECLARED so P4 adds content
 * without a second CHECK migration, and declaring them is inert by construction: a kind
 * with no entry in `TEMPLATE_KEY_BY_KIND` cannot be rendered, so
 * `enqueuePledgeCommunication` refuses it and no row can exist.
 */
export type PledgeCommunicationKind =
  // Live in P3.
  | "pledge_affirmed"
  | "pledge_revoked"
  // Declared for P4 (D6 renewal, D9 admin-close, §8.2 pre-charge and decline recovery).
  | "pledge_renewal_reminder"
  | "pledge_expired"
  | "pledge_pre_charge_notice"
  | "pledge_charge_succeeded"
  | "pledge_charge_failed"
  | "pledge_pledging_closed";

/**
 * Delivery state. Mirrors the `status` CHECK.
 *
 * `accepted` is the success terminal and the word is chosen carefully (R3): it means
 * Resend accepted the API call. No bounce or complaint webhook exists in this repo, so
 * delivery is NOT knowable and "sent" or "delivered" would be a claim nothing can support.
 * `provider_message_id` is stored so confirmation can land later.
 *
 * `sending` is the mutex, the same role `reserved` plays in
 * `podcast_pledge_charge_attempts` and `charging` will play in P4's charge claim.
 * `suppressed` is a row that was recorded but deliberately never dispatched, most often
 * because the backer has no usable address — recorded rather than skipped, so D10's
 * "readable from the dashboard even if email fails" holds in its strongest form.
 */
export type PledgeCommunicationStatus =
  | "pending"
  | "sending"
  | "accepted"
  | "failed"
  | "suppressed"
  | "canceled";

/**
 * One outbox row. The INSERT is both the receipt and the delivery intent, which is the
 * transactional-outbox property and the reason there is no second table to fall out of
 * sync with this one.
 *
 * The content columns are frozen after insert by a column-scoped trigger (`PLD03`); the
 * delivery columns mutate; DELETE is refused outright.
 */
export interface PledgeCommunication {
  id: string;
  pledge_id: string;
  kind: PledgeCommunicationKind;
  idempotency_key: string;

  /**
   * A SNAPSHOT (D12), never re-resolved through the FK at send time: the address at the
   * time is the fact, and a completed pledge is retained after its profile is deleted.
   */
  recipient_email: string | null;
  recipient_name: string | null;
  recipient_profile_id: string | null;

  template_key: string;
  template_version: string;
  subject: string;
  body_html: string;
  body_text: string;
  render_snapshot: Record<string, unknown>;
  content_hash: string;

  consent_id: string | null;

  status: PledgeCommunicationStatus;
  attempts: number;
  next_attempt_at: string;
  claimed_at: string | null;
  accepted_at: string | null;
  last_error: string | null;
  provider_message_id: string | null;
  suppression_reason: string | null;

  created_at: string;
  updated_at: string;
}

export interface OrganizationSuggestionPayload {
  organization_name: string;
  website_url: string;
  reason?: string;
  podcast_id?: string;
  podcast_name?: string;
  guest_name?: string;
}

export interface OrganizationSuggestion extends OrganizationSuggestionPayload {
  id: string;
  created_at: string;
  status: "pending" | "approved" | "rejected";
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  slack_notified_at?: string | null;
}

export interface AdminReleaseQueueItem {
  nomination_key: string;
  podcast_id: string;
  podcast_name: string;
  podcast_slug: string;
  guest_name: string;
  guest_x_handle?: string | null;
  pledge_count: number;
  active_later_amount_cents: number;
  release_verified_at?: string | null;
  episode_url?: string | null;
  latest_created_at: string;
  pledge_ids: string[];
}

/**
 * One row per org in the "send-now pending" disbursement queue. Aggregated
 * across every confirmed pledge whose send_now portion hasn't been marked
 * disbursed yet. Not episode-scoped — send-now becomes disbursable the
 * moment the pledge confirms.
 */
export interface SendNowDisbursementQueueItem {
  organization_id: string;
  organization_name: string;
  organization_image_url?: string | null;
  pledge_count: number;
  /** Gross send_now amount across all pending pledges. */
  gross_cents: number;
  /** Net amount after proportional fee deduction — what actually gets ACH'd. */
  net_cents: number;
  /** Oldest pledge in the batch, so admins can see how long funds have been waiting. */
  oldest_pending_at: string;
  pledge_ids: string[];
}

/**
 * One row per (nomination, org) pair in the "send-later pending" queue.
 * Only populated after conditional_status=charged (i.e. the admin ran
 * charge-later after verifying release). Grouped by episode + beneficiary
 * so each batch is one ACH.
 */
export interface SendLaterDisbursementQueueItem {
  /** `<podcast_id>::<x_handle|general>` — same shape as the release queue */
  nomination_key: string;
  podcast_id: string;
  podcast_name: string;
  podcast_slug: string;
  guest_name: string;
  guest_x_handle?: string | null;
  organization_id: string;
  organization_name: string;
  organization_image_url?: string | null;
  pledge_count: number;
  gross_cents: number;
  net_cents: number;
  charged_at: string;
  pledge_ids: string[];
}

export interface DisbursementQueues {
  send_now: SendNowDisbursementQueueItem[];
  send_later: SendLaterDisbursementQueueItem[];
}

export interface PledgeStats {
  total_amount_cents: number;
  pledge_count: number;
  unique_backers: number;
  /**
   * How many of those backers chose NOT to be named, measured directly.
   *
   * NEVER derive this by subtracting the leaderboard's size from `unique_backers`. The two
   * come from DIFFERENT predicates -- `pledge_counts_publicly` includes `(confirmed, failed)`
   * and `pledge_on_leaderboard` does not, and the board lists each null-backer pledge
   * separately -- so the difference is not a privacy figure. Reported as one, it describes a
   * named backer whose charge declined as having chosen privacy.
   */
  private_backer_count: number;
}

export interface RecentPledge {
  display_name: string;
  initials: string;
  amount_cents: number;
  created_at: string;
  recipient_organization_name?: string | null;
}

export interface RecentPledgesResponse {
  pledges: RecentPledge[];
  totals: {
    total_fans: number;
    total_amount_cents: number;
    total_pledges: number;
  };
}

export interface PreparedPledgeIntent {
  client_secret: string;
  pledge_id: string;
  intent_type: PledgeIntentType;
  expires_at?: string;
  /**
   * The operative consent sentence, exactly as the server composed and stored it.
   *
   * Additive and optional: the flow can render this verbatim instead of composing the
   * same sentence a second time from the same parts. Both sides composing it is how a
   * fan ends up refused at the confirm step over a difference they cannot see (a live
   * organization name against its frozen snapshot, a locally derived expiry against the
   * row's). The confirm route re-derives from the row either way and verifies whatever
   * the client echoes, so nothing depends on the client using this.
   */
  consent_text?: string;
}

export interface PledgeStatusResponse {
  status: PledgeStatus;
  conditional_status: ConditionalPledgeStatus;
  latest_transaction_status?: PledgeTransactionStatus;
  retry_required?: boolean;
}
