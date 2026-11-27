import type { ReactElement } from "react";

export enum NotificationType {
  // Legacy values — kept so existing rows can still be rendered/read,
  // not written by v1.
  DLOGO_INFO = "DLOGO_INFO",
  SPEAKER_ACCEPTED = "SPEAKER_ACCEPTED",
  SPEAKER_REJECTED = "SPEAKER_REJECTED",
  // v1 values
  NOMINATION_SIGNED = "NOMINATION_SIGNED",
  NOMINATION_MILESTONE = "NOMINATION_MILESTONE",
  EPISODE_COMMENT_REPLY = "EPISODE_COMMENT_REPLY",
  // Pledging (P3). The first money-shaped notifications: nothing notified about
  // a pledge or a boost in-app before these.
  PLEDGE_AFFIRMED = "PLEDGE_AFFIRMED",
  PLEDGE_REVOKED = "PLEDGE_REVOKED",
  /**
   * Pledging lifecycle (P4). Five events a backer must be able to see IN THE APP even if their
   * email never arrives. Each also has an outbox row (D10), and the two are written separately on
   * purpose: the in-app row is the cheaper and more reliable of the two, so it must not depend on
   * the email having worked.
   *
   * `PLEDGE_CHARGE_FAILED` and `PLEDGE_REAFFIRMATION_REQUIRED` are the two that are ACTIONABLE —
   * the fan has to do something — which is why they are separate types rather than one generic
   * outcome row a reader would have to open to find out whether it needed them.
   */
  PLEDGE_RENEWED = "PLEDGE_RENEWED",
  PLEDGE_CHARGED = "PLEDGE_CHARGED",
  PLEDGE_CHARGE_FAILED = "PLEDGE_CHARGE_FAILED",
  PLEDGE_REAFFIRMATION_REQUIRED = "PLEDGE_REAFFIRMATION_REQUIRED",
  PLEDGING_CLOSED = "PLEDGING_CLOSED",
  /**
   * The first row a BOOST has ever produced. Boosts have charged real money in
   * production since 20260512 and notified nobody in-app: the inventory gap the
   * rich-notifications round closes, and the reason the Boosts filter exists.
   *
   * Named for the fact rather than the act ("recorded", not "boosted") for the
   * reason every other money type here is: the row is written when the webhook
   * sees the payment land, not when the fan pressed the button, and those are
   * different moments.
   */
  BOOST_RECORDED = "BOOST_RECORDED",
}

/**
 * The type values a writer actually produces today, as a value not a type, so
 * `renderCopy`'s coverage can be iterated by a test rather than trusted.
 *
 * The three legacy members above are deliberately absent: nothing has written
 * them since v1, they carry no metadata shape, and holding them to the
 * "every live type resolves to a real title and a real href" bar would mean
 * inventing a destination for a row that cannot exist.
 */
export const LIVE_NOTIFICATION_TYPES = [
  NotificationType.NOMINATION_SIGNED,
  NotificationType.NOMINATION_MILESTONE,
  NotificationType.EPISODE_COMMENT_REPLY,
  NotificationType.PLEDGE_AFFIRMED,
  NotificationType.PLEDGE_REVOKED,
  NotificationType.PLEDGE_RENEWED,
  NotificationType.PLEDGE_CHARGED,
  NotificationType.PLEDGE_CHARGE_FAILED,
  NotificationType.PLEDGE_REAFFIRMATION_REQUIRED,
  NotificationType.PLEDGING_CLOSED,
  NotificationType.BOOST_RECORDED,
] as const;

export enum Severity {
  Low = "LOW",
  High = "HIGH",
}

// Metadata payloads written by v1 triggers / fan-out edge function.
export interface NominationSignedMetadata {
  podcast_id: string;
  podcast_slug: string;
  podcast_name: string;
  x_handle: string; // canonical: lowercase, no @
  guest_name: string | null;
  /** Written on NOMINATION_SIGNED rows since BLD-2483; absent on older rows and milestones. */
  nominee_profile_id?: string | null;
}

export interface NominationMilestoneMetadata extends NominationSignedMetadata {
  threshold: number;
  signature_count: number;
}

export interface EpisodeCommentReplyMetadata {
  podcast_slug: string;
  episode_slug: string;
  episode_title: string;
  replier_name: string | null;
  comment_excerpt: string; // parent comment, first ~80 chars
}

/**
 * Carried by BOTH `PLEDGE_AFFIRMED` and `PLEDGE_REVOKED` (P3). One shape, because
 * the two rows name the same facts and only the verb differs — a second identical
 * interface would be two places to forget to change.
 *
 * `total_amount_cents` is a SNAPSHOT of what was authorized at the moment of the
 * notification, not a pointer to the pledge's current total. A notification is a
 * record of something that happened; re-resolving it later would let an old row
 * silently restate a new number.
 */
export interface PledgeNotificationMetadata {
  pledge_id: string;
  podcast_id: string;
  podcast_slug: string;
  podcast_name: string;
  nominee_name: string | null;
  total_amount_cents: number;
}

/**
 * The boost row's payload, deliberately SHAPED LIKE `PledgeNotificationMetadata`
 * so one enrichment path serves both: same `podcast_id`, same `podcast_name`,
 * same `nominee_name`, and the amount under the same key. Only the identifier
 * differs, because a boost is not a pledge and `boost_id` must not be readable
 * as one.
 *
 * TWO FIELDS THE PLEDGE SHAPE DOES NOT CARRY, and both are here because the
 * producer already holds them:
 *  - `nominee_profile_id` — written at insert time, so the avatar needs no join
 *    at all and an X-less nominee resolves like any other. This is the identity
 *    the handle-keyed nomination rows cannot supply (g55, and the @null bug).
 *  - `nominee_slug` — the canonical guest URL segment, so the href never has to
 *    be built out of a handle that may be null.
 *
 * `total_amount_cents` is a SNAPSHOT for the same reason the pledge one is.
 */
export interface BoostNotificationMetadata {
  boost_id: string;
  podcast_id: string;
  podcast_slug: string;
  podcast_name: string;
  nominee_name: string | null;
  nominee_profile_id: string | null;
  nominee_slug: string | null;
  total_amount_cents: number;
}

/**
 * DECORATIVE assets resolved on the READ path and attached to a row by
 * `lib/notifications/enrichNotifications.ts`. Never persisted.
 *
 * THE LINE THIS SIDE OF THE ROW MUST NOT CROSS: anything that is part of the
 * CLAIM — the amount, the nominee's name, the show's name — stays the snapshot
 * in `metadata`, because a notification records what happened and a joined value
 * re-resolves at render time, letting an old row restate a number or a name that
 * has since changed. Assets are images and a link-safe slug: if they drift, a
 * face changes, not a fact.
 *
 * Every field is nullable and a null is a normal outcome, not an error: the row
 * renders initials and links the show. See the enrichment module for why the
 * nominee half is best-effort for nomination rows specifically.
 */
export interface NotificationAssets {
  /** Render-ready (proxied) speaker avatar. */
  nominee_image: string | null;
  /** Render-ready (proxied) podcast artwork. */
  podcast_image: string | null;
  /** `profiles.slug`, the canonical guest URL segment. */
  nominee_slug: string | null;
}

export type V1NotificationMetadata =
  | NominationSignedMetadata
  | NominationMilestoneMetadata
  | EpisodeCommentReplyMetadata
  | PledgeNotificationMetadata
  | BoostNotificationMetadata;

// Row shape returned by /api/v2/notifications.
export interface NotificationRow {
  id: number;
  type: NotificationType;
  severity: Severity;
  message: string | null;
  metadata: V1NotificationMetadata | Record<string, unknown> | null;
  read: boolean;
  read_at: string | null;
  created_at: string;
  /**
   * Attached by the read path, absent everywhere else. Optional on purpose: a
   * row that never went through enrichment (a test fixture, a realtime payload
   * applied directly) is a valid row that renders with initials.
   */
  assets?: NotificationAssets | null;
}

// Legacy interface preserved for the dropdown in components/Notifications.tsx
// (not touched in v1). Do not use for new code.
//
// `metadata` is intentionally `any`-shaped here so the legacy file's
// `notification.metadata.logo.id` access keeps compiling without
// requiring edits to the legacy dropdown. v1 code uses
// `V1NotificationMetadata` above for type safety.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LegacyNotificationMetadata = Record<string, any>;

export interface Notification {
  id: number;
  title: string;
  severity: Severity;
  avatar: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  message: string | ((props?: any) => ReactElement);
  type: NotificationType;
  read: boolean;
  onClick: () => void;
  created_at: Date;
  metadata?: LegacyNotificationMetadata;
  updated_at: Date;
}
