// FROZEN ORACLE (2026-10-21, base c8695cf4c): the pre-refactor backer reads (`services/pledges` contract.ts
// `readBackerPledgeDetail`, reads.ts `getPledgesDashboard` + `listNomineeSlugs`), kept only so the parity test
// (viewerPages.pglite.ts) proves the one-wave reads return the same bytes. Never import it from app code.
import { and, desc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { podcastPledgeEvents, podcastPledges, podcastPledgeTransactions, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { PledgeContract, PledgeEvent, PledgeTransaction, VerifiedOrganization } from "@/interfaces/pledge";
import { listActiveOrganizations, listBackerPledgeContracts, pledgeContractOf, type PledgeDetail } from "@/services/pledges/contract";
import { pledgeRefusal } from "@/services/pledges/refusal";
import { snakeRow } from "@/services/pledges/rows";

type SpeakerMeta = { name: string | null; imageUrl: string | null };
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

/** A pledge's ledger, newest first. */
async function listPledgeTransactions(db: Db, pledgeId: string): Promise<PledgeTransaction[]> {
  const rows = await db.select().from(podcastPledgeTransactions).where(eq(podcastPledgeTransactions.pledgeId, pledgeId)).orderBy(desc(podcastPledgeTransactions.createdAt));
  return rows.map((r) => snakeRow(podcastPledgeTransactions, r) as unknown as PledgeTransaction);
}

/** A pledge's timeline, newest first (a missing description reads as its type). */
async function listPledgeEvents(db: Db, pledgeId: string): Promise<PledgeEvent[]> {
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

/** One of the backer's pledges with its ledger and timeline; someone else's or an unknown id is `pledge_not_found`. */
export async function readBackerPledgeDetail(db: Db, profileId: string, pledgeId: string): Promise<PledgeDetail> {
  const [row] = await db
    .select(CONTRACT_SELECT)
    .from(podcastPledges)
    .leftJoin(podcasts, eq(podcasts.id, podcastPledges.podcastId))
    .leftJoin(nominee, eq(nominee.id, podcastPledges.nomineeProfileId))
    .where(and(eq(podcastPledges.id, pledgeId), eq(podcastPledges.backerId, profileId)))
    .limit(1);
  if (!row) throw pledgeRefusal("pledge_not_found");
  const [transactions, events] = await Promise.all([listPledgeTransactions(db, pledgeId), listPledgeEvents(db, pledgeId)]);
  const pledge = enriched(snakeRow(podcastPledges, row.pledge), row.podcastImageUrl ?? null, speakerOf(row));
  return { pledge, transactions, events };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Nominee profile id → slug for the dashboard's links (public data; ids only, at most 200). */
export async function listNomineeSlugs(db: Db, { ids }: { ids: string[] }): Promise<Record<string, string>> {
  const clean = Array.from(new Set(ids.filter((id) => UUID.test(id)))).slice(0, 200);
  if (clean.length === 0) return {};
  const rows = await db.select({ id: profiles.id, slug: profiles.slug }).from(profiles).where(inArray(profiles.id, clean));
  const out: Record<string, string> = {};
  for (const row of rows) if (row.slug) out[row.id] = row.slug;
  return out;
}


export interface PledgesDashboard {
  pledges: PledgeContract[];
  organizations: VerifiedOrganization[];
  nomineeSlugs: Record<string, string>;
}
const listBackerPledges = (db: Db, { profileId }: { profileId: string }) => listBackerPledgeContracts(db, profileId);
const listVerifiedOrganizations = (db: Db) => listActiveOrganizations(db);

/**
 * The backer's dashboard in one call: their pledges, the beneficiaries' directory (logos) and the
 * nominees' slugs. A failed directory or slug read costs the logos or the links only.
 */
export async function getPledgesDashboard(db: Db, input: { profileId: string }): Promise<PledgesDashboard> {
  const [pledges, organizations] = await Promise.all([listBackerPledges(db, input), listVerifiedOrganizations(db).catch(() => [])]);
  const ids = pledges.map((p) => p.nominee_profile_id).filter((id): id is string => Boolean(id));
  return { pledges, organizations, nomineeSlugs: await listNomineeSlugs(db, { ids }).catch(() => ({})) };
}

