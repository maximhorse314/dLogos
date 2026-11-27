import { buildSupporterRows, type SupporterRow, type SupporterSort } from "@/lib/nomination/supporterRows";
import { NOMINATION_PAGE_LIMITS } from "@/lib/nomination/pageLimits";
import { formatCents } from "@/lib/pledging/shared";

/** The vote card's rotating list (`islands/SupportersRotator`): rows on screen at once. */
export const SUPPORTERS_VISIBLE = 3;
/** How long the list holds before it moves up one row. */
export const SUPPORTERS_ROTATE_MS = 1200;
/** The slide itself. */
export const SUPPORTERS_SLIDE_MS = 350;
/** Fixed row height and the gap under it; a step moves exactly one of each. */
export const SUPPORTER_ROW_PX = 40;
export const SUPPORTER_GAP_PX = 14;

/** The orders the vote card's list offers — "Top backers" only with pledging on for the page
 *  (with it off every pledged total is zero, so it would sort by nothing). */
export function railSupporterSorts(pledgeReady: boolean): SupporterSort[] {
  return pledgeReady ? ["recent", "boosters", "pledgers"] : ["recent", "boosters"];
}

/**
 * A requested order (URL param or client swap state), clamped to one the rail offers.
 *
 * With no valid request, the list opens on Pledgers once pledging is live and someone public
 * has pledged: pledged money is the social proof the card leads with. Otherwise Recent.
 */
export function parseRailSort(raw: unknown, pledgeReady: boolean, hasPledges = false): SupporterSort {
  if (railSupporterSorts(pledgeReady).includes(raw as SupporterSort)) return raw as SupporterSort;
  return pledgeReady && hasPledges ? "pledgers" : "recent";
}

/** Whether the page's pledge stats row has any backer who is listed publicly. */
export function hasPublicPledges(stats: Record<string, unknown> | null | undefined): boolean {
  if (!stats) return false;
  const backers = Number(stats.unique_backers ?? 0);
  const hidden = Number(stats.private_backer_count ?? 0);
  return Number.isFinite(backers) && Number.isFinite(hidden) && backers - hidden > 0;
}

/**
 * The vote card's supporters rows, every order — the Pages route's `supporterRows` memo
 * (index.tsx), lifted verbatim into a pure function so the server can build it.
 *
 * Boost/pledge amounts for a visible signer come from the signature row itself
 * (`boosted`/`boost_amount_cents`/`boosted_at`, `pledged`/`pledge_amount_cents`/`pledged_at`), each
 * stamped with the money's own time, never the vote's `created_at`; the ranked,
 * capped boost list and pledge board only contribute people who never signed,
 * and are filtered against the signers already carrying their amount so no
 * contribution is counted twice.
 */
export function buildRailSupporters(
  sources: { signatures: any[]; boosts: any[]; board: any[] },
  sort: SupporterSort,
): SupporterRow[] {
  const publicSignatures = (sources.signatures ?? []).filter((s) => s.is_public !== false);
  const signatureProfileId = (s: any): string | null => s.signer_id || s.signer?.id || null;

  const visibleBoosted = new Set(
    publicSignatures.filter((s) => s.boosted && signatureProfileId(s)).map((s) => signatureProfileId(s) as string),
  );
  const visiblePledged = new Set(
    publicSignatures.filter((s) => s.pledged && signatureProfileId(s)).map((s) => signatureProfileId(s) as string),
  );

  return buildSupporterRows(
    {
      signatures: publicSignatures.map((s) => ({
        id: s.id,
        profileId: signatureProfileId(s),
        displayName: s.display_name || s.first_name || "Anonymous",
        avatarUrl: s.signer?.avatar_url ?? undefined,
        createdAt: (s.created_at as string | null) ?? null,
        comment: s.comment ?? null,
        signatureNumber: s.signature_number ?? null,
      })),
      boosts: [
        ...publicSignatures
          .filter((s) => s.boosted && s.boost_amount_cents)
          .map((s) => ({
            id: `sig-boost:${s.id}`,
            profileId: signatureProfileId(s),
            displayName: s.display_name || s.first_name || "Supporter",
            avatarUrl: s.signer?.avatar_url ?? undefined,
            amountCents: s.boost_amount_cents ?? 0,
            at: (s.boosted_at as string | null) ?? null,
          })),
        ...(sources.boosts ?? [])
          .filter((b) => !b.profile_id || !visibleBoosted.has(b.profile_id))
          .map((b) => ({
            id: b.id,
            profileId: b.profile_id,
            displayName: b.display_name || "Supporter",
            avatarUrl: b.avatar_url,
            amountCents: b.amount_cents,
            at: b.paid_at,
          })),
      ],
      pledges: [
        ...publicSignatures
          .filter((s) => s.pledged && s.pledge_amount_cents)
          .map((s) => ({
            id: `sig-pledge:${s.id}`,
            profileId: signatureProfileId(s),
            displayName: s.display_name || s.first_name || "A backer",
            avatarUrl: s.signer?.avatar_url ?? undefined,
            amountCents: s.pledge_amount_cents ?? 0,
            at: (s.pledged_at as string | null) ?? null,
          })),
        ...(sources.board ?? [])
          .filter((entry) => !entry.backer_id || !visiblePledged.has(entry.backer_id))
          .map((entry) => ({
            id: `${entry.backer_id ?? entry.rank}`,
            profileId: entry.backer_id,
            displayName: entry.display_name,
            avatarUrl: entry.avatar_url,
            amountCents: Number(entry.total_amount_cents) || 0,
            at: entry.first_pledged_at,
          })),
      ],
    },
    sort,
    NOMINATION_PAGE_LIMITS.stickySupportersRail,
  );
}

/**
 * The line under a name, suited to the order (the original's `supporterDetail`,
 * `RecentVotesList.tsx`): the money the order ranks by, or the vote's ordinal on the
 * recent list. A supporter with no vote of theirs on the list (a booster or backer who
 * voted privately, or not at all) shows what they gave instead.
 */
export function supporterDetail(row: SupporterRow, sort: SupporterSort, pledgingOn: boolean): string | null {
  const boosted = row.boostCents > 0 ? `${formatCents(row.boostCents)} boosted` : null;
  const pledged = pledgingOn && row.pledgeCents > 0 ? `${formatCents(row.pledgeCents)} pledged` : null;
  if (sort === "boosters") return boosted;
  if (sort === "pledgers") return pledged;
  if (row.signatureNumber && row.signatureNumber > 0) {
    return `Voter #${row.signatureNumber.toLocaleString("en-US")}`;
  }
  return pledged ?? boosted;
}
