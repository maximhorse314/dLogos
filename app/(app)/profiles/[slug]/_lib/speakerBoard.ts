import { nominationBadge, type NominationBadge, type NominationList, type SpeakerStats as ServiceSpeakerStats, type SpeakerTopFan as ServiceTopFan } from "@/services/nominations";
import type { NominationBoostTotals, NominationPledgeTotals } from "@/lib/pledging/nominationTotals";
import { aggregateTotals } from "@/lib/pledging/nominationTotals";

/**
 * THE SPEAKER VIEW'S BOARD, STATS AND FANS as its components render them (the shapes the Pages
 * `KOLProfileView` read from `/api/v2/speakers/*`), built from `services/nominations`'
 * `listSpeakerNominations`, `getSpeakerStats` and `listSpeakerTopFans` plus the pledge engine's totals.
 */

export interface SpeakerNominationSignature {
  id: string;
  display_name: string;
  comment: string | null;
  created_at: string | null;
  signer?: { id: string; slug: string | null; image_url: string | null };
}

export interface SpeakerNomination {
  podcast_id: string;
  votes_count: number;
  first_signed_at: string | null;
  latest_signed_at: string | null;
  /** The public pledge position, ABSENT when it has none (both figures or neither). */
  pledge_total_cents?: number;
  pledge_backer_count?: number;
  boost_total_cents?: number;
  boost_backer_count?: number;
  podcast?: { id: string; name: string; slug: string; image_url: string | null } | null;
  /** The status badge: the admin's status and the detected appearance (`nominationBadge`). */
  badge?: NominationBadge | null;
  signatures?: SpeakerNominationSignature[];
}

export interface SpeakerNominationsData {
  nominations: SpeakerNomination[];
  /** Everything pledged behind this speaker across every show; null when there is none. */
  pledge_summary: { total_amount_cents: number; nomination_count: number } | null;
  pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean };
}

export interface SpeakerStats {
  active_nominations: number;
  total_signatures: number;
  fan_count: number;
}

export interface SpeakerTopFan {
  signer_id: string;
  display_name: string;
  is_public: true;
  signature_count: number;
  signer: { id: string; slug: string; image_url: string | null };
}

export const EMPTY_SPEAKER_STATS: SpeakerStats = { active_nominations: 0, total_signatures: 0, fan_count: 0 };

export function emptySpeakerNominations(limit: number): SpeakerNominationsData {
  return { nominations: [], pledge_summary: null, pagination: { page: 1, limit, total: 0, totalPages: 0, hasMore: false } };
}

/** The board rows with their money, and the speaker's pledge line over every shown show. */
export function toSpeakerBoard(
  list: NominationList,
  money: { pledges: NominationPledgeTotals; boosts: NominationBoostTotals },
  nomineeProfileId: string,
  limit: number,
  hiddenPodcastIds: readonly string[],
): SpeakerNominationsData {
  const nominations = list.rows.map((r): SpeakerNomination => {
    const pledged = money.pledges.totalsFor(r.podcast.id, nomineeProfileId);
    const boosted = money.boosts.totalsFor(r.podcast.id, nomineeProfileId);
    return {
      podcast_id: r.podcast.id,
      votes_count: r.votes,
      first_signed_at: r.firstVoteAt,
      latest_signed_at: r.lastVoteAt,
      ...(pledged ? { pledge_total_cents: pledged.totalAmountCents, pledge_backer_count: pledged.backerCount } : {}),
      ...(boosted ? { boost_total_cents: boosted.totalAmountCents, boost_backer_count: boosted.boosterCount } : {}),
      podcast: { id: r.podcast.id, name: r.podcast.name, slug: r.podcast.slug, image_url: r.podcast.imageUrl },
      badge: nominationBadge(r),
      signatures: (r.signatures ?? []).map((s) => ({
        id: s.id,
        display_name: s.name,
        comment: s.comment,
        created_at: s.createdAt,
        ...(s.signer ? { signer: { id: s.signer.id, slug: s.signer.slug, image_url: s.signer.imageUrl } } : {}),
      })),
    };
  });
  const totalPages = Math.ceil(list.total / limit);
  return {
    nominations,
    pledge_summary: speakerPledgeSummary(money.pledges, hiddenPodcastIds),
    pagination: { page: 1, limit, total: list.total, totalPages, hasMore: totalPages > 1 },
  };
}

/** Everything pledged behind the speaker on a show where their nomination is not hidden: the engine's
 *  speaker-wide totals, never a sum over the page (the hero's pledge line). Null when there is none. */
export function speakerPledgeSummary(pledges: NominationPledgeTotals, hiddenPodcastIds: readonly string[]): SpeakerNominationsData["pledge_summary"] {
  const hidden = new Set(hiddenPodcastIds);
  const summary = aggregateTotals(pledges.all().filter((t) => !hidden.has(t.podcastId)));
  return summary ? { total_amount_cents: summary.totalAmountCents, nomination_count: summary.nominationCount } : null;
}

export const toSpeakerStats = (s: ServiceSpeakerStats): SpeakerStats => ({
  active_nominations: s.activeNominations,
  total_signatures: s.totalSignatures,
  fan_count: s.fanCount,
});

export const toSpeakerTopFans = (fans: ServiceTopFan[]): SpeakerTopFan[] =>
  fans.map((f) => ({
    signer_id: f.profileId,
    display_name: f.name,
    is_public: true,
    signature_count: f.signatureCount,
    signer: { id: f.profileId, slug: f.slug, image_url: f.imageUrl },
  }));
