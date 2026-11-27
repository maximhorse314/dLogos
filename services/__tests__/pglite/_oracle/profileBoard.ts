// FROZEN ORACLE (2026-10-21): the speaker view's board as develop read it (c5fd003dc:
// `app/(app)/profiles/[slug]/_lib/loaders/speaker.ts` `readBoard` = `services/nominations/lists.ts`
// `listSpeakerNominations` over `services/discovery/rankings.ts` `rankNominations` and
// `services/votes/reads.ts` `listNewestSignatures`, + `services/pledges/totals.ts`
// `loadNominationMoneyTotals` (`listNominationPledgeTotals`, `listPaidBoostRows`, the
// `lib/pledging/nominationTotals.ts` builders), + the speaker's hidden pairs (`listHiddenPairs`),
// + `_lib/speakerBoard.ts` `toSpeakerBoard`). Kept only so the parity test proves the refactor returns
// the same bytes. Never import it from app code. See profileOracles.pglite.ts.
import { and, asc, countDistinct, desc, eq, inArray, lte, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  nominationBoosts as nb,
  nominationSignatures as ns,
  podcastNominationMetadata as meta,
  podcastPledges as pp,
  podcasts,
  profiles,
} from "@/db/schema";
import type { Db } from "@/db/client";
import {
  clamp,
  daysAgo,
  iso as rowsIso,
  jsonFields,
  notHidden,
  personColumns,
  podcastColumns,
  renderableImage,
  toPersonRef,
  toPodcastRef,
  type PersonCols,
  type PodcastCols,
} from "./profileShared";

// ─── services/discovery/rankings.ts (rankNominations) ───────────────────────

const visible = () => notHidden(ns.podcastId, ns.nomineeProfileId);

interface RankNominationsQuery {
  sort?: "votes" | "newest" | "latest" | "hot";
  windowDays?: number | null;
  recentDays?: number | null;
  podcastId?: string;
  nomineeProfileId?: string;
  exclude?: readonly { podcastId: string; nomineeProfileId: string }[];
  maxPerPodcast?: number;
  limit: number;
}

type RankCols = { votes: SQL | SQL.Aliased; recent: SQL | SQL.Aliased; first: SQL | SQL.Aliased; last: SQL | SQL.Aliased };

function rankOrder(sort: RankNominationsQuery["sort"], c: RankCols): SQL[] {
  switch (sort) {
    case "newest":
      return [desc(c.first)];
    case "latest":
      return [desc(c.last)];
    case "hot":
      return [desc(c.recent), desc(c.votes), asc(c.first)];
    default:
      return [desc(c.votes), asc(c.first)];
  }
}

const within = (days: number) => sql`${ns.createdAt} >= ${daysAgo(days)}`;

async function rankNominations(db: Db, query: RankNominationsQuery) {
  return ((await rankNominationsQuery(db, query)) as RawRankedNomination[]).map(toRankedNomination);
}

function rankNominationsQuery(db: Db, query: RankNominationsQuery) {
  const exclude = query.exclude ?? [];
  const where = and(
    visible(),
    query.windowDays ? within(query.windowDays) : undefined,
    query.podcastId ? eq(ns.podcastId, query.podcastId) : undefined,
    query.nomineeProfileId ? eq(ns.nomineeProfileId, query.nomineeProfileId) : undefined,
    exclude.length
      ? sql`(${ns.podcastId}, ${ns.nomineeProfileId}) not in (${sql.join(
          exclude.map((k) => sql`(${k.podcastId}::uuid, ${k.nomineeProfileId}::uuid)`),
          sql`, `,
        )})`
      : undefined,
  );
  const votes = sql<number>`count(*)::int`;
  const recent = query.recentDays ? sql<number>`(count(*) filter (where ${within(query.recentDays)}))::int` : sql<number>`0`;
  const first = sql<string>`min(${ns.createdAt})`;
  const last = sql<string>`max(${ns.createdAt})`;
  const order = rankOrder(query.sort, { votes, recent, first, last });
  const capped = query.maxPerPodcast && query.maxPerPodcast > 0 ? Math.floor(query.maxPerPodcast) : null;

  const grouped = db
    .select({
      podcastId: ns.podcastId,
      nomineeProfileId: ns.nomineeProfileId,
      votes: votes.as("votes"),
      recentVotes: recent.as("recent_votes"),
      firstVoteAt: first.as("first_vote_at"),
      lastVoteAt: last.as("last_vote_at"),
      podcastRank: sql<number>`row_number() over (partition by ${ns.podcastId} order by ${sql.join(order, sql`, `)}, ${ns.nomineeProfileId})`.as("podcast_rank"),
    })
    .from(ns)
    .where(where)
    .groupBy(ns.podcastId, ns.nomineeProfileId);
  const agg = (capped ? grouped : grouped.orderBy(...order, asc(ns.podcastId), asc(ns.nomineeProfileId)).limit(clamp(query.limit))).as("agg");
  const outer = rankOrder(query.sort, { votes: sql`${agg.votes}`, recent: sql`${agg.recentVotes}`, first: sql`${agg.firstVoteAt}`, last: sql`${agg.lastVoteAt}` });

  return db
    .select(
      jsonFields({
        votes: agg.votes,
        recentVotes: agg.recentVotes,
        firstVoteAt: agg.firstVoteAt,
        lastVoteAt: agg.lastVoteAt,
        categories: podcasts.categories,
        ...podcastColumns,
        ...personColumns,
      }),
    )
    .from(agg)
    .innerJoin(podcasts, eq(podcasts.id, agg.podcastId))
    .innerJoin(profiles, eq(profiles.id, agg.nomineeProfileId))
    .where(capped ? lte(agg.podcastRank, capped) : undefined)
    .orderBy(...outer, asc(agg.podcastId), asc(agg.nomineeProfileId))
    .limit(clamp(query.limit));
}

type RawRankedNomination = PodcastCols &
  PersonCols & { votes: unknown; recentVotes: unknown; firstVoteAt: unknown; lastVoteAt: unknown; categories: string[] | null };

function toRankedNomination(row: RawRankedNomination) {
  return {
    podcast: { ...toPodcastRef(row), categories: row.categories ?? [] },
    nominee: toPersonRef(row),
    votes: Number(row.votes),
    recentVotes: Number(row.recentVotes),
    firstVoteAt: rowsIso(row.firstVoteAt),
    lastVoteAt: rowsIso(row.lastVoteAt),
  };
}

// ─── services/votes/reads.ts (listNewestSignatures) ─────────────────────────

type Pair = { podcastId: string; nomineeProfileId: string };

const pairKey = (pair: Pair) => `${pair.podcastId}:${pair.nomineeProfileId}`;

const inSignaturePairs = (pairs: readonly Pair[]) =>
  sql`(${ns.podcastId}, ${ns.nomineeProfileId}) in (${sql.join(
    pairs.map((p) => sql`(${p.podcastId}::uuid, ${p.nomineeProfileId}::uuid)`),
    sql`, `,
  )})`;

const SORT_AT = sql<string>`coalesce(${ns.createdAt}, 'epoch'::timestamptz)`;

const signerName = (first: string | null, last: string | null) => [first, last].filter(Boolean).join(" ").trim();

const ROW_COLUMNS = {
  id: ns.id,
  displayName: ns.displayName,
  firstName: ns.firstName,
  lastName: ns.lastName,
  comment: ns.comment,
  isPublic: ns.isPublic,
  isFeatured: ns.isFeatured,
  signatureNumber: ns.signatureNumber,
  createdAt: ns.createdAt,
  source: ns.source,
  contentUrl: ns.contentUrl,
};

const SIGNER_COLUMNS = { signerId: profiles.id, signerSlug: profiles.slug, signerHandle: profiles.xHandle, signerImage: profiles.imageUrl };

interface ListRow {
  id: string;
  displayName: string | null;
  firstName: string | null;
  lastName: string | null;
  comment: string | null;
  isPublic: boolean | null;
  isFeatured: boolean | null;
  signatureNumber: number | null;
  createdAt: string | null;
  source: string | null;
  contentUrl: string | null;
  signerId: string | null;
  signerSlug: string | null;
  signerHandle: string | null;
  signerImage: string | null;
}

function toListed(r: ListRow) {
  const isPublic = r.isPublic === true;
  return {
    id: r.id,
    displayName: isPublic ? r.displayName?.trim() || signerName(r.firstName, r.lastName) || "Supporter" : "Anonymous",
    firstName: isPublic ? r.firstName : null,
    lastName: isPublic ? r.lastName : null,
    comment: r.comment,
    isPublic,
    isFeatured: r.isFeatured ?? false,
    signatureNumber: r.signatureNumber,
    createdAt: r.createdAt,
    source: r.source ?? "app",
    contentUrl: r.contentUrl,
    signer: isPublic && r.signerId ? { id: r.signerId, slug: r.signerSlug, xHandle: r.signerHandle, imageUrl: r.signerImage } : null,
  };
}

const MAX_PER_PAIR = 12;
const MAX_PAIRS = 600;

async function listNewestSignatures(db: Db, input: { pairs: readonly Pair[]; perPair: number; filter?: { publicOnly?: boolean } }) {
  const perPair = Math.min(Math.max(0, Math.trunc(input.perPair)), MAX_PER_PAIR);
  const pairs = input.pairs.slice(0, MAX_PAIRS);
  if (!pairs.length || !perPair) return {};
  const ranked = db
    .select({
      ...ROW_COLUMNS,
      podcastId: ns.podcastId,
      nomineeProfileId: ns.nomineeProfileId,
      signerRef: ns.signerId,
      rank: sql<number>`row_number() over (partition by ${ns.podcastId}, ${ns.nomineeProfileId} order by ${SORT_AT} desc, ${ns.id} desc)`.as("signature_rank"),
    })
    .from(ns)
    .where(and(inSignaturePairs(pairs), input.filter?.publicOnly ? eq(ns.isPublic, true) : undefined))
    .as("ranked");
  const rows = await db
    .select({
      id: ranked.id,
      displayName: ranked.displayName,
      firstName: ranked.firstName,
      lastName: ranked.lastName,
      comment: ranked.comment,
      isPublic: ranked.isPublic,
      isFeatured: ranked.isFeatured,
      signatureNumber: ranked.signatureNumber,
      createdAt: ranked.createdAt,
      source: ranked.source,
      contentUrl: ranked.contentUrl,
      podcastId: ranked.podcastId,
      nomineeProfileId: ranked.nomineeProfileId,
      ...SIGNER_COLUMNS,
    })
    .from(ranked)
    .leftJoin(profiles, eq(profiles.id, ranked.signerRef))
    .where(sql`${ranked.rank} <= ${perPair}`)
    .orderBy(asc(ranked.podcastId), asc(ranked.nomineeProfileId), asc(ranked.rank));
  const out: Record<string, ReturnType<typeof toListed>[]> = {};
  for (const r of rows) {
    if (!r.nomineeProfileId) continue;
    (out[pairKey({ podcastId: r.podcastId, nomineeProfileId: r.nomineeProfileId })] ??= []).push(toListed(r as ListRow));
  }
  return out;
}

// ─── services/nominations/lists.ts (listSpeakerNominations) ─────────────────

const MAX_SIGNATURES = 12;
const SORT = { votes: "votes", recent: "hot", newest: "newest", latest: "latest" } as const;

interface NominationListQuery {
  sort?: keyof typeof SORT;
  recentDays?: number | null;
  limit?: number;
  include?: { signatures?: number };
}

export interface OracleNominationListSignature {
  id: string;
  name: string;
  comment: string | null;
  createdAt: string | null;
  signer: { id: string; slug: string | null; imageUrl: string | null } | null;
}

async function listNominations(db: Db, subject: { podcastId?: string; nomineeProfileId?: string }, query: NominationListQuery) {
  const ranked = await rankNominations(db, {
    ...subject,
    sort: SORT[query.sort ?? "votes"],
    recentDays: query.recentDays ?? null,
    limit: Math.trunc(query.limit ?? 100),
  });
  const keys = ranked.map((r) => ({ podcastId: r.podcast.id, nomineeProfileId: r.nominee.id }));
  const nomineeIds = Array.from(new Set(keys.map((k) => k.nomineeProfileId)));
  const perRow = Math.min(Math.max(0, Math.trunc(query.include?.signatures ?? 0)), MAX_SIGNATURES);
  const totalBy = subject.podcastId ? ns.nomineeProfileId : ns.podcastId;
  const [people, pages, [total], signatures] = await Promise.all([
    nomineeIds.length
      ? db
          .select({ id: profiles.id, firstName: profiles.firstName, lastName: profiles.lastName, bio: profiles.bio, followers: profiles.xFollowerCount, categories: profiles.categories })
          .from(profiles)
          .where(inArray(profiles.id, nomineeIds))
      : Promise.resolve([]),
    keys.length
      ? db
          .select({ podcastId: meta.podcastId, nomineeProfileId: meta.nomineeProfileId, status: meta.nominationStatus, statusUrl: meta.statusUrl, statusNote: meta.statusNote, tags: meta.tags })
          .from(meta)
          .where(inPairs(keys))
      : Promise.resolve([]),
    db
      .select({ n: countDistinct(totalBy) })
      .from(ns)
      .where(and(subject.podcastId ? eq(ns.podcastId, subject.podcastId) : undefined, subject.nomineeProfileId ? eq(ns.nomineeProfileId, subject.nomineeProfileId) : undefined, notHidden(ns.podcastId, ns.nomineeProfileId))),
    perRow ? newestPublicSignatures(db, keys, perRow) : Promise.resolve(null),
  ]);
  const person = new Map(people.map((p) => [p.id, p]));
  const page = new Map(pages.map((m) => [`${m.podcastId}:${m.nomineeProfileId}`, m]));

  return {
    rows: ranked.map((r) => {
      const key = `${r.podcast.id}:${r.nominee.id}`;
      const p = person.get(r.nominee.id);
      const m = page.get(key);
      return {
        podcast: { id: r.podcast.id, slug: r.podcast.slug, name: r.podcast.name, imageUrl: r.podcast.imageUrl },
        nominee: {
          ...r.nominee,
          firstName: p?.firstName ?? null,
          lastName: p?.lastName ?? null,
          bio: p?.bio ?? null,
          followers: p?.followers ?? null,
          categories: (p?.categories ?? []).filter(Boolean),
        },
        votes: r.votes,
        recentVotes: r.recentVotes,
        firstVoteAt: r.firstVoteAt,
        lastVoteAt: r.lastVoteAt,
        status: { status: m?.status || "accepted", url: m?.statusUrl || null, note: m?.statusNote || null },
        tags: (m?.tags ?? []).filter(Boolean),
        ...(signatures ? { signatures: signatures.get(key) ?? [] } : {}),
      };
    }),
    total: Number(total?.n ?? 0),
  };
}

const inPairs = (keys: { podcastId: string; nomineeProfileId: string }[]) =>
  sql`(${meta.podcastId}, ${meta.nomineeProfileId}) in (${sql.join(
    keys.map((k) => sql`(${k.podcastId}::uuid, ${k.nomineeProfileId}::uuid)`),
    sql`, `,
  )})`;

function iso(value: unknown): string | null {
  if (value == null || value === "") return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

async function newestPublicSignatures(db: Db, pairs: { podcastId: string; nomineeProfileId: string }[], perRow: number): Promise<Map<string, OracleNominationListSignature[]>> {
  const newest = await listNewestSignatures(db, { pairs, perPair: perRow, filter: { publicOnly: true } });
  return new Map(
    Object.entries(newest).map(([key, rows]) => [
      key,
      rows.map((r) => ({
        id: r.id,
        name: r.displayName,
        comment: r.comment,
        createdAt: iso(r.createdAt),
        signer: r.signer ? { id: r.signer.id, slug: r.signer.slug, imageUrl: renderableImage(r.signer.imageUrl, "person") } : null,
      })),
    ]),
  );
}

/** One person's nominations across every show, most signatures first by default; `total` is their shows. */
export const listSpeakerNominations = (db: Db, input: { nomineeProfileId: string } & NominationListQuery) =>
  listNominations(db, { nomineeProfileId: input.nomineeProfileId }, input);

export type OracleNominationList = Awaited<ReturnType<typeof listSpeakerNominations>>;

// ─── services/pledges/predicates.ts, public.ts (listNominationPledgeTotals) ─

const COUNTS_PUBLICLY = ["active", "scheduled_for_charge", "charging", "charged", "failed"] as const;

const countsPublicly = (): SQL => and(eq(pp.status, "confirmed"), inArray(pp.conditionalStatus, [...COUNTS_PUBLICLY]))!;

const num = (value: unknown) => Number(value ?? 0);

async function listNominationPledgeTotals(db: Db, { podcastIds = [], nomineeProfileIds = [] }: { podcastIds?: string[]; nomineeProfileIds?: string[] }) {
  if (podcastIds.length === 0 && nomineeProfileIds.length === 0) return [];
  const nominee = alias(profiles, "nom");
  const rows = await db
    .select({
      podcastId: pp.podcastId,
      nomineeProfileId: pp.nomineeProfileId,
      nomineeSlug: sql<string | null>`max(${nominee.slug})`,
      total: sql<string>`coalesce(sum(${pp.totalAmountCents}), 0)::bigint`,
      backers: sql<string>`count(distinct ${pp.backerId})::bigint`,
    })
    .from(pp)
    .leftJoin(nominee, eq(nominee.id, pp.nomineeProfileId))
    .where(
      and(
        countsPublicly(),
        podcastIds.length > 0 ? inArray(pp.podcastId, podcastIds) : undefined,
        nomineeProfileIds.length > 0 ? inArray(pp.nomineeProfileId, nomineeProfileIds) : undefined,
      ),
    )
    .groupBy(pp.podcastId, pp.nomineeProfileId);
  return rows.map((r) => ({
    podcast_id: r.podcastId,
    nominee_profile_id: r.nomineeProfileId,
    nominee_slug: r.nomineeSlug,
    total_amount_cents: num(r.total),
    backer_count: num(r.backers),
  }));
}

// ─── services/boosts/reads.ts (listPaidBoostRows) ───────────────────────────

async function listPaidBoostRows(db: Db, { podcastIds = [], nomineeProfileIds = [] }: { podcastIds?: string[]; nomineeProfileIds?: string[] }) {
  if (podcastIds.length === 0 && nomineeProfileIds.length === 0) return [];
  const rows = await db
    .select({ podcastId: nb.podcastId, nomineeProfileId: nb.nomineeProfileId, xHandle: nb.xHandle, amountCents: nb.amountCents, profileId: nb.profileId })
    .from(nb)
    .where(and(eq(nb.status, "paid"), podcastIds.length > 0 ? inArray(nb.podcastId, podcastIds) : inArray(nb.nomineeProfileId, nomineeProfileIds)))
    .limit(5000);
  return rows.map((r) => ({ podcast_id: r.podcastId, nominee_profile_id: r.nomineeProfileId, x_handle: r.xHandle, amount_cents: r.amountCents, profile_id: r.profileId }));
}

// ─── lib/pledging/nominationTotals.ts ───────────────────────────────────────

interface NominationPledgeTotal {
  podcastId: string;
  nomineeProfileId: string | null;
  nomineeSlug: string | null;
  totalAmountCents: number;
  backerCount: number;
}

interface RawTotalsRow {
  podcast_id: string | null;
  nominee_profile_id: string | null;
  nominee_slug?: string | null;
  total_amount_cents: number | string | null;
  backer_count: number | string | null;
}

interface NominationPledgeTotals {
  totalsFor(podcastId: string, nomineeProfileId: string | null | undefined): NominationPledgeTotal | null;
  totalsForSlug(podcastId: string, nomineeSlug: string | null | undefined): NominationPledgeTotal | null;
  rowsForPodcast(podcastId: string): NominationPledgeTotal[];
  all(): NominationPledgeTotal[];
  isEmpty: boolean;
}

const EMPTY_TOTALS: NominationPledgeTotals = {
  totalsFor: () => null,
  totalsForSlug: () => null,
  rowsForPodcast: () => [],
  all: () => [],
  isEmpty: true,
};

function keyFor(podcastId: string, nomineeProfileId: string | null | undefined): string {
  return `${podcastId}:${nomineeProfileId ?? "general"}`;
}

function toCount(value: number | string | null): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function buildNominationPledgeTotals(rows: RawTotalsRow[] | null | undefined): NominationPledgeTotals {
  const byKey = new Map<string, NominationPledgeTotal>();
  const bySlug = new Map<string, NominationPledgeTotal>();
  const byPodcast = new Map<string, NominationPledgeTotal[]>();

  for (const row of rows ?? []) {
    const podcastId = row?.podcast_id;
    if (!podcastId) continue;

    const totalAmountCents = toCount(row.total_amount_cents);
    const backerCount = toCount(row.backer_count);
    if (totalAmountCents === null || totalAmountCents <= 0) continue;
    if (backerCount === null || backerCount <= 0) continue;

    const entry: NominationPledgeTotal = {
      podcastId,
      nomineeProfileId: row.nominee_profile_id ?? null,
      nomineeSlug: row.nominee_slug ?? null,
      totalAmountCents,
      backerCount,
    };
    byKey.set(keyFor(podcastId, entry.nomineeProfileId), entry);
    if (entry.nomineeSlug) bySlug.set(keyFor(podcastId, entry.nomineeSlug), entry);
    const bucket = byPodcast.get(podcastId);
    if (bucket) bucket.push(entry);
    else byPodcast.set(podcastId, [entry]);
  }

  if (byKey.size === 0) return EMPTY_TOTALS;

  return {
    totalsFor: (podcastId, nomineeProfileId) => byKey.get(keyFor(podcastId, nomineeProfileId)) ?? null,
    totalsForSlug: (podcastId, nomineeSlug) => (nomineeSlug ? (bySlug.get(keyFor(podcastId, nomineeSlug)) ?? null) : null),
    rowsForPodcast: (podcastId) => byPodcast.get(podcastId) ?? [],
    all: () => Array.from(byKey.values()),
    isEmpty: false,
  };
}

function aggregateTotals(rows: NominationPledgeTotal[]): { totalAmountCents: number; nominationCount: number } | null {
  if (rows.length === 0) return null;
  let totalAmountCents = 0;
  for (const row of rows) totalAmountCents += row.totalAmountCents;
  if (totalAmountCents <= 0) return null;
  return { totalAmountCents, nominationCount: rows.length };
}

interface NominationBoostTotal {
  podcastId: string;
  nomineeProfileId: string | null;
  xHandle: string | null;
  totalAmountCents: number;
  boosterCount: number;
}

interface NominationBoostTotals {
  totalsFor: (podcastId: string, nomineeProfileId: string | null | undefined) => NominationBoostTotal | null;
  totalsForHandle: (podcastId: string, xHandle: string | null | undefined) => NominationBoostTotal | null;
  isEmpty: boolean;
}

const EMPTY_BOOST_TOTALS: NominationBoostTotals = {
  totalsFor: () => null,
  totalsForHandle: () => null,
  isEmpty: true,
};

interface RawBoostRow {
  podcast_id: string;
  nominee_profile_id: string | null;
  x_handle: string | null;
  amount_cents: number | string | null;
  profile_id: string | null;
}

function buildNominationBoostTotals(rows: RawBoostRow[] | null | undefined): NominationBoostTotals {
  const byKey = new Map<string, NominationBoostTotal & { boosters: Set<string> }>();
  const handleIndex = new Map<string, string>();

  for (const row of rows ?? []) {
    if (!row?.podcast_id) continue;
    const amount = toCount(row.amount_cents);
    if (amount === null || amount <= 0) continue;

    const handle = row.x_handle ? row.x_handle.replace(/^@/, "").toLowerCase() : null;
    const key = keyFor(row.podcast_id, row.nominee_profile_id ?? handle);

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        podcastId: row.podcast_id,
        nomineeProfileId: row.nominee_profile_id ?? null,
        xHandle: handle,
        totalAmountCents: 0,
        boosterCount: 0,
        boosters: new Set<string>(),
      };
      byKey.set(key, entry);
      if (handle) handleIndex.set(keyFor(row.podcast_id, handle), key);
    }
    entry.totalAmountCents += amount;
    entry.boosters.add(row.profile_id ?? `anon-${entry.boosters.size}`);
    entry.boosterCount = entry.boosters.size;
  }

  if (byKey.size === 0) return EMPTY_BOOST_TOTALS;

  return {
    totalsFor: (podcastId, nomineeProfileId) => byKey.get(keyFor(podcastId, nomineeProfileId)) ?? null,
    totalsForHandle: (podcastId, xHandle) => {
      if (!xHandle) return null;
      const canonical = xHandle.replace(/^@/, "").toLowerCase();
      const direct = byKey.get(keyFor(podcastId, canonical));
      if (direct) return direct;
      const indexed = handleIndex.get(keyFor(podcastId, canonical));
      return indexed ? (byKey.get(indexed) ?? null) : null;
    },
    isEmpty: false,
  };
}

// ─── services/pledges/totals.ts (loadNominationMoneyTotals, by db) ──────────

function dedupe(values: Array<string | null | undefined> | null | undefined): string[] {
  if (!values || values.length === 0) return [];
  return Array.from(new Set(values.filter((v): v is string => typeof v === "string" && v.length > 0)));
}

type TotalsArgs = { podcastIds?: Array<string | null | undefined> | null; nomineeProfileIds?: Array<string | null | undefined> | null };

async function fetchNominationPledgeTotals(db: Db, args: TotalsArgs): Promise<NominationPledgeTotals> {
  const podcastIds = dedupe(args.podcastIds);
  const nomineeProfileIds = dedupe(args.nomineeProfileIds);
  if (podcastIds.length === 0 && nomineeProfileIds.length === 0) return EMPTY_TOTALS;
  try {
    return buildNominationPledgeTotals(await listNominationPledgeTotals(db, { podcastIds, nomineeProfileIds }));
  } catch (err) {
    console.error("[pledging] nomination pledge totals read failed", err);
    return EMPTY_TOTALS;
  }
}

async function fetchNominationBoostTotals(db: Db, args: TotalsArgs): Promise<NominationBoostTotals> {
  const podcastIds = dedupe(args.podcastIds);
  const nomineeProfileIds = dedupe(args.nomineeProfileIds);
  if (podcastIds.length === 0 && nomineeProfileIds.length === 0) return EMPTY_BOOST_TOTALS;
  try {
    return buildNominationBoostTotals(await listPaidBoostRows(db, { podcastIds, nomineeProfileIds }));
  } catch (err) {
    console.error("[pledging] boost totals read threw", err);
    return EMPTY_BOOST_TOTALS;
  }
}

async function loadNominationMoneyTotals(db: Db, args: TotalsArgs) {
  const [pledges, boosts] = await Promise.all([fetchNominationPledgeTotals(db, args), fetchNominationBoostTotals(db, args)]);
  return { pledges, boosts };
}

// ─── services/nominations/hidden.ts (listHiddenPairs) + app/_shared/lib/hiddenNominations.ts ─

async function listHiddenPairs(db: Db) {
  const rows = await db
    .select({ podcastId: meta.podcastId, podcastSlug: podcasts.slug, nomineeProfileId: meta.nomineeProfileId, nomineeSlug: profiles.slug })
    .from(meta)
    .leftJoin(podcasts, eq(podcasts.id, meta.podcastId))
    .leftJoin(profiles, eq(profiles.id, meta.nomineeProfileId))
    .where(sql`${meta.pageConfig} @> '{"hidden": true}'::jsonb`);
  return rows.map((r) => ({ podcastId: r.podcastId, podcastSlug: r.podcastSlug ?? null, nomineeProfileId: r.nomineeProfileId, nomineeSlug: r.nomineeSlug ?? null }));
}

/** `loadHiddenNominationsOf("nominee", id)`, by db. */
async function hiddenNominationsOfNominee(db: Db, id: string) {
  return (await listHiddenPairs(db)).filter((h) => h.nomineeProfileId === id);
}

// ─── app/(app)/profiles/[slug]/_lib/speakerBoard.ts (toSpeakerBoard) ────────

interface SpeakerNomination {
  podcast_id: string;
  votes_count: number;
  first_signed_at: string | null;
  latest_signed_at: string | null;
  pledge_total_cents?: number;
  pledge_backer_count?: number;
  boost_total_cents?: number;
  boost_backer_count?: number;
  podcast?: { id: string; name: string; slug: string; image_url: string | null } | null;
  signatures?: { id: string; display_name: string; comment: string | null; created_at: string | null; signer?: { id: string; slug: string | null; image_url: string | null } }[];
}

export interface OracleSpeakerNominationsData {
  nominations: SpeakerNomination[];
  pledge_summary: { total_amount_cents: number; nomination_count: number } | null;
  pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean };
}

function toSpeakerBoard(
  list: OracleNominationList,
  money: { pledges: NominationPledgeTotals; boosts: NominationBoostTotals },
  nomineeProfileId: string,
  limit: number,
  hiddenPodcastIds: readonly string[],
): OracleSpeakerNominationsData {
  const hidden = new Set(hiddenPodcastIds);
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
      signatures: (r.signatures ?? []).map((s) => ({
        id: s.id,
        display_name: s.name,
        comment: s.comment,
        created_at: s.createdAt,
        ...(s.signer ? { signer: { id: s.signer.id, slug: s.signer.slug, image_url: s.signer.imageUrl } } : {}),
      })),
    };
  });
  const pledgeSummary = aggregateTotals(money.pledges.all().filter((t) => !hidden.has(t.podcastId)));
  const totalPages = Math.ceil(list.total / limit);
  return {
    nominations,
    pledge_summary: pledgeSummary ? { total_amount_cents: pledgeSummary.totalAmountCents, nomination_count: pledgeSummary.nominationCount } : null,
    pagination: { page: 1, limit, total: list.total, totalPages, hasMore: totalPages > 1 },
  };
}

// ─── loaders/speaker.ts (readBoard, by db) ──────────────────────────────────

/** The board's first `count` rows with their money: the loader's `readBoard`, its three reads by `db`. */
export async function readBoard(db: Db, profileId: string, count: number): Promise<OracleSpeakerNominationsData> {
  const [list, money, hidden] = await Promise.all([
    listSpeakerNominations(db, { nomineeProfileId: profileId, limit: count, include: { signatures: 5 } }),
    loadNominationMoneyTotals(db, { nomineeProfileIds: [profileId] }),
    hiddenNominationsOfNominee(db, profileId),
  ]);
  return toSpeakerBoard(list, money, profileId, count, hidden.map((h) => h.podcastId));
}
