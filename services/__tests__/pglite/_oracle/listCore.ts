// FROZEN ORACLE (2026-10-21): the nomination lists and a board's newest faces as read before their builders
// (services/nominations/lists.ts and services/votes/reads.ts listNewestSignatures at c5fd003dc). See nominationListParity.pglite.ts.
import { and, asc, countDistinct, desc, eq, inArray, sql } from "drizzle-orm";
import { nominationSignatures as ns, podcastNominationMetadata as meta, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { renderableImage } from "@/lib/images/renderable";
import { rankNominations } from "@/services/discovery";

import { notHidden } from "@/services/nominations/hidden";
import type { NominationList, NominationListQuery, NominationListRow, NominationListSignature } from "@/services/nominations/types";
import { inPairs as inSignaturePairs, pairKey } from "@/services/votes/shared";
import type { ListedSignature, Pair, SignatureFilter, VoteSource } from "@/services/votes/types";

/**
 * THE NOMINATION LISTS: a show's nominations (`listPodcastNominations`) and a person's across every
 * show (`listSpeakerNominations`), thin variants over one core (`listNominations`, itself over the
 * one ranking core `discovery.rankNominations`) that fix the subject. A row is one nomination with its counts, its page's status and tags, the nominee and the
 * show, and (opt-in) its newest public signatures. A hidden nomination is in no row and no total.
 * Money is not here: the pledge engine's totals are the caller's (`services/pledges/totals` `loadNominationMoneyTotals`).
 */

const MAX_SIGNATURES = 12;
const SORT = { votes: "votes", recent: "hot", newest: "newest", latest: "latest" } as const;

interface Subject {
  podcastId?: string;
  nomineeProfileId?: string;
}

/**
 * The core: one subject's nominations, ranked by the one ranking core (`discovery.rankNominations`,
 * hidden pairs out), then enriched for exactly these rows: the nominee's profile fields, the page's
 * status and tags, and opt-in newest public signatures.
 */
async function listNominations(db: Db, subject: Subject, query: NominationListQuery): Promise<NominationList> {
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
    rows: ranked.map((r): NominationListRow => {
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
        // P5 (2026-10-28) added the row's detected appearance; the parity fixtures have no speaker rows.
        appearance: null,
        tags: (m?.tags ?? []).filter(Boolean),
        ...(signatures ? { signatures: signatures.get(key) ?? [] } : {}),
      };
    }),
    total: Number(total?.n ?? 0),
  };
}

/** The pairs as one `(podcast_id, nominee_profile_id) in (…)` predicate on the page's metadata. */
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

/** The newest `perRow` public signatures on each pair (`services/votes` `listNewestSignatures`). Public only, so every name shown was chosen to be. */
async function newestPublicSignatures(db: Db, pairs: { podcastId: string; nomineeProfileId: string }[], perRow: number): Promise<Map<string, NominationListSignature[]>> {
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

/** One show's nominations (its board), most signatures first by default; `total` is the show's nominees. */
export const listPodcastNominations = (db: Db, input: { podcastId: string; nomineeProfileId?: string } & NominationListQuery): Promise<NominationList> =>
  listNominations(db, { podcastId: input.podcastId, nomineeProfileId: input.nomineeProfileId }, input);

/** One person's nominations across every show, most signatures first by default; `total` is their shows. */
export const listSpeakerNominations = (db: Db, input: { nomineeProfileId: string } & NominationListQuery): Promise<NominationList> =>
  listNominations(db, { nomineeProfileId: input.nomineeProfileId }, input);

const MAX_PER_PAIR = 12;
const MAX_PAIRS = 600;

/**
 * The newest `perPair` signatures of each pair, in one statement (a variant of the list for many
 * pairs at once: a board's faces). Redacted as every list is; `filter.publicOnly` keeps public ones
 * only. Keyed `podcastId:nomineeProfileId`, newest first; a pair with none has no key.
 */
const SORT_AT = sql<string>`coalesce(${ns.createdAt}, 'epoch'::timestamptz)`;
const personName = (first: string | null, last: string | null) => [first, last].filter(Boolean).join(" ").trim();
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
function toListed(r: ListRow): ListedSignature {
  // Public only when it says so: an unset flag is listed as private (the public filter agrees).
  const isPublic = r.isPublic === true;
  return {
    id: r.id,
    displayName: isPublic ? r.displayName?.trim() || personName(r.firstName, r.lastName) || "Supporter" : "Anonymous",
    firstName: isPublic ? r.firstName : null,
    lastName: isPublic ? r.lastName : null,
    comment: r.comment,
    isPublic,
    isFeatured: r.isFeatured ?? false,
    signatureNumber: r.signatureNumber,
    createdAt: r.createdAt,
    source: (r.source ?? "app") as VoteSource,
    contentUrl: r.contentUrl,
    signer: isPublic && r.signerId ? { id: r.signerId, slug: r.signerSlug, xHandle: r.signerHandle, imageUrl: r.signerImage } : null,
  };
}

export async function listNewestSignatures(
  db: Db,
  input: { pairs: readonly Pair[]; perPair: number; filter?: Pick<Partial<SignatureFilter>, "publicOnly"> },
): Promise<Record<string, ListedSignature[]>> {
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
  const out: Record<string, ListedSignature[]> = {};
  for (const r of rows) {
    if (!r.nomineeProfileId) continue;
    (out[pairKey({ podcastId: r.podcastId, nomineeProfileId: r.nomineeProfileId })] ??= []).push(toListed(r));
  }
  return out;
}
