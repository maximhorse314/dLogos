import { eq } from "drizzle-orm";
import { podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { NominationFacts } from "@/lib/share-templates/builders";
import type { FanMark, PledgeBeneficiary } from "@/lib/share-templates/shared/types";
import { resolvePersonImage } from "@/lib/share-templates/shared/resolve";
import { findBeneficiariesBySlug, getNominationPagePledging, getPublicPledgeStats } from "@/services/pledges";
import { toPublicBeneficiaryList } from "@/lib/pledging/beneficiary";
import { toPledgeLeaderboard, type PledgeLeaderboardRow } from "@/lib/pledging/leaderboard";
import { organizationDisplayName, organizationLogoUrl } from "@/lib/pledging/organizationLogo";
import { formatPledgeMoney } from "@/lib/nominate/pledgeLogic";

export type HubPledgeParts = Required<Pick<NominationFacts, "pledge" | "pledgeBacker">>;

/**
 * A NOMINATION'S PLEDGE POSITION, FOR THE ADMIN HUB'S CARD GALLERY.
 *
 * The gallery used to hand every nomination an empty position on the grounds that "pledging is
 * dark, so no pledge exists". That stopped being true on 2026-10-08, and every money tile then read
 * "No pledge on this nomination yet" over a nomination with real pledges. These are the same three
 * reads the page's Pledges section makes (the stats, the named-backer board, the cause), through the
 * pledge engine's services, so the gallery and the page cannot disagree about the money.
 *
 * Read on the server (`hubCards`) because the stats are service-role only. Throws on a failed read:
 * the caller answers an error rather than drawing an empty position over real pledges.
 */
export async function loadHubPledgeParts(db: Db, { podcastId, profileId }: { podcastId: string; profileId: string }): Promise<HubPledgeParts> {
  const [[podcast], [profile], stats] = await Promise.all([
    db.select({ slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1),
    db.select({ slug: profiles.slug }).from(profiles).where(eq(profiles.id, profileId)).limit(1),
    getPublicPledgeStats(db, { podcastId, nomineeProfileId: profileId }),
  ]);
  const podcastSlug = podcast?.slug ?? null;
  const nomineeSlug = profile?.slug ?? null;

  const [board, causes] =
    podcastSlug && nomineeSlug
      ? await Promise.all([
          getNominationPagePledging(db, { podcastSlug, nomineeSlug, limit: 10 }).then((r) => r.board),
          findBeneficiariesBySlug(db, { podcastSlug, nomineeSlug }).then((list) => {
            // No cause is a configured state, not a failure (the page's own loader reads it the same way).
            const cause = list ? toPublicBeneficiaryList(list) : null;
            return (cause ? (cause.beneficiaries?.length ? cause.beneficiaries : [cause]) : []) as CauseRow[];
          }),
        ])
      : [[], []];

  return pledgePartsFrom({ stats: stats as unknown as Record<string, unknown>, board, causes });
}

type CauseRow = { organization: { name: string; display_name?: string | null; image_url?: string | null } };

/** bigints arrive as strings. */
const whole = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

/**
 * The pure half. The position follows the page's display law: a total travels with its backer
 * count or not at all (D7), and there is no $0 card. The backer card draws the board's lead backer
 * exactly as they are listed publicly; a nomination whose backers all chose privacy names nobody and
 * states no individual amount.
 */
export function pledgePartsFrom(input: { stats: Record<string, unknown> | null; board: PledgeLeaderboardRow[]; causes: CauseRow[] }): HubPledgeParts {
  const total = whole(input.stats?.total_amount_cents);
  const backerCount = whole(input.stats?.unique_backers);
  const hasPosition = total > 0 && backerCount > 0;

  const primary = input.causes[0]?.organization ?? null;
  const beneficiary: PledgeBeneficiary | null = primary
    ? { name: organizationDisplayName(primary), logoUrl: organizationLogoUrl(primary.image_url) }
    : null;

  const entries = hasPosition ? toPledgeLeaderboard(input.board).entries : [];
  const mark = (entry: (typeof entries)[number]): FanMark => ({
    name: entry.display_name,
    imageUrl: resolvePersonImage(entry.avatar_url),
  });
  const newestFirst = [...entries].sort((a, b) => String(b.first_pledged_at ?? "").localeCompare(String(a.first_pledged_at ?? "")));
  const lead = entries.find((entry) => entry.total_amount_cents > 0) ?? null;

  return {
    pledge: {
      totalAmountCents: hasPosition ? total : null,
      backerCount: hasPosition ? backerCount : null,
      backers: newestFirst.map(mark),
      privateBackerCount: hasPosition ? whole(input.stats?.private_backer_count) : null,
      beneficiary,
    },
    pledgeBacker: lead ? { amountLabel: formatPledgeMoney(lead.total_amount_cents), backerName: lead.display_name } : { amountLabel: null, backerName: null },
  };
}
