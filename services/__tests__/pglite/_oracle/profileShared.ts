// FROZEN ORACLE (2026-10-21): the helpers the profile page's reads use, copied verbatim from develop
// (c5fd003dc) before the profile refactor, so the profile oracles depend on nothing the refactor
// changes. Never import it from app code. See profileOracles.pglite.ts.
import { Column, is, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { PgBigInt64, PgDate, PgNumeric, PgNumericBigInt, PgTimestamp, PgTimestampString } from "drizzle-orm/pg-core";
import { podcastNominationMetadata as meta, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";

// ─── constants.ts ───────────────────────────────────────────────────────────

export const NODE_TYPE_THRESHOLD = 10000;
export const NODE_TYPE_FAN = "fan";
export const NODE_TYPE_KOL = "kol";

// ─── db/bundle.ts ───────────────────────────────────────────────────────────

type JsonInput = Column | SQL | SQL.Aliased;

/** An id a builder filters on: a value the caller holds, or an expression the statement resolves itself. */
export type IdRef = string | SQL;

export function jsonValue(value: JsonInput): SQL {
  if (!is(value, Column)) return sql`${value}`;
  if (is(value, PgTimestampString) || is(value, PgNumeric)) return sql`${value}::text`;
  if (is(value, PgTimestamp) || is(value, PgDate) || is(value, PgBigInt64) || is(value, PgNumericBigInt)) {
    throw new Error(`[db/bundle] ${value.name}: a date- or bigint-mode column has no JSON form; select it as text`);
  }
  return sql`${value}`;
}

export function isoText(value: Column | SQL): SQL<string | null> {
  return sql<string | null>`to_char(${value} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
}

export function jsonObject(fields: Record<string, JsonInput>): SQL {
  const pairs = Object.entries(fields).map(([key, value]) => sql`${sql.raw(`'${key.replace(/'/g, "''")}'`)}, ${jsonValue(value)}`);
  return sql`json_build_object(${sql.join(pairs, sql`, `)})`;
}

export function jsonFields<T extends Record<string, JsonInput>>(fields: T): { [K in keyof T]: SQL.Aliased<unknown> } {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, jsonValue(value).as(key)])) as { [K in keyof T]: SQL.Aliased<unknown> };
}

export function countOf(table: SQLWrapper, where: SQL | undefined): SQL<number> {
  return sql<number>`(select count(*) from ${table}${where ? sql` where ${where}` : sql``})`;
}

export function rowColumns(row: SQL, order: SQL[], total?: SQL<number>) {
  return {
    row: row.as("row"),
    n: sql<number>`row_number() over (order by ${sql.join(order, sql`, `)})`.as("n"),
    ...(total ? { total: total.as("total") } : {}),
  };
}

export function jsonRows<T = Record<string, unknown>>(subquery: SQLWrapper, orderBy?: SQL): SQL<T[]> {
  return sql<T[]>`(select coalesce(json_agg(to_json(s)${orderBy ? sql` order by ${orderBy}` : sql``}), '[]'::json) from ${subquery} s)`;
}

export function jsonOne<T = Record<string, unknown>>(subquery: SQLWrapper): SQL<T | null> {
  return sql<T | null>`(select to_json(s) from ${subquery} s limit 1)`;
}

export const oneRow = sql`(select 1) as one`;

export async function runBundle<T extends Record<string, SQL | SQL.Aliased>>(db: Db, columns: T) {
  const [row] = await db.select(columns).from(oneRow);
  return row;
}

export interface ListPage<T> {
  rows: T[];
  total: number;
}

export function pageOf<R extends { total?: unknown }, T>(raws: R[], toRow: (raw: R) => T): ListPage<T> {
  return { rows: raws.map(toRow), total: Number(raws[0]?.total ?? 0) };
}

export const rowOf = <T>(raw: { row: unknown }) => raw.row as T;

// ─── utils/utils.ts ─────────────────────────────────────────────────────────

export const getHighResTwitterAvatar = (url: string): string => {
  if (url && url.includes("_normal.")) {
    return url.replace("_normal.", ".");
  }
  return url;
};

export function getPublicFileUrl(fileName?: string | null, bucket: string = "avatars"): string | null {
  if (!fileName || fileName.trim() === "") {
    return null;
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) {
    console.warn("NEXT_PUBLIC_SUPABASE_URL environment variable is not set");
    return null;
  }
  return `${supabaseUrl}/storage/v1/object/public/${bucket}//${fileName.trim()}`;
}

export function getAvatarImageUrl(imageUrl?: string | null, bucket: string = "avatars"): string | null {
  if (!imageUrl || imageUrl.trim() === "") {
    return null;
  }
  if (imageUrl.includes("https")) {
    return imageUrl;
  }
  if (imageUrl.trim().startsWith("/")) {
    return imageUrl.trim();
  }
  return getPublicFileUrl(imageUrl, bucket);
}

// ─── lib/images/renderable.ts ───────────────────────────────────────────────

const RETIRED_PROXY_PATH = "/api/v2/image-proxy";

export function unwrapProxiedImage(raw: string): string {
  const url = raw.trim();
  const at = url.indexOf(`${RETIRED_PROXY_PATH}?`);
  if (at < 0 || (at > 0 && !/^https?:\/\/[^/?#]+$/.test(url.slice(0, at)))) return url;
  return new URLSearchParams(url.slice(at + RETIRED_PROXY_PATH.length + 1)).get("url")?.trim() ?? "";
}

const PLACEHOLDERS = ["/images/podcast_banner.png", "/images/fallback.png"];

export function renderableImage(raw: string | null | undefined, kind: "person" | "show"): string | null {
  let url = unwrapProxiedImage(typeof raw === "string" ? raw : "");
  if (!url || PLACEHOLDERS.some((p) => url.endsWith(p))) return null;
  if (kind === "person" && !/^([a-z][a-z0-9+.-]*:|\/)/i.test(url)) url = getAvatarImageUrl(url) ?? "";
  if (kind === "person") url = getHighResTwitterAvatar(url) ?? url;
  if (url.startsWith("https://")) return url;
  return url.startsWith("/") && !url.startsWith("//") ? url : null;
}

// ─── services/profiles/identity.ts ──────────────────────────────────────────

type Part = string | null | undefined;

export function toHandle(handle: Part): string | null {
  const bare = bareHandle(handle);
  return bare ? `@${bare}` : null;
}

export function bareHandle(handle: Part): string {
  return (handle ?? "").trim().replace(/^@+/, "").toLowerCase();
}

/** `identity.personName`: "First Last", else the bare handle, else `""`. */
export function identityName(first: Part, last: Part, handle?: Part): string {
  const full = [first, last].map((part) => (part ?? "").trim()).filter(Boolean).join(" ");
  return full || bareHandle(handle);
}

// ─── services/nominations/hidden.ts ─────────────────────────────────────────

export const notHidden = (podcastId: SQLWrapper, nomineeProfileId: SQLWrapper) =>
  sql`not exists (select 1 from ${meta} where ${meta.podcastId} = ${podcastId} and ${meta.nomineeProfileId} = ${nomineeProfileId} and ${meta.pageConfig} @> '{"hidden": true}'::jsonb)`;

// ─── services/discovery/rows.ts ─────────────────────────────────────────────

export const daysAgo = (days: number) => sql`now() - make_interval(days => ${Math.max(1, Math.floor(days))}::int)`;

export function iso(value: unknown): string | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** `rows.personName`: "First Last", else the bare handle, else "Speaker". */
export const personName = (first: string | null | undefined, last: string | null | undefined, handle: string | null | undefined): string =>
  identityName(first, last, handle) || "Speaker";

export const podcastColumns = {
  podcastId: podcasts.id,
  podcastSlug: podcasts.slug,
  podcastName: podcasts.name,
  podcastImage: podcasts.imageUrl,
};

export const personColumns = {
  personId: profiles.id,
  personSlug: profiles.slug,
  personHandle: profiles.xHandle,
  personFirst: profiles.firstName,
  personLast: profiles.lastName,
  personImage: profiles.imageUrl,
};

export type PodcastCols = { podcastId: string; podcastSlug: string; podcastName: string; podcastImage: string | null };
export type PersonCols = {
  personId: string;
  personSlug: string | null;
  personHandle: string | null;
  personFirst: string | null;
  personLast: string | null;
  personImage: string | null;
};

export function toPodcastRef(row: PodcastCols) {
  return { id: row.podcastId, slug: row.podcastSlug, name: row.podcastName, imageUrl: renderableImage(row.podcastImage, "show") };
}

export function toPersonRef(row: PersonCols) {
  return {
    id: row.personId,
    slug: row.personSlug || null,
    xHandle: bareHandle(row.personHandle),
    name: personName(row.personFirst, row.personLast, row.personHandle),
    imageUrl: renderableImage(row.personImage, "person"),
  };
}

export const MAX_LIMIT = 500;
export const clamp = (limit: number) => Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit)));
