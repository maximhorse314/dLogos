import { and, count, countDistinct, desc, eq, exists, gte, isNotNull, lte, notExists, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { episodeSpeakers, episodes, podcastHosts, podcasts, profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import type { HostSuggestion } from "./speakerTypes";

/**
 * HOST SUGGESTIONS (spec §6.2, host hardening, computed on read): a resolved person who speaks at
 * length on most of a show's recent processed episodes but is not in `podcast_hosts`. Nothing adds a
 * host by itself, because hosts decide what counts as guest-hosting; an admin accepts one.
 */

/** A show's last processed episodes the rule looks at, and how many it needs. */
const RECENT_EPISODES = 20;
const MIN_CHECKED = 5;
/** Five minutes of speaking in at least 60% of them. */
const MIN_SPEAKING_MS = 300_000;
const MIN_SHARE = 0.6;

const fullName = (p: { first_name: string | null; last_name: string | null }) => [p.first_name, p.last_name].filter(Boolean).join(" ").trim();

/** The suggestions, most episodes first (the dropped `podcast_index_host_suggestions`, with the names it was shown with). */
export async function listHostSuggestions(db: Db, { limit }: { limit: number }): Promise<HostSuggestion[]> {
  const processed = db.$with("hs_processed").as(
    db
      .select({
        pid: episodes.podcastId,
        eid: episodes.id,
        rn: sql<number>`row_number() over (partition by ${episodes.podcastId} order by ${episodes.datePublished} desc nulls last)`.as("hs_rn"),
      })
      .from(episodes)
      .where(exists(db.select({ one: sql`1` }).from(episodeSpeakers).where(eq(episodeSpeakers.episodeId, episodes.id)))),
  );
  const last = db.$with("hs_last").as(db.select({ pid: processed.pid, eid: processed.eid }).from(processed).where(lte(processed.rn, RECENT_EPISODES)));
  const checked = db.$with("hs_checked").as(db.select({ pid: last.pid, checkedN: count().as("hs_checked_n") }).from(last).groupBy(last.pid));
  const spoke = db.$with("hs_spoke").as(
    db
      .select({ pid: last.pid, prof: episodeSpeakers.profileId, spokeN: countDistinct(last.eid).as("hs_spoke_n") })
      .from(last)
      .innerJoin(episodeSpeakers, eq(episodeSpeakers.episodeId, last.eid))
      .where(
        and(
          isNotNull(episodeSpeakers.profileId),
          eq(episodeSpeakers.resolution, "resolved"),
          gte(sql`coalesce(${episodeSpeakers.speakingMs}, 0)`, MIN_SPEAKING_MS),
        ),
      )
      .groupBy(last.pid, episodeSpeakers.profileId),
  );

  const rows = await db
    .with(processed, last, checked, spoke)
    .select({
      podcast_id: spoke.pid,
      podcast_name: podcasts.name,
      profile_id: spoke.prof,
      first_name: profiles.firstName,
      last_name: profiles.lastName,
      slug: profiles.slug,
      episodes_with: spoke.spokeN,
      episodes_checked: checked.checkedN,
    })
    .from(spoke)
    .innerJoin(checked, eq(checked.pid, spoke.pid))
    .innerJoin(podcasts, eq(podcasts.id, spoke.pid))
    .innerJoin(profiles, eq(profiles.id, spoke.prof))
    .where(
      and(
        gte(checked.checkedN, MIN_CHECKED),
        gte(sql`${spoke.spokeN}::numeric / ${checked.checkedN}`, MIN_SHARE),
        notExists(
          db
            .select({ one: sql`1` })
            .from(podcastHosts)
            .where(and(eq(podcastHosts.podcastId, spoke.pid), eq(podcastHosts.profileId, spoke.prof))),
        ),
      ),
    )
    .orderBy(desc(spoke.spokeN), spoke.pid)
    .limit(limit);

  return rows.map((r) => ({
    podcast_id: r.podcast_id,
    podcast_name: r.podcast_name,
    profile_id: r.profile_id as string,
    name: fullName(r),
    slug: r.slug,
    episodes_with: Number(r.episodes_with),
    episodes_checked: Number(r.episodes_checked),
  }));
}

/**
 * An admin accepts a suggestion: the person becomes the show's last host (never displacing the
 * primary); already a host is not an error. Returns the names the admin's message uses.
 * `not_found` when the show or the person is gone.
 */
export async function acceptHostSuggestion(db: Db, { podcastId, profileId }: { podcastId: string; profileId: string }): Promise<{ name: string; show: string }> {
  return db.transaction(async (tx) => {
    const [show] = await tx.select({ name: podcasts.name }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1);
    const [person] = await tx.select({ first_name: profiles.firstName, last_name: profiles.lastName }).from(profiles).where(eq(profiles.id, profileId)).limit(1);
    if (!show || !person) throw new AppError("not_found", { details: { reason: show ? "profile" : "podcast" } });
    const [lastHost] = await tx
      .select({ position: podcastHosts.position })
      .from(podcastHosts)
      .where(eq(podcastHosts.podcastId, podcastId))
      .orderBy(desc(podcastHosts.position))
      .limit(1);
    await tx
      .insert(podcastHosts)
      .values({ podcastId, profileId, position: lastHost ? lastHost.position + 1 : 0 })
      .onConflictDoNothing({ target: [podcastHosts.podcastId, podcastHosts.profileId] });
    return { name: fullName(person), show: show.name };
  });
}
