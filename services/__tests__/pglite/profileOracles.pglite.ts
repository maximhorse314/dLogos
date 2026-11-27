// The profile page's frozen oracles (`_oracle/profile*.ts`, frozen on 2026-10-21 from develop c5fd003dc)
// return the bytes today's reads return: the gate and hosted shows, the speaker board (`readBoard`), the
// speaker's stats, top fans, campaigns and Voices first page, the fan's episode activity and vote
// counts, the viewer's favourite and voted shows, and the speaker share card's page. For the demo's
// most-voted speaker and its most active fan, through demo mode's PGlite driver and through the live
// client (node-postgres over the wire, `_wire.ts`), so both drivers' value parsing is pinned. The
// profile refactor's parity test compares its bundles against these oracles. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { NODE_TYPE_THRESHOLD } from "@/constants";
import { getFanVoteCounts, getProfileGate } from "@/services/profiles";
import { listHostedPodcasts } from "@/services/podcasts";
import { getSpeakerStats, listHiddenPairs, listSpeakerNominations, listSpeakerTopFans } from "@/services/nominations";
import { fetchNominationBoostTotals, fetchNominationPledgeTotals } from "@/services/pledges";
import { listSpeakerCampaigns } from "@/services/campaigns";
import { listVoicesPage } from "@/services/media";
import { getProfileEpisodeActivity } from "@/services/episodes";
import { isSpeakerFavorite } from "@/services/favorites";
import { listVotedPodcasts } from "@/services/votes";
import { resolvePage } from "@/services/shareCards/resolve";
import { toSpeakerBoard } from "@/app/(app)/profiles/[slug]/_lib/speakerBoard";
import { getProfileGate as oldGate, listHostedPodcasts as oldHosted } from "./_oracle/profileGate";
import { readBoard as oldBoard } from "./_oracle/profileBoard";
import { getSpeakerStats as oldStats, listSpeakerCampaigns as oldCampaigns, listSpeakerTopFans as oldTopFans, listVoicesPage as oldVoices } from "./_oracle/profileSpeaker";
import { getFanVoteCounts as oldFanCounts, getProfileEpisodeActivity as oldEpisodeActivity, isSpeakerFavorite as oldIsFavorite, listVotedPodcasts as oldVoted } from "./_oracle/profileFan";
import { resolveSpeakerPage as oldSpeakerPage } from "./_oracle/profileShareCard";
import { serveOverTcp } from "./_wire";

type Row = Record<string, any>;
type Subject = { name: "speaker" | "fan"; id: string; slug: string; xHandle: string | null };

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
const subjects: Subject[] = [];
/** A signer of the speaker's (the signed-in visitor of `profileWaves.pglite.ts`). */
let voter: { profileId: string; email: string };

const rows = async (db: Db, query: ReturnType<typeof sql>) => ((await db.execute(query)) as unknown as { rows: Row[] }).rows;

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  // The most-voted speaker and a signer of theirs with an address; the fan with the most favourites and votes
  // (the subjects `profileWaves.pglite.ts` renders).
  const [speaker] = await rows(demo, sql`
    select n.id, n.slug, n.x_handle, s.signer_id, s.email from nomination_signatures s join profiles n on n.id = s.nominee_profile_id
    where n.slug is not null and s.signer_id is not null and s.email is not null
      and n.id = (select nominee_profile_id from nomination_signatures group by 1 order by count(*) desc limit 1)
    order by s.created_at limit 1`);
  assert.ok(speaker, "the demo has a voted speaker with a signer");
  const [fan] = await rows(demo, sql`
    select id, slug, x_handle from (
      select p.id, p.slug, p.x_handle,
        (select count(*) from podcast_favorites f where f.profile_id = p.id) + (select count(*) from speaker_favorites f where f.profile_id = p.id)
          + (select count(*) from nomination_favorites f where f.profile_id = p.id) + (select count(*) from nomination_signatures s where s.signer_id = p.id) as n
      from profiles p
      where p.slug is not null and p.slug <> ${speaker.slug} and coalesce(p.node_type, case when coalesce(p.x_follower_count, 0) >= ${NODE_TYPE_THRESHOLD} then 'kol' else 'fan' end) = 'fan'
        and coalesce(p.page_config ->> 'view_override', 'fan') = 'fan'
    ) t order by n desc, slug limit 1`);
  assert.ok(fan, "the demo has a fan");
  subjects.push({ name: "speaker", id: speaker.id, slug: speaker.slug, xHandle: speaker.x_handle }, { name: "fan", id: fan.id, slug: fan.slug, xHandle: fan.x_handle });
  voter = { profileId: speaker.signer_id, email: speaker.email };
  await seedWhatTheDemoLacks(demo, subjects[0], subjects[1]);
});

/**
 * The demo fixtures have no campaigns, speaker Voices, episode activity, speaker favourites, speaker
 * share alias, CTA config or share overrides, no boost and no hidden nomination with money on the speaker;
 * this process's own copy of the demo database gets some, so every shape is compared on real rows.
 */
async function seedWhatTheDemoLacks(db: Db, speaker: Subject, fan: Subject) {
  const run = (q: ReturnType<typeof sql>) => db.execute(q);
  const onBoard = await rows(db, sql`select distinct podcast_id from nomination_signatures where nominee_profile_id = ${speaker.id}`);
  const shows = await rows(db, sql`select id from podcasts where slug is not null order by id`);
  const other = shows.find((s) => !onBoard.some((b) => b.podcast_id === s.id))!;
  assert.ok(other, "a show the speaker is not nominated on");
  // A hidden nomination of the speaker's, with a signature and countable money (left out of the board,
  // the stats, the top fans and the pledge line).
  await run(sql`insert into nomination_signatures (podcast_id, nominee_profile_id, x_handle, signer_id, email, display_name, is_public, created_at)
    values (${other.id}, ${speaker.id}, ${speaker.xHandle}, ${fan.id}, 'hidden-fan@test.dev', 'Hidden Fan', true, now() - interval '1 day')`);
  await run(sql`insert into podcast_nomination_metadata (podcast_id, nominee_profile_id, page_config) values (${other.id}, ${speaker.id}, '{"hidden": true}'::jsonb)`);
  await run(sql`insert into podcast_pledges (podcast_id, nominee_profile_id, backer_id, status, conditional_status, total_amount_cents, is_public)
    values (${other.id}, ${speaker.id}, ${fan.id}, 'confirmed', 'active', 9900, true)`);
  // Boosts on a shown nomination: two boosters, one unpaid row.
  await run(sql`insert into nomination_boosts (podcast_id, nominee_profile_id, profile_id, amount_cents, status) values
    (${onBoard[0].podcast_id}, ${speaker.id}, ${fan.id}, 500, 'paid'),
    (${onBoard[0].podcast_id}, ${speaker.id}, ${voter.profileId}, 250, 'paid'),
    (${onBoard[0].podcast_id}, ${speaker.id}, ${voter.profileId}, 999, 'pending')`);
  // Hosted shows: two links, oldest first.
  await run(sql`insert into podcast_hosts (podcast_id, profile_id, position, created_at) values
    (${other.id}, ${speaker.id}, 5, '2026-01-02 10:00:00+00'), (${onBoard[0].podcast_id}, ${speaker.id}, 6, '2026-01-01 10:00:00+00')
    on conflict do nothing`);
  // Campaigns: an active one with three votes (a signature's, two anonymous), an archived one (left out).
  const [active] = await rows(db, sql`insert into campaigns (slug, title, hook, hero_image_url, status) values ('ask-sama', 'Ask Sam', 'A hook', 'https://img.test/c.png', 'active') returning id`);
  const [archived] = await rows(db, sql`insert into campaigns (slug, title, status) values ('old-sama', 'Old', 'archived') returning id`);
  const [cs] = await rows(db, sql`insert into campaign_speakers (campaign_id, x_handle) values (${active.id}, ${speaker.xHandle}) returning id`);
  await run(sql`insert into campaign_speakers (campaign_id, x_handle) values (${archived.id}, ${speaker.xHandle})`);
  const [sig] = await rows(db, sql`insert into campaign_signatures (campaign_id, display_name, first_name, email) values (${active.id}, '', 'Ada', 'ada@test.dev') returning id`);
  await run(sql`insert into campaign_speaker_votes (campaign_speaker_id, signature_id, anonymous_id, created_at) values
    (${cs.id}, ${sig.id}, null, '2026-10-01 10:00:00+00'), (${cs.id}, null, 'a0000000-0000-4000-8000-0000000000a1', '2026-10-02 10:00:00.123456+00'), (${cs.id}, null, 'a0000000-0000-4000-8000-0000000000a2', now())`);
  // Voices on the speaker's page: media, links, one pending, one only on a show.
  await run(sql`insert into podcast_embedded_media (podcast_id, nominee_profile_id, asset_url, asset_type, status, show_on_speaker, show_on_podcast, "order", creator_id, created_at) values
    (${onBoard[0].podcast_id}, ${speaker.id}, 'https://x.com/a/status/9', 'media', 'approved', true, false, 0, ${fan.id}, '2026-10-02 10:00:00.987654+00'),
    (null, ${speaker.id}, 'https://www.youtube.com/watch?v=x', 'media', 'approved', true, false, 1, null, now()),
    (null, ${speaker.id}, 'https://example.com/read', 'link', 'approved', true, false, 0, ${fan.id}, now()),
    (null, ${speaker.id}, 'https://example.com/pending', 'link', 'pending', true, false, 1, null, now()),
    (${onBoard[0].podcast_id}, ${speaker.id}, 'https://example.com/show-only', 'link', 'approved', false, true, 0, null, now())`);
  // The fan's episode shelf (the demo's one episode) and a favourite of the speaker.
  const [episode] = await rows(db, sql`select id from episodes limit 1`);
  await run(sql`insert into episode_saves (profile_id, episode_id, kind, created_at) values (${fan.id}, ${episode.id}, 'favorite', '2026-10-03 10:00:00.5+00'), (${fan.id}, ${episode.id}, 'watchlist', now())`);
  await run(sql`insert into episode_ratings (episode_id, profile_id, stars, review) values (${episode.id}, ${fan.id}, 4.5, 'Great')`);
  // Two instants: the old reads left a tie in no order (the builders break it by id), so a tie is no contract to compare.
  await run(sql`insert into episode_comments (episode_id, profile_id, content, timestamp_ms, created_at) values (${episode.id}, ${fan.id}, 'At 1:00', 60000, now() - interval '1 minute'), (${episode.id}, ${fan.id}, 'Later', null, now())`);
  await run(sql`insert into speaker_favorites (profile_id, speaker_profile_id, x_handle, comment) values (${fan.id}, ${speaker.id}, ${speaker.xHandle}, 'Yes')`);
  // The speaker card's alias, CTA config and overrides.
  await run(sql`insert into url_aliases (alias, entity_type, profile_id, source, disabled) values ('sam-auto', 'speaker', ${speaker.id}, 'auto', false), ('sam-admin', 'speaker', ${speaker.id}, 'admin', false), ('sam-off', 'speaker', ${speaker.id}, 'admin', true)`);
  await run(sql`insert into app_configs (key, value) values ('share_card_cta', '{"defaults":{"label":"Vote now","style":"gold"},"templates":{"speaker-default":{"enabled":false}}}')
    on conflict (key) do update set value = excluded.value`);
  await run(sql`update profiles set page_config = coalesce(page_config, '{}'::jsonb) || '{"share_overrides":{"ctaLabel":"Back Sam","seoDefaultVariant":"sd"}}'::jsonb where id = ${speaker.id}`);
}

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

const drivers = () => [
  ["pglite", demo],
  ["wire", live],
] as const;

/** The same bytes, or the first difference. */
function same(label: string, actual: unknown, expected: unknown) {
  const bytes = JSON.stringify(expected);
  assert.equal(JSON.stringify(actual), bytes, label);
  seen.push(bytes);
}

/** Every one of these was compared on real rows (a substring of the expected JSON seen at least once). */
function covered(name: string, needles: string[]) {
  for (const needle of needles) assert.ok(seen.some((json) => json.includes(needle)), `${name}: no comparison carried ${needle}`);
}
const seen: string[] = [];

/** Today's `readBoard` (loaders/speaker.ts), its three reads by `db`. */
async function todaysBoard(db: Db, profileId: string, count: number) {
  const args = { nomineeProfileIds: [profileId] };
  const [list, pledges, boosts, hidden] = await Promise.all([
    listSpeakerNominations(db, { nomineeProfileId: profileId, limit: count, include: { signatures: 5 } }),
    fetchNominationPledgeTotals(db, args),
    fetchNominationBoostTotals(db, args),
    listHiddenPairs(db).then((pairs) => pairs.filter((h) => h.nomineeProfileId === profileId)),
  ]);
  const board = toSpeakerBoard(list, { pledges, boosts }, profileId, count, hidden.map((h) => h.podcastId));
  // The frozen oracle predates P5's status badge (`nominationBadge`, unit-tested on its own).
  return { ...board, nominations: board.nominations.map(({ badge: _badge, ...n }) => n) };
}

test("gate and hosted shows: the oracles return today's gate and hosts for every subject", async () => {
  for (const [driver, db] of drivers()) {
    for (const s of subjects) {
      same(`${driver} ${s.name} gate`, await getProfileGate(db, { slug: s.slug }), await oldGate(db, { slug: s.slug }));
      same(`${driver} ${s.name} hosts`, await listHostedPodcasts(db, { profileId: s.id }), await oldHosted(db, { profileId: s.id }));
    }
    same(`${driver} missing gate`, await getProfileGate(db, { slug: "nobody-000000" }), await oldGate(db, { slug: "nobody-000000" }));
  }
  covered("gate", ["\"node_type\":\"kol\"", "\"node_type\":\"fan\"", "\"isRegistered\":", "\"page_config\":{", "\"slug\":"]);
});

test("speaker board: the oracle's readBoard returns today's board (rows, signatures, money, pledge line, pages)", async () => {
  for (const [driver, db] of drivers()) {
    for (const s of subjects) {
      for (const count of [12, 60, 1]) same(`${driver} ${s.name} board ${count}`, await todaysBoard(db, s.id, count), await oldBoard(db, s.id, count));
    }
  }
  covered("board", ["\"signatures\":[{", "\"signer\":{", "\"pledge_total_cents\":", "\"boost_total_cents\":", "\"pledge_summary\":{", "\"hasMore\":true", "\"nominations\":[]"]);
});

test("speaker reads: stats, top fans, campaigns and the Voices first page return today's bytes", async () => {
  for (const [driver, db] of drivers()) {
    for (const s of subjects) {
      same(`${driver} ${s.name} stats`, await getSpeakerStats(db, { nomineeProfileId: s.id }), await oldStats(db, { nomineeProfileId: s.id }));
      for (const limit of [10, 1]) {
        same(`${driver} ${s.name} top fans ${limit}`, await listSpeakerTopFans(db, { nomineeProfileId: s.id, limit }), await oldTopFans(db, { nomineeProfileId: s.id, limit }));
      }
      for (const voterKey of [{}, { anonymousId: "a0000000-0000-4000-8000-0000000000a1" }]) {
        const input = { username: s.xHandle ?? "", voter: voterKey };
        same(`${driver} ${s.name} campaigns ${JSON.stringify(voterKey)}`, await listSpeakerCampaigns(db, input), await oldCampaigns(db, input));
      }
      for (const [shown, linkList] of [[12, false], [12, true], [1, false]] as const) {
        const input = { surface: "speaker" as const, podcastId: null, nomineeProfileId: s.id, shown, linkList };
        same(`${driver} ${s.name} voices ${shown} ${linkList}`, await listVoicesPage(db, input), await oldVoices(db, input));
      }
    }
  }
  covered("speaker", ["\"activeNominations\":", "\"fans\":[{", "\"campaign_slug\":\"ask-sama\"", "\"has_voted\":true", "\"assetType\":\"media\"", "\"assetType\":\"link\"", "\"submitter\":{", "\"total\":"]);
});

test("fan and viewer reads: episode activity, vote counts, the favourite and the voted shows return today's bytes", async () => {
  const [speaker, fan] = subjects;
  for (const [driver, db] of drivers()) {
    for (const s of subjects) {
      same(`${driver} ${s.name} episodes`, await getProfileEpisodeActivity(db, { profileId: s.id, limit: 12 }), await oldEpisodeActivity(db, { profileId: s.id, limit: 12 }));
      same(`${driver} ${s.name} vote counts`, await getFanVoteCounts(db, { profileId: s.id }), await oldFanCounts(db, { profileId: s.id }));
    }
    for (const [a, b] of [[fan, speaker], [speaker, fan]]) {
      const input = { profileId: a.id, speakerProfileId: b.id };
      same(`${driver} favorite ${a.name}->${b.name}`, await isSpeakerFavorite(db, input), await oldIsFavorite(db, input));
    }
    for (const viewer of [voter, { profileId: voter.profileId, email: null }, { profileId: null, email: voter.email.toUpperCase() }, { profileId: null, email: null }]) {
      for (const s of subjects) {
        const input = { viewer, nomineeProfileId: s.id };
        same(`${driver} voted ${JSON.stringify(viewer)} ${s.name}`, await listVotedPodcasts(db, input), await oldVoted(db, input));
      }
    }
  }
  covered("fan", ["\"favorites\":[{", "\"ratings\":[{", "\"notes\":[{", "\"stars\":4.5", "\"votes\":", "true", "[\""]);
});

test("share card: the oracle resolves today's speaker page (and none for a fan or an unknown slug)", async () => {
  for (const [driver, db] of drivers()) {
    for (const person of [...subjects.map((s) => s.slug), ` ${subjects[0].slug.toUpperCase()} `, "nobody-000000"]) {
      const ref = { page: "speaker" as const, ids: { person } };
      same(`${driver} speaker card ${person}`, await resolvePage(db, ref), await oldSpeakerPage(db, ref));
    }
  }
  covered("share card", ["\"siteLabel\":\"dlogos.xyz/d/sam-admin\"", "\"overrides\":{\"ctaLabel\":\"Back Sam\"", "\"ctaConfig\":{\"defaults\":{\"label\":\"Vote now\"", "null"]);
});
