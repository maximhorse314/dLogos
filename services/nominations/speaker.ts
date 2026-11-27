import { and, count, desc, eq, sql } from "drizzle-orm";
import { nominationSignatures as ns, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, type IdRef } from "@/db/bundle";
import { renderableImage } from "@/lib/images/renderable";
import { notHidden } from "./hidden";
import type { SpeakerStats, SpeakerTopFan } from "./types";

const ofSpeaker = (nomineeProfileId: IdRef) => and(eq(ns.nomineeProfileId, nomineeProfileId), notHidden(ns.podcastId, ns.nomineeProfileId));

/**
 * A person's three stat cells: the shows they are nominated on, every signature (private ones
 * counted, never named), and their distinct fans (a profile, else an address). Hidden nominations
 * are left out.
 */
export async function getSpeakerStats(db: Db, input: { nomineeProfileId: string }): Promise<SpeakerStats> {
  const [row] = await speakerStatsQuery(db, input);
  return toSpeakerStats(row);
}

/** `getSpeakerStats`' builder (unawaited, `db/bundle.ts`): one row. `nomineeProfileId` in hand or an `IdRef`. Map with `toSpeakerStats`. */
export function speakerStatsQuery(db: Db, { nomineeProfileId }: { nomineeProfileId: IdRef }) {
  return db
    .select({
      shows: sql<number>`count(distinct ${ns.podcastId})::int`.as("shows"),
      signatures: sql<number>`count(*)::int`.as("signatures"),
      fans: sql<number>`count(distinct coalesce(${ns.signerId}::text, lower(${ns.email})))::int`.as("fans"),
    })
    .from(ns)
    .where(ofSpeaker(nomineeProfileId));
}

/** One `speakerStatsQuery` row (awaited or from a bundle's JSON; none reads as zeros). */
export function toSpeakerStats(row: { shows?: unknown; signatures?: unknown; fans?: unknown } | null | undefined): SpeakerStats {
  return { activeNominations: Number(row?.shows ?? 0), totalSignatures: Number(row?.signatures ?? 0), fanCount: Number(row?.fans ?? 0) };
}

export const EMPTY_SPEAKER_STATS: SpeakerStats = { activeNominations: 0, totalSignatures: 0, fanCount: 0 };

/**
 * A person's Featured Fans: the profiles that signed the most of their nominations, counting public
 * signatures only (the tally names its fan, so a private vote stays out of it). Newest fan first on
 * a tie. `total` is every fan on the board.
 */
export async function listSpeakerTopFans(db: Db, input: { nomineeProfileId: string; limit: number }): Promise<{ fans: SpeakerTopFan[]; total: number }> {
  const { rows, total } = speakerTopFansQuery(db, input);
  const [fans, [counted]] = await Promise.all([rows, db.select({ n: total }).from(sql`(select 1) as one`)]);
  return { fans: fans.map(toSpeakerTopFan), total: Number(counted?.n ?? 0) };
}

/**
 * `listSpeakerTopFans`' builder (unawaited, `db/bundle.ts`): the board's first `limit` fans, in two
 * steps (the tally ranked and cut, then `n` numbering only those rows), and the board's size as a
 * scalar the statement runs once. `nomineeProfileId` in hand or an `IdRef`. Map each row with
 * `toSpeakerTopFan`.
 */
export function speakerTopFansQuery(db: Db, input: { nomineeProfileId: IdRef; limit: number }) {
  const where = and(ofSpeaker(input.nomineeProfileId), eq(ns.isPublic, true), sql`${ns.signerId} is not null`);
  const signatures = count().as("signatures");
  const lastAt = sql<string>`max(${ns.createdAt})`.as("last_at");
  const tally = db
    .select({ signerId: ns.signerId, signatures, lastAt, displayName: sql<string | null>`(array_agg(${ns.displayName} order by ${ns.createdAt} desc))[1]`.as("display_name") })
    .from(ns)
    .where(where)
    .groupBy(ns.signerId)
    .as("tally");
  const limit = Math.min(Math.max(1, Math.trunc(input.limit)), 50);
  const page = db
    .select({
      id: profiles.id,
      slug: profiles.slug,
      firstName: profiles.firstName,
      lastName: profiles.lastName,
      imageUrl: profiles.imageUrl,
      displayName: tally.displayName,
      signatures: sql<number>`${tally.signatures}::int`.as("signatures"),
      lastAt: sql`${tally.lastAt}`.as("last_at_sort"),
    })
    .from(tally)
    .innerJoin(profiles, eq(profiles.id, tally.signerId))
    .orderBy(desc(tally.signatures), desc(tally.lastAt), profiles.id)
    .limit(limit)
    .as("page");
  const rows = db
    .select({
      ...jsonFields({ id: page.id, slug: page.slug, firstName: page.firstName, lastName: page.lastName, imageUrl: page.imageUrl }),
      displayName: sql<string | null>`${page.displayName}`.as("displayName"),
      signatures: page.signatures,
      n: sql<number>`row_number() over (order by ${page.signatures} desc, ${page.lastAt} desc, ${page.id})`.as("n"),
    })
    .from(page)
    .orderBy(desc(page.signatures), desc(page.lastAt), page.id);
  return { rows, total: sql<number>`(select count(distinct ${ns.signerId}) from ${ns} where ${where})::int` };
}

type TopFanRaw = { id: string; slug: string; firstName: string | null; lastName: string | null; imageUrl: string | null; displayName: string | null; signatures: unknown };

/** One `speakerTopFansQuery` row (awaited or from a bundle's JSON) as a Featured Fan. */
export function toSpeakerTopFan(raw: unknown): SpeakerTopFan {
  const r = raw as TopFanRaw;
  return {
    profileId: r.id,
    slug: r.slug,
    name: r.displayName?.trim() || [r.firstName, r.lastName].filter(Boolean).join(" ").trim() || "Supporter",
    firstName: r.firstName,
    lastName: r.lastName,
    imageUrl: renderableImage(r.imageUrl, "person"),
    signatureCount: Number(r.signatures),
  };
}
