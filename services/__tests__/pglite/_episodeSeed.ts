// The episode page's engagement rows the demo fixtures lack (the demo episode has a breakdown and a
// transcript but no comments, likes, ratings, reviews or saves, and its show one episode), added to
// THIS process's copy of the demo database (node's runner gives each file its own process), so the
// episode page's tests read every shape on real rows. `npm run test:pglite`.
import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { FIXTURES } from "@/mocks/demo/fixtures";
import { identityToken } from "@/utils/serverIdentity";

type Row = Record<string, unknown>;

export interface EpisodeSeed {
  podcastId: string;
  podcastSlug: string;
  episodeId: string;
  episodeSlug: string;
  /** A fan who commented, rated, liked and saved (the signed-in visitor). */
  viewer: { profileId: string; email: string; cookie: string };
}

/** The demo episode (JRE, Carmack) with comments (replies, likes, commenters' ratings), reviews, saves, and four more episodes on its show. */
export async function seedEpisodeEngagement(db: Db): Promise<EpisodeSeed> {
  const episode = (FIXTURES.episodes as Row[])[0];
  const podcast = (FIXTURES.podcasts as Row[]).find((p) => p.id === episode.podcast_id)!;
  const people = (FIXTURES.profiles as Row[]).map((p) => p.id as string);
  const [a, b, c, d] = people;
  const ep = episode.id as string;
  const pod = podcast.id as string;
  const run = (q: ReturnType<typeof sql>) => db.execute(q);

  // More from this show: four more, one without a date (sorted last), one an hour apart.
  await run(sql`insert into episodes (podcast_id, guid, slug, title, date_published, duration_seconds, image_url) values
    (${pod}, 'seed-1', 'seed-older', 'An older one', '2026-06-01T10:00:00Z', 3600, 'https://img.test/e1.jpg'),
    (${pod}, 'seed-2', 'seed-newer', 'A newer one', '2026-08-02T10:00:00Z', null, null),
    (${pod}, 'seed-3', 'seed-undated', 'No date', null, 61, null),
    (${pod}, 'seed-4', 'seed-hour', 'An hour later', '2026-08-02T11:00:00.123456Z', 7200, null)`);
  const [favEp] = ((await run(sql`select id from episodes where slug = 'seed-newer'`)) as unknown as { rows: { id: string }[] }).rows;

  // Ratings (b without a review), stars with halves so the average has digits.
  await run(sql`insert into episode_ratings (episode_id, profile_id, stars, review, created_at) values
    (${ep}, ${a}, 4.5, 'Carmack at his best.', '2026-08-01 10:00:00.123456+00'),
    (${ep}, ${b}, 4, null, '2026-08-01 11:00:00+00'),
    (${ep}, ${c}, 3.5, ${"Long\nbut worth it"}, '2026-08-02 09:30:00.5+00')`);

  // A thread: three top-level comments, two replies; d has no rating.
  await run(sql`insert into episode_comments (id, episode_id, profile_id, content, timestamp_ms, created_at) values
    ('00000000-0000-4000-8000-00000000c001', ${ep}, ${a}, 'The rockets part.', 3600000, '2026-08-01 12:00:00.111111+00'),
    ('00000000-0000-4000-8000-00000000c002', ${ep}, ${b}, 'Small teams win.', null, '2026-08-01 13:00:00+00'),
    ('00000000-0000-4000-8000-00000000c003', ${ep}, ${d}, ${"Two lines\nof thought"}, 120000, '2026-08-02 08:00:00+00')`);
  await run(sql`insert into episode_comments (id, episode_id, profile_id, parent_comment_id, content, created_at) values
    ('00000000-0000-4000-8000-00000000c004', ${ep}, ${c}, '00000000-0000-4000-8000-00000000c001', 'Agreed.', '2026-08-01 12:30:00+00'),
    ('00000000-0000-4000-8000-00000000c005', ${ep}, ${a}, '00000000-0000-4000-8000-00000000c002', 'Keen is the bet.', '2026-08-01 14:00:00+00')`);
  await run(sql`insert into episode_comment_likes (comment_id, profile_id) values
    ('00000000-0000-4000-8000-00000000c001', ${b}), ('00000000-0000-4000-8000-00000000c001', ${c}),
    ('00000000-0000-4000-8000-00000000c002', ${a}), ('00000000-0000-4000-8000-00000000c004', ${a})`);

  // Saves: two favorites, one watchlist; the viewer also favorited another episode of the show.
  await run(sql`insert into episode_saves (profile_id, episode_id, kind) values
    (${a}, ${ep}, 'favorite'), (${b}, ${ep}, 'favorite'), (${a}, ${ep}, 'watchlist'), (${a}, ${favEp.id}, 'favorite')`);

  const email = "seed-viewer@example.test";
  return {
    podcastId: pod,
    podcastSlug: podcast.slug as string,
    episodeId: ep,
    episodeSlug: episode.slug as string,
    viewer: { profileId: a, email, cookie: `dlogos_user=${encodeURIComponent(identityToken({ id: a, email, x_handle: null }))}` },
  };
}
