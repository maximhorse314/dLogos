// services/seeding/candidates.ts
//
// Sources a list of REAL dLogos podcasts to hand the "similar podcasts" prompt as
// candidates. Without this the LLM invents shows/slugs that don't exist on
// dLogos, so the rendered "similar podcasts" links go nowhere. We instead give it
// our own catalog (category-matched first, topped up by popularity) and instruct
// it to pick ONLY from the list and return each show's exact slug — which resolves
// to a real dLogos page.
//
// One core (`listCandidatePodcasts`), two callers: ops-runner's generation (a trusted server, through
// callService) and the hub's copy-prompt path (`candidatePodcasts`, the hub variant that checks the
// caller's role first; the PasteFromAIPanel calls it through `podcastCandidatesAction`).

import { and, arrayOverlaps, desc, eq, ne, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { podcasts } from "@/db/schema";
import { requireHubRole, type HubActor } from "@/services/admin/actor";

export interface CandidatePodcast {
  slug: string;
  name: string;
  description: string | null;
  categories: string[] | null;
}

const cleanCategories = (value: unknown): string[] => (Array.isArray(value) ? value.filter((c): c is string => typeof c === "string" && c.length > 0) : []);

/**
 * Up to `max` real candidate podcasts for the given podcast: category-overlapping shows first
 * (ranked by Podcast Index popularity), then topped up with the most popular shows overall until
 * at least `min` are gathered. The podcast itself and dead feeds are excluded; de-duped by slug.
 * The podcast's categories are read here unless the caller passes them.
 */
export async function listCandidatePodcasts(
  db: Db,
  input: { podcastId: string; categories?: string[]; min?: number; max?: number },
): Promise<CandidatePodcast[]> {
  const min = input.min ?? 10;
  const max = input.max ?? 20;
  let categories = input.categories;
  if (!categories) {
    const [own] = await db.select({ categories: podcasts.categories }).from(podcasts).where(eq(podcasts.id, input.podcastId)).limit(1);
    categories = cleanCategories(own?.categories);
  }
  const cats = categories.filter(Boolean);
  const bySlug = new Map<string, CandidatePodcast>();
  const pick = { slug: podcasts.slug, name: podcasts.name, description: podcasts.description, categories: podcasts.categories };
  const live = and(ne(podcasts.id, input.podcastId), eq(podcasts.isDead, false));
  const popular = sql`${podcasts.piPopularityScore} DESC NULLS LAST`;
  const add = (rows: Array<{ slug: string | null; name: string | null; description: string | null; categories: string[] | null }>) => {
    for (const row of rows) {
      if (bySlug.size >= max) break;
      if (!row.slug || !row.name || bySlug.has(row.slug)) continue;
      bySlug.set(row.slug, { slug: row.slug, name: row.name, description: row.description ?? null, categories: Array.isArray(row.categories) ? cleanCategories(row.categories) : null });
    }
  };

  // 1) Category-matched, most popular first.
  if (cats.length > 0) add(await db.select(pick).from(podcasts).where(and(live, arrayOverlaps(podcasts.categories, cats))).orderBy(popular).limit(max));
  // 2) Top up with globally-popular shows if short of `min`.
  if (bySlug.size < min) add(await db.select(pick).from(podcasts).where(live).orderBy(popular, desc(podcasts.id)).limit(max + bySlug.size));

  return Array.from(bySlug.values()).slice(0, max);
}

/** The hub's read: the caller is a dLogos admin or a manager of this podcast. */
export async function candidatePodcasts(
  db: Db,
  input: { podcastId: string; actor: HubActor; categories?: string[]; min?: number; max?: number },
): Promise<CandidatePodcast[]> {
  await requireHubRole(db, { actor: input.actor, podcastId: input.podcastId });
  return listCandidatePodcasts(db, input);
}

/** Render the candidate list as a compact block for the prompt template. */
export function formatCandidatePodcasts(candidates: CandidatePodcast[]): string {
  if (candidates.length === 0) return "(no candidate podcasts available)";
  return candidates
    .map((c) => {
      const cats = c.categories && c.categories.length ? ` [${c.categories.slice(0, 3).join(", ")}]` : "";
      const desc = c.description ? `: ${c.description.replace(/\s+/g, " ").trim().slice(0, 160)}` : "";
      return `- slug: ${c.slug} | ${c.name}${cats}${desc}`;
    })
    .join("\n");
}
