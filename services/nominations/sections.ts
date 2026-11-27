import { and, desc, eq, isNotNull, sql, type SQL, type SQLWrapper, type WithSubquery } from "drizzle-orm";
import { nominationSignatures as ns, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { countOf, isoText, jsonObject, jsonOne, jsonRows, pageOf, rowColumns, rowOf, runBundle, type ListPage } from "@/db/bundle";
import { boostedCentsQuery } from "@/services/boosts/reads";
import { nominationVideosQuery } from "@/services/media/videos";
import { pledgedCentsQuery } from "@/services/pledges/public";
import { topicsWithStatsQuery } from "@/services/topics/reads";
import { pairGateQuery, toPairGate, type PairGateRaw } from "./gate";
import { resolveSectionVisibility } from "./pageShared";
import { nominationKeys } from "./pairKeys";
import type {
  JsonRow,
  MoneyFlagGates,
  NominationPageSectionLimits,
  NominationPageSectionsBundle,
  NominationPageSectionsQuery,
  NominationKeys,
  NominationSubject,
  SignerMoney,
  SignerMoneyFlags,
} from "./types";

const DEFAULT_LIMITS: Required<NominationPageSectionLimits> = {
  topics: 5,
  signatures: 6,
  featured_signatures: 6,
  videos: 12,
};

/** The supporter lists' narrowing: data, never a mode. */
export interface SupporterFilter {
  featuredOnly?: boolean;
  withComment?: boolean;
}

/** One supporter list's first page: its narrowing and size. */
export interface SupporterPageRequest {
  filter?: SupporterFilter;
  limit: number;
}

/** A supporter list's rows: the pair's signatures, narrowed by the filter. */
function supportersWhere(subject: NominationKeys, filter: SupporterFilter): SQL[] {
  const where: SQL[] = [eq(ns.podcastId, subject.podcastId), eq(ns.nomineeProfileId, subject.nomineeProfileId)];
  if (filter.featuredOnly) where.push(eq(ns.isFeatured, true));
  if (filter.withComment) where.push(isNotNull(ns.comment));
  return where;
}

/** How many rows a supporter list holds (`supportersQuery`'s total without its page), a scalar for a bundle. */
export const supportersCount = (subject: NominationKeys, filter: SupporterFilter = {}) => countOf(ns, and(...supportersWhere(subject, filter)));

/**
 * THE SUPPORTER LIST (builder, `db/bundle.ts`): a pair's signatures, newest first, narrowed by data
 * filters, the first `limit`, redacted in the projection (a non-public row has no names, "Anonymous"
 * as its display name and no signer). `signer_key` is the signer's id, for the money flags a bundle
 * reads over the page (`supporterPagesBundle`).
 */
export function supportersQuery(db: Db, subject: NominationKeys, { filter = {}, limit }: SupporterPageRequest) {
  const where = supportersWhere(subject, filter);
  // The page's ids and sort key first (a top-N over the pair's index), then the row over those only.
  const page = db.select({ id: ns.id, at: ns.createdAt }).from(ns).where(and(...where)).orderBy(desc(ns.createdAt)).limit(Math.max(1, Math.trunc(limit))).as("page");
  const order = [desc(page.at)];
  const open = sql`${ns.isPublic} is true`;
  const row = jsonObject({
    id: ns.id,
    podcast_id: ns.podcastId,
    x_handle: ns.xHandle,
    signer_id: ns.signerId,
    first_name: sql`case when ${open} then ${ns.firstName} end`,
    last_name: sql`case when ${open} then ${ns.lastName} end`,
    display_name: sql`case when ${open} then ${ns.displayName} else 'Anonymous' end`,
    comment: ns.comment,
    is_public: ns.isPublic,
    is_featured: ns.isFeatured,
    signature_number: ns.signatureNumber,
    created_at: ns.createdAt,
    invite_code: ns.inviteCode,
    source: ns.source,
    content_url: ns.contentUrl,
    signer: sql`case when ${open} and ${profiles.id} is not null then ${jsonObject({
      id: profiles.id,
      slug: profiles.slug,
      avatar_url: profiles.imageUrl,
      x_handle: profiles.xHandle,
    })} end`,
  });
  return db
    .select({ ...rowColumns(row, order, countOf(ns, and(...where))), signer_key: sql<string | null>`${ns.signerId}`.as("signer_key") })
    .from(page)
    .innerJoin(ns, eq(ns.id, page.id))
    .leftJoin(profiles, eq(profiles.id, ns.signerId))
    .orderBy(...order);
}

type MoneyRaw = Record<string, { cents: number; last_at: string | null }>;

/** Signer id → summed cents and latest time, as one JSON object (a boosted / pledged builder's rows). */
const moneyByProfile = (builder: SQLWrapper) =>
  sql<MoneyRaw>`(select coalesce(json_object_agg(c.profile_id, json_build_object('cents', c.cents, 'last_at', ${isoText(sql`c.last_at`)})), '{}'::json) from ${builder} c)`;

const toMap = (money: MoneyRaw | null | undefined): Map<string, SignerMoney> =>
  new Map(Object.entries(money ?? {}).map(([id, m]) => [id, { cents: Number(m.cents), lastAt: m.last_at ?? null }]));

/**
 * Supporter pages as CTEs, the money flags over every signer on them, in a bundle's statement: the
 * columns to add (`page0`, `page1`, ..., `boosted`, `pledged`) and the CTEs they read. A flag the
 * show has off (`gates`) is not read.
 */
export function supporterPagesBundle(db: Db, subject: NominationKeys, pages: SupporterPageRequest[], gates: MoneyFlagGates) {
  const ctes = pages.map((page, i) => db.$with(`supporters_${i}`).as(supportersQuery(db, subject, page)));
  const signers = sql`(${sql.join(
    ctes.map((cte) => sql`select signer_key from ${cte} where signer_key is not null`),
    sql` union `,
  )})`;
  const columns: Record<string, SQL> = Object.fromEntries(ctes.map((cte, i) => [`page${i}`, jsonRows(cte, sql`s.n`)]));
  if (gates.boosted) columns.boosted = moneyByProfile(boostedCentsQuery(db, { ...subject, profileIds: signers }));
  if (gates.pledged) columns.pledged = moneyByProfile(pledgedCentsQuery(db, { ...subject, profileIds: signers }));
  return { ctes: ctes as WithSubquery[], columns };
}

type RawRow = { row: unknown; total?: unknown };

/** The pages' rows with their signers' flags, from a bundle's row (`supporterPagesBundle`). */
export function supporterPagesOf(row: Record<string, unknown>, count: number): ListPage<JsonRow>[] {
  const flags: SignerMoneyFlags = { boosted: toMap(row.boosted as MoneyRaw), pledged: toMap(row.pledged as MoneyRaw) };
  return Array.from({ length: count }, (_, i) => {
    return pageOf(row[`page${i}`] as RawRow[], (raw) => withFlags(rowOf<JsonRow>(raw), flags));
  });
}

function withFlags(row: JsonRow, flags: SignerMoneyFlags): JsonRow {
  const signer = typeof row.signer_id === "string" ? row.signer_id : null;
  const boost = signer ? flags.boosted.get(signer) : undefined;
  const pledge = signer ? flags.pledged.get(signer) : undefined;
  const { signer: signerRow, ...rest } = row;
  return {
    ...rest,
    boosted: boost !== undefined,
    boost_amount_cents: boost?.cents ?? null,
    boosted_at: boost?.lastAt ?? null,
    pledged: pledge !== undefined,
    pledge_amount_cents: pledge?.cents ?? null,
    pledged_at: pledge?.lastAt ?? null,
    signer: signerRow,
  };
}

/**
 * Supporter lists' first pages, each with its total, and every signer's money flags over all of them
 * (the live holes ask for All and Featured together): ONE statement. `gates` are the show's switches
 * (`boost_enabled`, the nomination's pledging), which the page already holds.
 */
export async function listSupporterPages(
  db: Db,
  query: NominationSubject & { pages: SupporterPageRequest[]; gates: MoneyFlagGates },
): Promise<ListPage<JsonRow>[]> {
  const subject = { podcastId: query.podcastId, nomineeProfileId: query.nomineeProfileId };
  const { ctes, columns } = supporterPagesBundle(db, subject, query.pages, query.gates);
  return supporterPagesOf(await runBundle(db, columns, ctes), query.pages.length);
}

/** One supporter list's first page (the Supporters section's tabs, read per request), so a tab renders as the first paint did. */
export async function listSupporters(
  db: Db,
  query: NominationSubject & SupporterPageRequest & { gates: MoneyFlagGates },
): Promise<ListPage<JsonRow>> {
  const [page] = await listSupporterPages(db, { podcastId: query.podcastId, nomineeProfileId: query.nomineeProfileId, gates: query.gates, pages: [{ filter: query.filter, limit: query.limit }] });
  return page;
}

const NONE = sql<RawRow[]>`'[]'::json`;

/**
 * THE SECTIONS BUNDLE (content tier), ONE statement: the first page of every list the page's sections
 * render from, with its true total: statements and questions (`topicsWithStatsQuery`, most upvoted,
 * 30-day window), the supporters (all and featured) with their signers' money flags, and the featured
 * videos. Named by the page's slugs (or ids): the pair's ids, its section switches and its money
 * switches are resolved in the same statement (`nominationKeys`, `pairGateQuery`), so the bundle starts
 * beside the page's core read, not after it. A section the page hides comes back empty (its lists are
 * read and dropped: a few index reads, against a round trip). Null when the pair has no nomination.
 */
export async function getNominationPageSections(db: Db, query: NominationPageSectionsQuery): Promise<NominationPageSectionsBundle | null> {
  const bundle = sectionsColumns(db, nominationKeys(query.pair), query.limits);
  return toSectionsBundle(await runBundle(db, bundle.columns, bundle.ctes), query.sectionDefaults, bundle.limits);
}

/**
 * The sections bundle's columns and CTEs, for a statement of its own (`getNominationPageSections`) or
 * a larger one (`getNominationPageContent`); map the row with `toSectionsBundle`.
 */
export function sectionsColumns(db: Db, keys: NominationKeys, requested: NominationPageSectionLimits | undefined) {
  const limits = { ...DEFAULT_LIMITS, ...definedOnly(requested) };
  const topics = (type: "statement" | "question") =>
    jsonRows<RawRow>(topicsWithStatsQuery(db, { podcastId: keys.podcastId, speakerProfileId: keys.nomineeProfileId, type, sort: "most_upvoted", trendingDays: 30, limit: limits.topics, offset: 0 })!, sql`s.n`);
  const supporters = supporterPagesBundle(db, keys, [{ limit: limits.signatures }, { filter: { featuredOnly: true }, limit: limits.featured_signatures }], { boosted: true, pledged: true });
  const columns: Record<string, SQL> = {
    gate: jsonOne<PairGateRaw>(pairGateQuery(db, keys)),
    statements: topics("statement"),
    questions: topics("question"),
    videos: jsonRows<RawRow>(nominationVideosQuery(db, { pair: keys, limit: limits.videos }), sql`s.n`),
    ...supporters.columns,
  };
  return { columns, ctes: supporters.ctes, limits };
}

/** A row holding `sectionsColumns` as the page reads it: the section and money switches applied; null without a nomination. */
export function toSectionsBundle(
  row: Record<string, unknown>,
  sectionDefaults: NominationPageSectionsQuery["sectionDefaults"],
  limits: ReturnType<typeof sectionsColumns>["limits"],
): NominationPageSectionsBundle | null {
  const gate = toPairGate(row.gate as PairGateRaw | null);
  if (!gate) return null;
  const sections = resolveSectionVisibility(sectionDefaults, gate.pageConfig);
  const money = gate.moneyFlagGates;
  const raw = row as Record<string, unknown>;
  const [signatures, featured] = supporterPagesOf({ ...raw, boosted: money.boosted ? raw.boosted : null, pledged: money.pledged ? raw.pledged : null }, 2);
  const shown = (on: boolean, raws: unknown) => (on ? pageOf(raws as RawRow[], rowOf<JsonRow>) : { rows: [] as JsonRow[], total: 0 });
  const statements = shown(sections.shape === true, row.statements);
  const questions = shown(sections.shape === true, row.questions);
  const videos = shown(sections.featured_videos === true, row.videos);
  return {
    topics: statements.rows,
    questions: questions.rows,
    total_topics: statements.total,
    total_questions: questions.total,
    signatures: signatures.rows,
    total_signatures: signatures.total,
    featured_signatures: featured.rows,
    total_featured_signatures: featured.total,
    videos: videos.rows,
    total_videos: videos.total,
    sections,
    limits,
  };
}

const definedOnly = (limits: NominationPageSectionLimits | undefined) =>
  Object.fromEntries(Object.entries(limits ?? {}).filter(([, v]) => typeof v === "number")) as NominationPageSectionLimits;
