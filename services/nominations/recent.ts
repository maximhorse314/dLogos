import { sql } from "drizzle-orm";
import { nominationSignatures as ns, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { RecentlyVotedNomination } from "./types";

const MAX_WINDOW = 5000;
const MAX_LIMIT = 50;

/** A person as the card reads them, built in SQL (`p`: a `profiles` row alias). */
const person = (p: string) =>
  sql.raw(`case when ${p}.id is null then null else json_build_object('id', ${p}.id, 'firstName', ${p}.first_name, 'lastName', ${p}.last_name, 'xHandle', ${p}.x_handle, 'username', ${p}.username, 'slug', ${p}.slug, 'imageUrl', ${p}.image_url) end`);

/**
 * "Trending nominees" (the nomination page's carousel, site-wide), ONE statement: the most-voted
 * nominations among the last `window` signatures, most votes first (a tie: the one voted on most
 * recently first), the first `limit` of them; each with its newest vote's time and, when that vote is
 * public, its voter. Every signature counts, private ones included; a private voter is never named.
 * `offset` / `count` read a slice of those `limit` (the carousel's next slides) and `total` is how many
 * there are. Only the window's rows are grouped, and only the slice's people and shows are read.
 */
export async function pageRecentlyVotedNominations(
  db: Db,
  input: { window: number; limit: number; offset?: number; count?: number },
): Promise<{ rows: RecentlyVotedNomination[]; total: number }> {
  const window = Math.min(Math.max(1, Math.trunc(input.window)), MAX_WINDOW);
  const limit = Math.min(Math.max(1, Math.trunc(input.limit)), MAX_LIMIT);
  const offset = Math.max(0, Math.trunc(input.offset ?? 0));
  const count = Math.max(0, Math.min(limit, Math.trunc(input.count ?? limit)));
  const result = await db.execute(sql`
    with scan as (
      select w.*, row_number() over (order by w.created_at desc, w.id) as pos
      from (
        select ${ns.id} as id, ${ns.podcastId} as podcast_id, ${ns.xHandle} as x_handle, ${ns.nomineeProfileId} as nominee_profile_id,
               ${ns.signerId} as signer_id, ${ns.isPublic} as is_public, ${ns.createdAt} as created_at
        from ${ns} order by ${ns.createdAt} desc, ${ns.id} limit ${window}
      ) w
    ),
    top as (
      select podcast_id, nominee_profile_id, count(*)::int as votes, min(pos) as first
      from scan group by podcast_id, nominee_profile_id
      order by votes desc, first limit ${limit}
    ),
    slice as (select * from top order by votes desc, first limit ${count} offset ${offset})
    select
      (select count(*)::int from top t join ${podcasts} on ${podcasts.id} = t.podcast_id) as total,
      (select coalesce(json_agg(json_build_object(
         'podcast', json_build_object('id', pod.id, 'slug', pod.slug, 'name', pod.name, 'imageUrl', pod.image_url),
         'xHandle', s.x_handle,
         'nominee', ${person("nominee")},
         'votes', t.votes,
         'lastVoteAt', s.created_at::text,
         'lastVoter', case when s.is_public is true then ${person("voter")} end
       ) order by t.votes desc, t.first), '[]'::json)
       from slice t
       join scan s on s.pos = t.first
       join ${podcasts} pod on pod.id = t.podcast_id
       left join ${profiles} nominee on nominee.id = t.nominee_profile_id
       left join ${profiles} voter on voter.id = s.signer_id) as rows`);
  const [row] = (result as unknown as { rows: { total: number; rows: RecentlyVotedNomination[] }[] }).rows;
  return { rows: row?.rows ?? [], total: Number(row?.total ?? 0) };
}

/** The carousel's cards (`pageRecentlyVotedNominations`, all `limit` of them): one statement. */
export async function listRecentlyVotedNominations(db: Db, input: { window: number; limit: number }): Promise<RecentlyVotedNomination[]> {
  return (await pageRecentlyVotedNominations(db, input)).rows;
}
