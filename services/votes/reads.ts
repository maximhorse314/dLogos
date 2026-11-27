import { and, asc, count, desc, eq, exists, isNotNull, or, sql, type SQL } from "drizzle-orm";
import { renderableImage } from "@/lib/images/renderable";
import { nominationSignatures as ns, nominationVideos, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, jsonRows, type IdRef } from "@/db/bundle";
import { resolvePerson } from "@/services/profiles/resolve";
import { OWN_COLUMNS, inPair, inPairs, pairKey, toOwn } from "./shared";
import type { ListedSignature, OwnSignature, Pair, PublicSupporters, SignatureFilter, SignatureListQuery, SignaturePage, ViewerKey, VoteSource } from "./types";

/**
 * One signature by id, only when it belongs to the pair: the flow's `?sig=` (the vote it just
 * wrote). An unguessable id that must also match the pair exposes nothing a share link does not.
 */
export async function getSignatureById(db: Db, input: { pair: Pair; signatureId: string }): Promise<OwnSignature | null> {
  const [row] = await db.select(OWN_COLUMNS).from(ns).where(and(eq(ns.id, input.signatureId), inPair(input.pair))).limit(1);
  return row ? toOwn(row) : null;
}

/**
 * The viewer's own signature on the pair: by their profile or the address they voted with, private
 * ones included (the caller passes a server-verified identity, never one from the browser).
 */
export async function getViewerSignature(db: Db, input: { pair: Pair; viewer: ViewerKey }): Promise<(OwnSignature & { signerId: string | null }) | null> {
  const { profileId, email } = input.viewer;
  const keys = [profileId ? eq(ns.signerId, profileId) : null, email ? eq(ns.email, email.toLowerCase()) : null].filter((c) => c !== null);
  if (!keys.length) return null;
  const [row] = await db
    .select({ ...OWN_COLUMNS, signerId: ns.signerId })
    .from(ns)
    .where(and(inPair(input.pair), or(...keys)))
    .orderBy(ns.createdAt)
    .limit(1);
  return row ? { ...toOwn(row), signerId: row.signerId } : null;
}

const MAX_PAGE = 100;
const DEFAULT_PAGE = 20;
/** The list's order and cursor key: newest first, a missing date last, the id breaking ties. */
const SORT_AT = sql<string>`coalesce(${ns.createdAt}, 'epoch'::timestamptz)`;

const encodeCursor = (at: string, id: string) => Buffer.from(JSON.stringify([at, id])).toString("base64url");

function decodeCursor(cursor: string | null | undefined): [string, string] | null {
  if (!cursor) return null;
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    return Array.isArray(value) && typeof value[0] === "string" && typeof value[1] === "string" && /^[0-9a-f-]{36}$/i.test(value[1]) ? [value[0], value[1]] : null;
  } catch {
    return null;
  }
}

const personName = (first: string | null, last: string | null) => [first, last].filter(Boolean).join(" ").trim();

/** The signature columns a list row is built from. */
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

/** The signer's profile columns (a left join on `signer_id`). */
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

/** One row as every list shows it, redacted: a private signature has no names and no signer. */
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

/**
 * THE SIGNATURE LIST (the core every signature list reads): one pair's signatures, newest first,
 * a keyset page at a time, narrowed by data filters. A private signature is redacted in the
 * projection ("Anonymous", no names, no signer). `withCount` counts every row the filter matches.
 */
export async function listSignatures(db: Db, query: SignatureListQuery): Promise<SignaturePage> {
  const limit = Math.min(Math.max(1, Math.trunc(query.limit ?? DEFAULT_PAGE)), MAX_PAGE);
  const filter = query.filter ?? {};
  const where: SQL[] = [inPair(query.pair)!];
  if (filter.publicOnly) where.push(eq(ns.isPublic, true));
  if (filter.withComment) where.push(isNotNull(ns.comment));
  if (filter.featuredOnly) where.push(eq(ns.isFeatured, true));
  if (filter.withVideo) {
    where.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(nominationVideos)
          .where(and(eq(nominationVideos.signatureId, ns.id), eq(nominationVideos.moderationStatus, "approved"), eq(nominationVideos.status, "ready"))),
      ),
    );
  }
  const after = decodeCursor(query.cursor);
  const page = after ? [...where, sql`(${SORT_AT}, ${ns.id}) < (${after[0]}::timestamptz, ${after[1]}::uuid)`] : where;

  const [rows, total] = await Promise.all([
    db
      .select({ ...ROW_COLUMNS, ...SIGNER_COLUMNS, sortAt: sql<string>`(${SORT_AT})::text` })
      .from(ns)
      .leftJoin(profiles, eq(profiles.id, ns.signerId))
      .where(and(...page))
      .orderBy(desc(SORT_AT), desc(ns.id))
      .limit(limit + 1),
    query.withCount ? db.select({ n: count() }).from(ns).where(and(...where)) : Promise.resolve(null),
  ]);

  const shown = rows.slice(0, limit);
  const last = rows.length > limit ? shown[shown.length - 1] : null;
  return {
    rows: shown.map(toListed),
    nextCursor: last ? encodeCursor(String(last.sortAt), last.id) : null,
    ...(total ? { total: Number(total[0]?.n ?? 0) } : {}),
  };
}

/**
 * The nomination's public supporters as a row of faces (a variant of the list): public only, at
 * most 24, photos first within the sample, and the count of every public supporter.
 */
export async function listPublicSupporters(db: Db, input: { pair: Pair; limit: number }): Promise<PublicSupporters> {
  const page = await listSignatures(db, { pair: input.pair, filter: { publicOnly: true }, limit: Math.min(Math.max(1, input.limit), 24), withCount: true });
  const supporters = page.rows
    .map((r) => ({ id: r.id, name: r.displayName, imageUrl: renderableImage(r.signer?.imageUrl ?? null, "person") ?? "" }))
    .sort((a, b) => Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)));
  return { supporters, total: page.total ?? supporters.length };
}

/**
 * A pair's "why it matters" line (the onboarding deck's card): its newest featured public words,
 * else anyone's newest public words, else null. A variant of the list.
 */
export async function findSupporterWords(db: Db, input: { pair: Pair }): Promise<string | null> {
  const featured = await listSignatures(db, { pair: input.pair, filter: { publicOnly: true, withComment: true, featuredOnly: true }, limit: 1 });
  const row = featured.rows[0] ?? (await listSignatures(db, { pair: input.pair, filter: { publicOnly: true, withComment: true }, limit: 1 })).rows[0];
  return row?.comment?.trim() || null;
}

/**
 * A nominee's public signatures on one show, the nominee named as a URL names them (slug, X handle
 * or id; `profiles.resolvePerson`), the first page counted: the podcast page's voters dialog and the
 * play sections' room. A variant of the list. Null when nobody goes by that identifier.
 */
export async function listPublicSignatures(
  db: Db,
  input: { podcastId: string; nominee: string; cursor?: string | null; limit?: number },
): Promise<(SignaturePage & { nomineeProfileId: string }) | null> {
  const person = await resolvePerson(db, input.nominee);
  if (!person) return null;
  const pair = { podcastId: input.podcastId, nomineeProfileId: person.id };
  const page = await listSignatures(db, { pair, filter: { publicOnly: true }, cursor: input.cursor, limit: input.limit, withCount: !input.cursor });
  return { ...page, nomineeProfileId: person.id };
}

const MAX_PER_PAIR = 12;
const MAX_PAIRS = 600;

/** The ids a pair is filtered on: values in hand, or expressions the statement resolves (an outer row's columns, a slug's lookup). */
export interface PairRef {
  podcastId: IdRef;
  nomineeProfileId: IdRef;
}

/**
 * THE NEWEST SIGNATURES RULE (builder): one pair's newest `perPair` signatures (at most 12) with their
 * signers, newest first, redacted by `toListed` (map with `toListedSignature`). The pair may be an
 * outer row's columns: a board reads each row's faces as a correlated column (`jsonRows(…, NEWEST_ORDER)`).
 * `filter.publicOnly` keeps public ones only.
 */
export function newestSignaturesQuery(db: Db, { pair, perPair, filter }: { pair: PairRef; perPair: number; filter?: Pick<Partial<SignatureFilter>, "publicOnly"> }) {
  const limit = Math.min(Math.max(0, Math.trunc(perPair)), MAX_PER_PAIR);
  const newest = db
    .select({ ...ROW_COLUMNS, sortAt: sql<string>`${SORT_AT}`.as("newest_sort_at"), signerRef: ns.signerId })
    .from(ns)
    .where(and(eq(ns.podcastId, pair.podcastId), eq(ns.nomineeProfileId, pair.nomineeProfileId), filter?.publicOnly ? eq(ns.isPublic, true) : undefined))
    .orderBy(desc(SORT_AT), desc(ns.id))
    .limit(limit)
    .as("newest");
  return db
    .select(
      jsonFields({
        id: newest.id,
        displayName: newest.displayName,
        firstName: newest.firstName,
        lastName: newest.lastName,
        comment: newest.comment,
        isPublic: newest.isPublic,
        isFeatured: newest.isFeatured,
        signatureNumber: newest.signatureNumber,
        createdAt: newest.createdAt,
        source: newest.source,
        contentUrl: newest.contentUrl,
        sortAt: sql`"newest"."newest_sort_at"`,
        ...SIGNER_COLUMNS,
      }),
    )
    .from(newest)
    .leftJoin(profiles, eq(profiles.id, newest.signerRef))
    .orderBy(sql`"newest"."newest_sort_at" desc`, desc(newest.id));
}

/** `newestSignaturesQuery`'s order inside its JSON array (`jsonRows`). */
export const NEWEST_ORDER = sql`s."sortAt" desc, s."id" desc`;

/** A `newestSignaturesQuery` row (awaited, or inside JSON) as every list shows it. */
export const toListedSignature = (r: ListRow) => toListed(r);

/**
 * The newest `perPair` signatures of each pair, in one statement (a variant of the list for many
 * pairs at once: a board's faces), each pair's `newestSignaturesQuery`. Redacted as every list is;
 * `filter.publicOnly` keeps public ones only. Keyed `podcastId:nomineeProfileId`, newest first; a pair
 * with none has no key.
 */
export async function listNewestSignatures(
  db: Db,
  input: { pairs: readonly Pair[]; perPair: number; filter?: Pick<Partial<SignatureFilter>, "publicOnly"> },
): Promise<Record<string, ListedSignature[]>> {
  const perPair = Math.min(Math.max(0, Math.trunc(input.perPair)), MAX_PER_PAIR);
  const pairs = Array.from(new Map(input.pairs.slice(0, MAX_PAIRS).map((p) => [pairKey(p), p])).values());
  if (!pairs.length || !perPair) return {};
  // In the old window read's key order: by show, then nominee.
  pairs.sort((x, y) => x.podcastId.localeCompare(y.podcastId) || x.nomineeProfileId.localeCompare(y.nomineeProfileId));
  const list = sql`(values ${sql.join(
    pairs.map((p) => sql`(${p.podcastId}::uuid, ${p.nomineeProfileId}::uuid)`),
    sql`, `,
  )}) as pairs(podcast_id, nominee_profile_id)`;
  const ref = { podcastId: sql`pairs.podcast_id`, nomineeProfileId: sql`pairs.nominee_profile_id` };
  const rows = await db
    .select({
      podcastId: sql<string>`pairs.podcast_id::text`,
      nomineeProfileId: sql<string>`pairs.nominee_profile_id::text`,
      rows: jsonRows<ListRow>(newestSignaturesQuery(db, { pair: ref, perPair, filter: input.filter }), NEWEST_ORDER),
    })
    .from(list);
  const out: Record<string, ListedSignature[]> = {};
  for (const r of rows) if (r.rows.length) out[pairKey(r)] = r.rows.map(toListed);
  return out;
}
