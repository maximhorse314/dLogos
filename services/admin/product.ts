import { and, asc, count, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationSignatures, podcasts, topicComments, topics } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { resolvePerson } from "@/services/profiles";
import { toHandle } from "@/services/profiles/identity";
import type { HubSeedingStatus } from "./hub/types";
import { seedingStatus } from "./hub/seeding";
import { getConfirmedPledgeTotal } from "@/services/pledges";

/**
 * THE PRODUCT API'S NOMINATION READS (the orchestrator, `PRODUCT_API_KEY`): a pair's snapshot for an
 * Attio "Campaign" record, and its seeding checklist. Keyed by the podcast slug and the nominee's
 * handle, which is how the orchestrator names a pair; everything below the resolve is keyed by
 * profile id (`nominee_profile_id`), never the handle.
 */

export interface NominationSnapshot {
  podcast: {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    image_url: string | null;
    /** The feed URL; the field keeps its old name so the orchestrator's schema stays stable. */
    rss_url: string | null;
    website_url: string | null;
    author: unknown | null;
    itunes_id: number | null;
  };
  nominee: {
    x_handle: string;
    display_name: string | null;
    bio: string | null;
    avatar_url: string | null;
    source: "profile" | "none";
  };
  stats: {
    vote_count: number;
    pledge_total_cents: number;
    comment_count: number;
    created_at: string;
  };
  page_url: string;
}

async function resolvePair(db: Db, input: { slug: string; handle: string }) {
  const handle = toHandle(input.handle);
  if (!input.slug || !handle) throw new AppError("invalid_input", { details: { reason: "slug_and_handle_required" } });
  const [[podcast], person] = await Promise.all([
    db
      .select({
        id: podcasts.id,
        slug: podcasts.slug,
        name: podcasts.name,
        description: podcasts.description,
        imageUrl: podcasts.imageUrl,
        feedUrl: podcasts.feedUrl,
        websiteUrl: podcasts.websiteUrl,
        author: podcasts.author,
        itunesId: podcasts.itunesId,
      })
      .from(podcasts)
      .where(eq(podcasts.slug, input.slug))
      .limit(1),
    resolvePerson(db, handle),
  ]);
  if (!podcast || !person) throw new AppError("not_found", { details: { slug: input.slug, handle } });
  return { podcast, person, handle };
}

/** A pair's snapshot: the show, the nominee, the totals and the canonical page URL. */
export async function nominationSnapshot(db: Db, input: { slug: string; handle: string; origin: string }): Promise<NominationSnapshot> {
  const { podcast, person, handle } = await resolvePair(db, input);
  const pair = and(eq(nominationSignatures.podcastId, podcast.id), eq(nominationSignatures.nomineeProfileId, person.id));
  const [[votes], [first], [pledged], [comments]] = await Promise.all([
    db.select({ n: count() }).from(nominationSignatures).where(pair),
    db.select({ createdAt: nominationSignatures.createdAt }).from(nominationSignatures).where(pair).orderBy(asc(nominationSignatures.createdAt)).limit(1),
    // Confirmed pledges on the pair (`get_podcast_pledge_stats`'s rule, services/pledges).
    getConfirmedPledgeTotal(db, { podcastId: podcast.id, nomineeProfileId: person.id }).then((r) => [{ total: r.total_amount_cents }]),
    db
      .select({ n: count() })
      .from(topicComments)
      .innerJoin(topics, eq(topics.id, topicComments.topicId))
      .where(and(eq(topics.podcastId, podcast.id), eq(topics.speakerProfileId, person.id))),
  ]);
  const name = [person.first_name, person.last_name].filter((p) => p && p.trim()).join(" ").trim();
  return {
    podcast: {
      id: podcast.id,
      slug: podcast.slug,
      name: podcast.name,
      description: podcast.description ?? null,
      image_url: podcast.imageUrl ?? null,
      rss_url: podcast.feedUrl ?? null,
      website_url: podcast.websiteUrl ?? null,
      author: podcast.author ?? null,
      itunes_id: typeof podcast.itunesId === "number" ? podcast.itunesId : null,
    },
    nominee: { x_handle: handle, display_name: name || null, bio: person.bio ?? null, avatar_url: person.image_url ?? null, source: "profile" },
    stats: {
      vote_count: Number(votes?.n ?? 0),
      pledge_total_cents: Number(pledged?.total ?? 0),
      comment_count: Number(comments?.n ?? 0),
      created_at: first?.createdAt ? new Date(first.createdAt).toISOString() : new Date(0).toISOString(),
    },
    page_url: `${input.origin.replace(/\/$/, "")}/podcasts/${podcast.slug}/guests/${person.slug}`,
  };
}

/** A pair's seeding checklist, as the hub's (`seedingStatus`), for the orchestrator. */
export async function nominationSeedingStatus(db: Db, input: { slug: string; handle: string }): Promise<HubSeedingStatus> {
  const { podcast, person } = await resolvePair(db, input);
  return seedingStatus(db, { ref: { kind: "nomination", podcastId: podcast.id, profileId: person.id } });
}
