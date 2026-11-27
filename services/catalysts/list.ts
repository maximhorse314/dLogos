import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { countOf, jsonObject, pageOf, rowColumns, type IdRef } from "@/db/bundle";
import { nominationCatalystRallies as rallies, nominationCatalystResearch as research, nominationCatalysts as nc, profiles } from "@/db/schema";
import { catalystPath } from "@/lib/catalysts/paths";
import { resolvePerson } from "@/services/profiles";
import { nominationKeys, type NominationRef } from "@/services/nominations/pairKeys";
import type { CatalystProfileSummary, CatalystsPage, NominationCatalyst, SocialLink } from "./types";
import { iso } from "./db";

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

/** A catalyst row as the builder carries it: the columns, with the profile and the raw link fields the mapper reads. */
interface CatalystJsonRow {
  id: string;
  podcast_id: string;
  x_handle: string;
  name: string;
  image_url: string | null;
  social_url: string | null;
  social_links: unknown;
  descriptor: string | null;
  comment: string | null;
  supported: boolean | null;
  support_proof_url: string | null;
  rally_count: number;
  display_order: number;
  created_at: string | null;
  claimed_at: string | null;
  invited_at: string | null;
  catalyst_profile_id: string | null;
  profile: CatalystProfileSummary | null;
}

/**
 * THE CATALYST LIST (builder, `db/bundle.ts`): a nomination's catalysts with each one's linked
 * profile and rally count, supported first, then display order, then oldest; the first `limit`
 * rows (at most `MAX_CATALYSTS`). Rows map through `toCatalystRow`.
 */
export function catalystsQuery(db: Db, { podcastId, nomineeProfileId, limit = MAX_CATALYSTS }: { podcastId: IdRef; nomineeProfileId: IdRef; limit?: number }) {
  const where = and(eq(nc.podcastId, podcastId), eq(nc.nomineeProfileId, nomineeProfileId));
  const page = db
    .select({ id: nc.id, supported: nc.supported, position: nc.displayOrder, at: nc.createdAt })
    .from(nc)
    .where(where)
    .orderBy(desc(nc.supported), asc(nc.displayOrder), asc(nc.createdAt), asc(nc.id))
    .limit(Math.min(Math.max(1, Math.trunc(limit)), MAX_CATALYSTS))
    .as("page");
  const order = [desc(page.supported), asc(page.position), asc(page.at), asc(page.id)];
  const row = jsonObject({
    id: nc.id,
    podcast_id: nc.podcastId,
    x_handle: nc.xHandle,
    name: nc.name,
    image_url: nc.imageUrl,
    social_url: nc.socialUrl,
    social_links: nc.socialLinks,
    descriptor: nc.descriptor,
    comment: nc.comment,
    supported: nc.supported,
    support_proof_url: nc.supportProofUrl,
    rally_count: sql`(select count(*)::int from ${rallies} where ${rallies.catalystId} = ${nc.id})`,
    display_order: nc.displayOrder,
    created_at: nc.createdAt,
    claimed_at: nc.claimedAt,
    invited_at: nc.invitedAt,
    catalyst_profile_id: nc.catalystProfileId,
    profile: sql`case when ${profiles.id} is not null then ${jsonObject({
      id: profiles.id,
      slug: profiles.slug,
      first_name: profiles.firstName,
      last_name: profiles.lastName,
      x_handle: profiles.xHandle,
      image_url: profiles.imageUrl,
      bio: profiles.bio,
      x_follower_count: profiles.xFollowerCount,
    })} end`,
  });
  return db
    .select(rowColumns(row, order, countOf(nc, where)))
    .from(page)
    .innerJoin(nc, eq(nc.id, page.id))
    .leftJoin(profiles, eq(profiles.id, nc.catalystProfileId))
    .orderBy(...order);
}

/** A builder row (`{ row }`, awaited or in `jsonRows`) as the page and the API read it: links filled from `social_url`, the catalyst's page, ISO times. */
export function toCatalystRow({ row: r }: { row: CatalystJsonRow }): NominationCatalyst {
  return {
    id: r.id,
    podcast_id: r.podcast_id,
    x_handle: r.x_handle,
    name: r.name,
    image_url: r.image_url,
    social_url: r.social_url,
    social_links: socialLinksOf(r.social_links, r.social_url),
    descriptor: r.descriptor,
    comment: r.comment,
    supported: !!r.supported,
    support_proof_url: r.support_proof_url,
    rally_count: r.rally_count,
    display_order: r.display_order,
    created_at: iso(r.created_at) as string,
    claimed_at: iso(r.claimed_at),
    catalyst_path: catalystPathOf({ supported: r.supported, invitedAt: r.invited_at }, r.profile),
    catalyst_profile_id: r.catalyst_profile_id,
    profile: r.profile,
  };
}

/** The catalysts' first page and the list's total, for "Show more" (`catalystsQuery`): one statement. */
export async function listCatalysts(db: Db, input: NominationRef & { limit?: number }): Promise<CatalystsPage> {
  const { rows, total } = pageOf(await catalystsQuery(db, { ...nominationKeys(input), limit: input.limit }), (raw) => toCatalystRow(raw as { row: CatalystJsonRow }));
  return { catalysts: rows, total };
}

/** Where on-demand research stands for a nomination (`running`, `done`, ...), or null when it never ran. */
export async function getResearchStatus(db: Db, pair: { podcastId: string; nomineeProfileId: string }): Promise<string | null> {
  const [row] = await db
    .select({ status: research.status })
    .from(research)
    .where(and(eq(research.podcastId, pair.podcastId), eq(research.nomineeProfileId, pair.nomineeProfileId)))
    .limit(1);
  return row?.status ?? null;
}

/**
 * A nomination's catalysts and where research stands, for the share step's tags (its poll while
 * research runs). `nominee` is the guest's profile slug (or id); an unknown one is an empty list.
 */
export async function readPairCatalysts(db: Db, { podcastId, nominee }: { podcastId: string; nominee: string }): Promise<{ catalysts: NominationCatalyst[]; researchStatus: string | null }> {
  const person = await resolvePerson(db, nominee);
  if (!person) return { catalysts: [], researchStatus: null };
  const pair = { podcastId, nomineeProfileId: person.id };
  const [{ catalysts }, researchStatus] = await Promise.all([listCatalysts(db, pair), getResearchStatus(db, pair)]);
  return { catalysts, researchStatus };
}
