// FROZEN ORACLE (2026-10-20): the pre-builder implementation, kept only so the parity test
// (nominationBundles.pglite.ts) proves the builders return the same bytes. Never import it from app code.
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationCatalystRallies as rallies, nominationCatalysts as nc, profiles } from "@/db/schema";
import { logEvent } from "@/lib/errors";
import { catalystPath } from "@/lib/catalysts/paths";
import type { CatalystProfileSummary, CatalystsPage, NominationCatalyst, SocialLink } from "@/services/catalysts/types";
import { iso } from "@/services/catalysts/db";

/** The longest list one read returns (the route's admin callers once read every row). */
export const MAX_CATALYSTS = 100;

function inferPlatform(url: string): SocialLink["platform"] {
  const u = url.toLowerCase();
  if (u.includes("twitter.com") || u.includes("x.com")) return "x";
  if (u.includes("linkedin.com")) return "linkedin";
  if (u.includes("instagram.com")) return "instagram";
  if (u.includes("youtube.com") || u.includes("youtu.be")) return "youtube";
  if (u.includes("threads.net")) return "threads";
  if (u.includes("facebook.com") || u.includes("fb.com")) return "facebook";
  if (u.includes("tiktok.com")) return "tiktok";
  if (u.includes("github.com")) return "github";
  if (u.includes("discord.com") || u.includes("discord.gg")) return "discord";
  return "website";
}

/** The row's links, or one link inferred from the older single `social_url`. */
export function socialLinksOf(links: unknown, socialUrl: string | null | undefined): SocialLink[] {
  const raw: SocialLink[] = Array.isArray(links) ? links : [];
  return raw.length === 0 && socialUrl ? [{ platform: inferPlatform(socialUrl), url: socialUrl }] : raw;
}

/** Only an invited or championing catalyst with a linked profile has a page (`page.ts`). */
export function catalystPathOf(
  row: { supported: boolean | null | undefined; invitedAt: string | null | undefined },
  profile: { x_handle: string | null; slug: string | null } | null | undefined,
): string | null {
  return (row.supported || row.invitedAt) && profile ? catalystPath(profile) : null;
}

/**
 * THE CATALYST LIST (core): a nomination's catalysts with each one's linked profile, supported
 * first, then display order, then oldest; the first `limit` rows (at most `MAX_CATALYSTS`) and the
 * list's total for "Show more". Rallies are counted for the rows read only; a failed rally count
 * reads as zero. A row with no links gets one from `social_url`. `timed` wraps each query for the
 * caller's per-read logging.
 */
export async function listCatalysts(
  db: Db,
  {
    podcastId,
    nomineeProfileId,
    limit = MAX_CATALYSTS,
    timed = (_label, query) => Promise.resolve(query),
  }: { podcastId: string; nomineeProfileId: string; limit?: number; timed?: <T>(label: string, query: PromiseLike<T>) => Promise<T> },
): Promise<CatalystsPage> {
  const subject = and(eq(nc.podcastId, podcastId), eq(nc.nomineeProfileId, nomineeProfileId));
  const [rows, [total]] = await Promise.all([
    timed(
      "catalysts:list",
      db
        .select({
          id: nc.id,
          podcastId: nc.podcastId,
          xHandle: nc.xHandle,
          name: nc.name,
          imageUrl: nc.imageUrl,
          socialUrl: nc.socialUrl,
          socialLinks: nc.socialLinks,
          descriptor: nc.descriptor,
          comment: nc.comment,
          supported: nc.supported,
          supportProofUrl: nc.supportProofUrl,
          displayOrder: nc.displayOrder,
          createdAt: nc.createdAt,
          claimedAt: nc.claimedAt,
          invitedAt: nc.invitedAt,
          catalystProfileId: nc.catalystProfileId,
          profileId: profiles.id,
          profileSlug: profiles.slug,
          profileFirstName: profiles.firstName,
          profileLastName: profiles.lastName,
          profileXHandle: profiles.xHandle,
          profileImageUrl: profiles.imageUrl,
          profileBio: profiles.bio,
          profileFollowers: profiles.xFollowerCount,
        })
        .from(nc)
        .leftJoin(profiles, eq(profiles.id, nc.catalystProfileId))
        .where(subject)
        .orderBy(desc(nc.supported), asc(nc.displayOrder), asc(nc.createdAt), asc(nc.id))
        .limit(Math.min(Math.max(1, Math.trunc(limit)), MAX_CATALYSTS)),
    ),
    timed("catalysts:count", db.select({ n: count() }).from(nc).where(subject)),
  ]);

  const rallyCounts = new Map<string, number>();
  if (rows.length > 0) {
    try {
      const counted = await timed(
        "catalysts:rallies",
        db
          .select({ catalystId: rallies.catalystId, n: count() })
          .from(rallies)
          .where(inArray(rallies.catalystId, rows.map((r) => r.id)))
          .groupBy(rallies.catalystId),
      );
      for (const { catalystId, n } of counted) rallyCounts.set(catalystId, n);
    } catch (error) {
      logEvent("warn", "[catalysts] rally counts failed", { podcastId, nomineeProfileId, error });
    }
  }

  const catalysts = rows.map((r): NominationCatalyst => {
    const profile: CatalystProfileSummary | null = r.profileId
      ? {
          id: r.profileId,
          slug: r.profileSlug,
          first_name: r.profileFirstName,
          last_name: r.profileLastName,
          x_handle: r.profileXHandle,
          image_url: r.profileImageUrl,
          bio: r.profileBio,
          x_follower_count: r.profileFollowers,
        }
      : null;
    return {
      id: r.id,
      podcast_id: r.podcastId,
      x_handle: r.xHandle as string,
      name: r.name,
      image_url: r.imageUrl,
      social_url: r.socialUrl,
      social_links: socialLinksOf(r.socialLinks, r.socialUrl),
      descriptor: r.descriptor,
      comment: r.comment,
      supported: !!r.supported,
      support_proof_url: r.supportProofUrl,
      rally_count: rallyCounts.get(r.id) ?? 0,
      display_order: r.displayOrder as number,
      created_at: iso(r.createdAt) as string,
      claimed_at: iso(r.claimedAt),
      catalyst_path: catalystPathOf({ supported: r.supported, invitedAt: r.invitedAt }, profile),
      catalyst_profile_id: r.catalystProfileId,
      profile,
    };
  });
  return { catalysts, total: total?.n ?? catalysts.length };
}
