import { inArray, sql, type SQL } from "drizzle-orm";
import { podcasts, profiles } from "@/db/schema";
import { renderableImage } from "@/lib/images/renderable";
import { bareHandle, personName as namedPerson } from "@/services/profiles/identity";
import type { PersonRef, PodcastRef } from "./types";

/** The team's own accounts (seeded rows): never shown as a fan or as fan activity (BLD-1943). */
export const TEAM_USERNAMES: readonly string[] = ["dlogosxyz"];

/** `now()` minus a number of days, in SQL (no JS clock: these reads run inside caches). */
export const daysAgo = (days: number) => sql`now() - make_interval(days => ${Math.max(1, Math.floor(days))}::int)`;

/** The pair is not hidden (X4: the rule lives with the pair, `services/nominations/hidden.ts`). */
export { notHidden } from "@/services/nominations/hidden";

/** A Postgres timestamp as ISO, or null. */
export function iso(value: unknown): string | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** "First Last", else the bare handle, else "Speaker" (the RPCs' display rule). */
export const personName = (first: string | null | undefined, last: string | null | undefined, handle: string | null | undefined): string =>
  namedPerson(first, last, handle) || "Speaker";

/** The columns a `PodcastRef` is built from. */
export const podcastColumns = {
  podcastId: podcasts.id,
  podcastSlug: podcasts.slug,
  podcastName: podcasts.name,
  podcastImage: podcasts.imageUrl,
};

/** The columns a `PersonRef` is built from. */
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

export function toPodcastRef(row: PodcastCols): PodcastRef {
  return { id: row.podcastId, slug: row.podcastSlug, name: row.podcastName, imageUrl: renderableImage(row.podcastImage, "show") };
}

export function toPersonRef(row: PersonCols): PersonRef {
  return {
    id: row.personId,
    slug: row.personSlug || null,
    xHandle: bareHandle(row.personHandle),
    name: personName(row.personFirst, row.personLast, row.personHandle),
    imageUrl: renderableImage(row.personImage, "person"),
  };
}

export const unique = <T>(values: readonly (T | null | undefined)[]): T[] =>
  Array.from(new Set(values.filter((v): v is T => v !== null && v !== undefined && v !== "")));

/** `column in (ids)`, or false for no ids (an empty `in ()` is a syntax error). */
export const inIds = (column: Parameters<typeof inArray>[0], ids: readonly string[]): SQL =>
  ids.length > 0 ? inArray(column, [...ids]) : sql`false`;

/** Every list read clamps its `limit` to this. */
export const MAX_LIMIT = 500;
export const clamp = (limit: number) => Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit)));
