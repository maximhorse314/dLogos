import { and, desc, eq, getTableColumns, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { podcastPledgeEvents, podcastPledges, podcastPledgeTransactions, podcasts, profiles, verifiedOrganizations } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, type IdRef } from "@/db/bundle";
import type { PledgeContract, PledgeEvent, PledgeTransaction, VerifiedOrganization } from "@/interfaces/pledge";
import { mapPledgeRowToContract } from "@/lib/pledging/server";
import { pledgeRefusal } from "./refusal";
import { snakeRow } from "./rows";
import { iso } from "@/services/discovery/rows";

/**
 * THE BACKER'S CONTRACT READS: the pledge row as the contract mapper reads it (snake_case,
 * `lib/pledging/server.ts`), its ledger and its timeline, newest first. Scoped by the caller's
 * verified profile wherever a backer asks.
 */

export type PledgeRowData = Record<string, unknown> & { id: string; podcast_id: string; status: string };

/** One pledge row in the engine's shape, or null. `backerId` scopes it to its owner. */
export async function readPledgeRow(db: Db, { pledgeId, backerId }: { pledgeId: string; backerId?: string | null }): Promise<PledgeRowData | null> {
  const [row] = await db
    .select()
    .from(podcastPledges)
    .where(and(eq(podcastPledges.id, pledgeId), backerId ? eq(podcastPledges.backerId, backerId) : undefined))
    .limit(1);
  return row ? (snakeRow(podcastPledges, row) as PledgeRowData) : null;
}

export const pledgeContractOf = (row: Record<string, unknown>): PledgeContract => mapPledgeRowToContract(row as unknown as Parameters<typeof mapPledgeRowToContract>[0]);

type SpeakerMeta = { name: string | null; imageUrl: string | null };

/** The pledge row, the show's artwork and the nominee's name and image, joined by the nominee's profile id (a person's identity). */
const nominee = alias(profiles, "nominee");
const CONTRACT_SELECT = {
  pledge: podcastPledges,
  podcastImageUrl: podcasts.imageUrl,
  nomineeFirstName: nominee.firstName,
  nomineeLastName: nominee.lastName,
  nomineeImageUrl: nominee.imageUrl,
};

const speakerOf = (r: { nomineeFirstName: string | null; nomineeLastName: string | null; nomineeImageUrl: string | null }): SpeakerMeta => ({
  name: [r.nomineeFirstName, r.nomineeLastName].filter(Boolean).join(" ").trim() || null,
  imageUrl: r.nomineeImageUrl ?? null,
});

function enriched(row: Record<string, unknown>, podcastImageUrl: string | null, speaker: SpeakerMeta | undefined): PledgeContract {
  const contract = pledgeContractOf(row);
  contract.podcast_image_url = podcastImageUrl;
  if (speaker?.imageUrl) contract.guest_image_url = speaker.imageUrl;
  if (speaker?.name) contract.guest_name = speaker.name;
  return contract;
}

/** The pledge row's columns keyed by their SQL names: the engine's snake_case row, read the same awaited and inside JSON (`jsonFields`). */
const PLEDGE_COLUMNS = Object.values(getTableColumns(podcastPledges));
const PLEDGE_FIELDS = Object.fromEntries(PLEDGE_COLUMNS.map((c) => [c.name, c]));

/**
 * Every pledge of one backer, newest first, with the show's artwork and the nominee's name and image: a
 * builder (unawaited), so a page bundle reads it in its own statement. `profileId` is an id, or an
 * expression the statement resolves (`IdRef`: the home board's verified backer). Map with
 * `toBackerPledgeContract`; a bundle reads it with `jsonRows(…, BACKER_PLEDGES_ORDER)`.
 */
export function backerPledgeContractsQuery(db: Db, profileId: IdRef) {
  return db
    .select(
      jsonFields({
        ...PLEDGE_FIELDS,
        x_podcast_image_url: podcasts.imageUrl,
        x_nominee_first_name: nominee.firstName,
        x_nominee_last_name: nominee.lastName,
        x_nominee_image_url: nominee.imageUrl,
      }),
    )
    .from(podcastPledges)
    .leftJoin(podcasts, eq(podcasts.id, podcastPledges.podcastId))
    .leftJoin(nominee, eq(nominee.id, podcastPledges.nomineeProfileId))
    .where(eq(podcastPledges.backerId, profileId))
    .orderBy(desc(podcastPledges.createdAt));
}

/** `backerPledgeContractsQuery`'s order over its JSON rows (`jsonRows`: the subquery is `s`). */
export const BACKER_PLEDGES_ORDER = sql`s."created_at"::timestamptz desc`;

/** One row of `backerPledgeContractsQuery` (awaited or from a bundle's JSON) as the backer's contract. */
export function toBackerPledgeContract(raw: Record<string, unknown>): PledgeContract {
  const row: Record<string, unknown> = {};
  for (const column of PLEDGE_COLUMNS) row[column.name] = column.columnType === "PgTimestampString" ? iso(raw[column.name]) : raw[column.name];
  const meta = (key: string) => (raw[key] as string | null | undefined) ?? null;
  return enriched(row, meta("x_podcast_image_url"), speakerOf({ nomineeFirstName: meta("x_nominee_first_name"), nomineeLastName: meta("x_nominee_last_name"), nomineeImageUrl: meta("x_nominee_image_url") }));
}

/** Every pledge of one backer, newest first, with the show's artwork and the nominee's name and image. */
export async function listBackerPledgeContracts(db: Db, profileId: string): Promise<PledgeContract[]> {
  return ((await backerPledgeContractsQuery(db, profileId)) as Record<string, unknown>[]).map(toBackerPledgeContract);
}

/** A pledge's ledger, newest first. `pledgeId` may be an expression the statement resolves (`backerPledgeRef`). */
export async function listPledgeTransactions(db: Db, pledgeId: IdRef): Promise<PledgeTransaction[]> {
  const rows = await db.select().from(podcastPledgeTransactions).where(eq(podcastPledgeTransactions.pledgeId, pledgeId)).orderBy(desc(podcastPledgeTransactions.createdAt));
  return rows.map((r) => snakeRow(podcastPledgeTransactions, r) as unknown as PledgeTransaction);
}

/** A pledge's timeline, newest first (a missing description reads as its type). `pledgeId` as in `listPledgeTransactions`. */
export async function listPledgeEvents(db: Db, pledgeId: IdRef): Promise<PledgeEvent[]> {
  const rows = await db.select().from(podcastPledgeEvents).where(eq(podcastPledgeEvents.pledgeId, pledgeId)).orderBy(desc(podcastPledgeEvents.createdAt));
  return rows.map((r) => {
    const row = snakeRow(podcastPledgeEvents, r);
    return {
      id: row.id,
      pledge_id: row.pledge_id,
      event_type: row.event_type,
      description: (row.description as string | null) ?? row.event_type,
      created_at: row.created_at,
      payload: (row.payload as Record<string, unknown> | null) ?? {},
    } as PledgeEvent;
  });
}

export interface PledgeDetail {
  pledge: PledgeContract;
  transactions: PledgeTransaction[];
  events: PledgeEvent[];
}

/**
 * One of the backer's pledges as an id each statement resolves itself (`IdRef`, db/bundle.ts): `pledgeId`
 * when it is theirs; with `orLatest`, else their newest (the dashboard's default selection, the list's
 * first row). Null inside the statement when nothing matches, so a read keyed by it reads nothing: no
 * statement ever reads another backer's pledge, and none waits for another's answer.
 */
export function backerPledgeRef(profileId: string, pledgeId: string | null, orLatest = false): SQL {
  const own = pledgeId ? sql`(select ${podcastPledges.id} from ${podcastPledges} where ${and(eq(podcastPledges.id, pledgeId), eq(podcastPledges.backerId, profileId))})` : sql`null::uuid`;
  if (!orLatest) return own;
  const latest = sql`(select ${podcastPledges.id} from ${podcastPledges} where ${eq(podcastPledges.backerId, profileId)} order by ${podcastPledges.createdAt} desc limit 1)`;
  return sql`coalesce(${own}, ${latest})`;
}

/**
 * One of the backer's pledges with its ledger and timeline; someone else's or an unknown id is
 * `pledge_not_found`. One wave: the row, the ledger and the timeline are three statements in parallel,
 * each scoped to the backer inside itself (`backerPledgeRef`), so the ledger never waits for the row.
 * `pledge` is an id, or a `backerPledgeRef` (the dashboard's default selection).
 */
export async function readBackerPledgeDetail(db: Db, profileId: string, pledge: string | SQL): Promise<PledgeDetail> {
  const ref = typeof pledge === "string" ? backerPledgeRef(profileId, pledge) : pledge;
  const [[row], transactions, events] = await Promise.all([
    db
      .select(CONTRACT_SELECT)
      .from(podcastPledges)
      .leftJoin(podcasts, eq(podcasts.id, podcastPledges.podcastId))
      .leftJoin(nominee, eq(nominee.id, podcastPledges.nomineeProfileId))
      .where(and(eq(podcastPledges.id, ref), eq(podcastPledges.backerId, profileId)))
      .limit(1),
    listPledgeTransactions(db, ref),
    listPledgeEvents(db, ref),
  ]);
  if (!row) throw pledgeRefusal("pledge_not_found");
  const detail = enriched(snakeRow(podcastPledges, row.pledge), row.podcastImageUrl ?? null, speakerOf(row));
  return { pledge: detail, transactions, events };
}

/** The active verified organizations, largest raised first (the beneficiary directory). */
export async function listActiveOrganizations(db: Db): Promise<VerifiedOrganization[]> {
  const rows = await db.select().from(verifiedOrganizations).where(eq(verifiedOrganizations.isActive, true)).orderBy(desc(verifiedOrganizations.totalRaisedCents));
  return rows.map((r) => snakeRow(verifiedOrganizations, r) as unknown as VerifiedOrganization);
}
