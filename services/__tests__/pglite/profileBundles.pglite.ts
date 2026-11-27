// PARITY of the profile page's statements (`services/profiles` `getProfilePageEntity`,
// `getProfilePageContent`, `getProfilePageLive`, the board and the money): each part, read inside its one
// statement keyed by the profile's slug, equals what its runner answers by the profile's id, and every
// runner equals its frozen oracle (the reads before this branch), for every demo profile (speakers and
// fans), through both drivers (PGlite, and the live node-postgres client over the wire). The content
// statement reads only the rendered view's parts and the speaker sections the layout shows: elsewhere a
// part is the runner's answer for nobody. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { PROFILE_PAGE_LIMITS as L } from "@/lib/profile/pageLimits";
import { getFanVoteCounts, getProfileGate } from "@/services/profiles";
import { getProfilePageContent, getProfilePageEntity, getProfilePageLive, getProfilePageViewer, getSpeakerBoard, getSpeakerMoney, type ProfilePageContent } from "@/services/profiles/page";
import type { ProfileViewScope } from "@/services/profiles/layout";
import { resolveProfileViewKind } from "@/lib/profile/viewOverride";
import { resolveSpeakerSections, type SpeakerSectionCanonicalId } from "@/lib/profile/sections";
import { NODE_TYPE_KOL } from "@/constants";
import { listHiddenPairs, listSpeakerNominations } from "@/services/nominations";
import { listNominationPledgeTotals } from "@/services/pledges";
import { listPaidBoostRows } from "@/services/boosts";
import { listVotedPodcasts } from "@/services/votes";
import { listHostedPodcasts } from "@/services/podcasts";
import { resolvePage } from "@/services/shareCards/resolve";
import { listFanActivity, listSpeakerActivity } from "@/services/discovery";
import { listProfileAppearances } from "@/services/podcastIndex";
import { listSpeakerCampaigns } from "@/services/campaigns";
import { getSpeakerStats, listSpeakerTopFans } from "@/services/nominations";
import { listVoicesPage } from "@/services/media";
import { isSpeakerFavorite, listFavoritePodcasts, listNominationFavorites, listSpeakerFavorites } from "@/services/favorites";
import { getProfileEpisodeActivity } from "@/services/episodes";
import { buildNominationBoostTotals, buildNominationPledgeTotals } from "@/lib/pledging/nominationTotals";
import { toSpeakerBoard } from "@/app/(app)/profiles/[slug]/_lib/speakerBoard";
import { readBoard as oldBoard } from "./_oracle/profileBoard";
import { getProfileGate as oldGate, listHostedPodcasts as oldHosted } from "./_oracle/profileGate";
import { getSpeakerStats as oldStats, listSpeakerCampaigns as oldCampaigns, listSpeakerTopFans as oldTopFans, listVoicesPage as oldVoices } from "./_oracle/profileSpeaker";
import { getFanVoteCounts as oldVoteCounts, getProfileEpisodeActivity as oldEpisodes, isSpeakerFavorite as oldFavorite, listVotedPodcasts as oldVoted } from "./_oracle/profileFan";
import { resolveSpeakerPage as oldSpeakerPage } from "./_oracle/profileShareCard";
import { serveOverTcp } from "./_wire";

type Row = Record<string, any>;
type Person = { id: string; slug: string; xHandle: string | null };

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let people: Person[] = [];

const rows = async (db: Db, q: ReturnType<typeof sql>) => ((await db.execute(q)) as unknown as { rows: Row[] }).rows;
const LIMITS = { activity: L.activity, topFans: L.topFans, voices: L.voices, favorites: L.favorites, nominationFavorites: L.nominationFavorites, episodeShelf: L.episodeShelf, appearances: L.appearances };
/** Nobody's id: a runner's answer for it is what a part reads where it does not render. */
const NOBODY = "00000000-0000-4000-8000-000000000000";

/** What the content statement must answer for a person, by the runners: the rendered view's parts (the
 *  speaker's sections only where the layout shows them), nobody's answer for the rest. */
async function expectedContent(db: Db, p: Person, view: "speaker" | "fan", shown: (id: SpeakerSectionCanonicalId) => boolean): Promise<ProfilePageContent> {
  const sp = (on: boolean) => (on ? p.id : NOBODY);
  const speaker = view === "speaker";
  const fanId = speaker ? NOBODY : p.id;
  const handle = speaker && shown("topics") ? p.xHandle : null;
  return {
    speaker: {
      activity: await listSpeakerActivity(db, { profileId: sp(speaker), page: 1, perPage: L.activity }),
      campaigns: handle ? await listSpeakerCampaigns(db, { username: handle, voter: {} }) : [],
      topFans: await listSpeakerTopFans(db, { nomineeProfileId: sp(speaker && shown("community")), limit: L.topFans }),
      voices: await listVoicesPage(db, { surface: "speaker", podcastId: null, nomineeProfileId: sp(speaker && shown("voices")), shown: L.voices, linkList: false }),
      appearances: await listProfileAppearances(db, { profileId: sp(speaker && shown("appearances")), limit: L.appearances }),
    },
    fan: {
      podcasts: await listFavoritePodcasts(db, { profileId: fanId, limit: L.favorites }),
      speakers: await listSpeakerFavorites(db, { profileId: fanId, limit: L.favorites }),
      nominations: await listNominationFavorites(db, { profileId: fanId, limit: L.nominationFavorites }),
      activity: await listFanActivity(db, { profileId: fanId, page: 1, perPage: L.activity }),
      episodes: await getProfileEpisodeActivity(db, { profileId: fanId, limit: L.episodeShelf }),
    },
  };
}

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  await seedWhatTheDemoLacks(demo);
  people = (await rows(demo, sql`select id, slug, x_handle from profiles where slug is not null order by slug`)).map((r) => ({ id: r.id, slug: r.slug, xHandle: r.x_handle }));
  assert.ok(people.length > 10, "the demo has profiles");
});

after(async () => {
  await (live as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  await stop();
});

/** Host links, a legacy campaign with votes, favourites, saved and rated episodes: the demo has none. */
async function seedWhatTheDemoLacks(db: Db) {
  const [speaker] = await rows(db, sql`select n.id, n.x_handle from nomination_signatures s join profiles n on n.id = s.nominee_profile_id where n.x_handle is not null group by 1, 2 order by count(*) desc limit 1`);
  const shows = await rows(db, sql`select id from podcasts order by slug limit 3`);
  const fans = await rows(db, sql`select id from profiles where slug is not null and id <> ${speaker.id} order by slug limit 2`);
  for (const [i, show] of Array.from(shows.entries())) {
    await db.execute(sql`insert into podcast_hosts (podcast_id, profile_id, position, created_at) values (${show.id}, ${speaker.id}, ${9 + i}, now() - ${`${i} days`}::interval) on conflict do nothing`);
  }
  const [campaign] = await rows(db, sql`insert into campaigns (slug, title, hook, status) values ('profile-bundles', 'A campaign', 'Hook', 'active') returning id`);
  const [cs] = await rows(db, sql`insert into campaign_speakers (campaign_id, x_handle, display_name) values (${campaign.id}, ${speaker.x_handle}, 'Speaker') returning id`);
  for (let i = 0; i < 7; i++) {
    await db.execute(sql`insert into campaign_speaker_votes (campaign_speaker_id, anonymous_id, created_at) values (${cs.id}, gen_random_uuid(), now() - ${`${i} hours`}::interval)`);
  }
  for (const fan of fans) {
    for (const [j, show] of Array.from(shows.entries())) await db.execute(sql`insert into podcast_favorites (profile_id, podcast_id, created_at) values (${fan.id}, ${show.id}, now() - ${`${j} minutes`}::interval) on conflict do nothing`);
    await db.execute(sql`insert into speaker_favorites (profile_id, speaker_profile_id, x_handle) values (${fan.id}, ${speaker.id}, ${speaker.x_handle})`);
  }
}

for (const [driver, dbOf] of [
  ["PGlite", () => demo],
  ["the live client", () => live],
] as const) {
  test(`${driver}: each part of the profile page's statements equals its runner, for every profile`, async () => {
    const db = dbOf();
    let nonEmpty = 0;
    for (const p of people) {
      const [entity, livePart] = await Promise.all([getProfilePageEntity(db, { slug: p.slug }), getProfilePageLive(db, { slug: p.slug })]);
      assert.deepStrictEqual(entity.gate, await getProfileGate(db, { slug: p.slug }), `${p.slug}: gate`);
      assert.deepStrictEqual(entity.hosted, await listHostedPodcasts(db, { profileId: p.id }), `${p.slug}: hosted`);
      assert.equal(entity.nominated, (await listSpeakerNominations(db, { nomineeProfileId: p.id, limit: 1 })).total > 0, `${p.slug}: nominated`);

      // The content statement, for the default view (decided in the statement) and for each view a `?v=` names.
      const gate = entity.gate!;
      const byDefault = resolveProfileViewKind(gate, null) === NODE_TYPE_KOL ? "speaker" : "fan";
      const layout = new Set(resolveSpeakerSections(gate.page_config?.sections).map((s) => s.entry.id));
      const shown = (id: SpeakerSectionCanonicalId) => layout.has(id);
      const byScope = new Map<ProfileViewScope, ProfilePageContent>();
      for (const scope of [null, "speaker", "fan"] as ProfileViewScope[]) {
        const got = await getProfilePageContent(db, { slug: p.slug, view: scope, limits: LIMITS });
        assert.deepStrictEqual(got, await expectedContent(db, p, scope ?? byDefault, shown), `${p.slug}: content (${scope ?? "default"} view)`);
        byScope.set(scope, got);
      }
      const sp = byScope.get("speaker")!.speaker;
      const fan = byScope.get("fan")!.fan;

      assert.deepStrictEqual(livePart.stats, await getSpeakerStats(db, { nomineeProfileId: p.id }), `${p.slug}: stats`);

      for (const limit of [3, L.board]) {
        const board = await getSpeakerBoard(db, { slug: p.slug, limit, signatures: L.boardSignatures });
        assert.equal(board.profileId, p.id, `${p.slug}: board profile`);
        assert.deepStrictEqual(board.list, await listSpeakerNominations(db, { nomineeProfileId: p.id, limit, include: { signatures: L.boardSignatures } }), `${p.slug}: board rows (${limit})`);
        assert.deepStrictEqual(board.stats, livePart.stats, `${p.slug}: board stats`);
        assert.deepStrictEqual(board.og, await resolvePage(db, { page: "speaker", ids: { person: p.slug } }), `${p.slug}: og facts`);
        nonEmpty += board.list.rows.length;
      }
      const money = await getSpeakerMoney(db, { slug: p.slug });
      const byPair = <T extends { podcast_id: string }>(rs: T[]) => rs.slice().sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      assert.equal(money.profileId, p.id, `${p.slug}: money profile`);
      assert.deepStrictEqual(byPair(money.pledges), byPair(await listNominationPledgeTotals(db, { nomineeProfileIds: [p.id] })), `${p.slug}: pledges`);
      assert.deepStrictEqual(byPair(money.boosts), byPair(await listPaidBoostRows(db, { nomineeProfileIds: [p.id] })), `${p.slug}: boosts`);
      assert.deepStrictEqual(money.hidden, (await listHiddenPairs(db)).filter((h) => h.nomineeProfileId === p.id), `${p.slug}: hidden`);
      assert.deepStrictEqual(livePart.voteCounts, await getFanVoteCounts(db, { profileId: p.id }), `${p.slug}: vote counts`);

      // The frozen oracles (the reads before this branch), compared as JSON: what a cached read hands the page.
      const json = (v: unknown) => JSON.stringify(v);
      assert.equal(json(entity.gate), json(await oldGate(db, { slug: p.slug })), `${p.slug}: gate (oracle)`);
      assert.equal(json(entity.hosted), json(await oldHosted(db, { profileId: p.id })), `${p.slug}: hosted (oracle)`);
      const og = (await getSpeakerBoard(db, { slug: p.slug, limit: 3, signatures: L.boardSignatures })).og;
      assert.equal(json(og), json(await oldSpeakerPage(db, { page: "speaker", ids: { person: p.slug } })), `${p.slug}: og facts (oracle)`);
      // The speaker's parts under a `?v=speaker`, where their layout shows the section.
      assert.equal(json(sp.campaigns), json(p.xHandle && shown("topics") ? await oldCampaigns(db, { username: p.xHandle, voter: {} }) : []), `${p.slug}: campaigns (oracle)`);
      if (shown("community")) assert.equal(json(sp.topFans), json(await oldTopFans(db, { nomineeProfileId: p.id, limit: L.topFans })), `${p.slug}: top fans (oracle)`);
      if (shown("voices")) assert.equal(json(sp.voices), json(await oldVoices(db, { surface: "speaker", podcastId: null, nomineeProfileId: p.id, shown: L.voices, linkList: false })), `${p.slug}: voices (oracle)`);
      assert.equal(json(fan.episodes), json(await oldEpisodes(db, { profileId: p.id, limit: L.episodeShelf })), `${p.slug}: episode shelf (oracle)`);
      assert.equal(json(livePart.stats), json(await oldStats(db, { nomineeProfileId: p.id })), `${p.slug}: stats (oracle)`);
      assert.equal(json(livePart.voteCounts), json(await oldVoteCounts(db, { profileId: p.id })), `${p.slug}: vote counts (oracle)`);
      for (const limit of [3, L.board]) {
        const b = await getSpeakerBoard(db, { slug: p.slug, limit, signatures: L.boardSignatures });
        const board = toSpeakerBoard(b.list, { pledges: buildNominationPledgeTotals(money.pledges), boosts: buildNominationBoostTotals(money.boosts) }, b.profileId ?? "", limit, money.hidden.map((h) => h.podcastId));
        // The frozen oracle predates P5's status badge (`nominationBadge`, unit-tested on its own).
        const unbadged = { ...board, nominations: board.nominations.map(({ badge: _badge, ...n }) => n) };
        assert.equal(json(unbadged), json(await oldBoard(db, p.id, limit)), `${p.slug}: the board as the page renders it (oracle, ${limit})`);
      }

      nonEmpty += entity.hosted.length + sp.activity.rows.length + sp.campaigns.length + sp.topFans.fans.length + fan.podcasts.length + fan.speakers.length + fan.activity.rows.length + (og ? 1 : 0);
    }
    assert.ok(nonEmpty > 20, `compared real rows (${nonEmpty})`);

    // The viewer statement, for viewers who signed (by profile, by address alone) and nobody.
    const viewers = (await rows(db, sql`select distinct signer_id, email from nomination_signatures where signer_id is not null or email is not null order by 1, 2 limit 6`)).map((r) => ({ profileId: r.signer_id ?? null, email: r.email ?? null }));
    let starred = 0;
    let votedOn = 0;
    for (const viewer of [...viewers, { profileId: null, email: null }]) {
      for (const p of people) {
        const got = await getProfilePageViewer(db, { slug: p.slug, viewer });
        const voted = await listVotedPodcasts(db, { viewer, nomineeProfileId: p.id });
        assert.deepStrictEqual(got.voted.slice().sort(), voted.slice().sort(), `${p.slug}: voted`);
        const favorited = viewer.profileId ? await isSpeakerFavorite(db, { profileId: viewer.profileId, speakerProfileId: p.id }) : false;
        assert.equal(got.favorited, favorited, `${p.slug}: favorited`);
        assert.equal(got.favorited, viewer.profileId ? await oldFavorite(db, { profileId: viewer.profileId, speakerProfileId: p.id }) : false, `${p.slug}: favorited (oracle)`);
        assert.deepStrictEqual(got.voted.slice().sort(), (await oldVoted(db, { viewer, nomineeProfileId: p.id })).slice().sort(), `${p.slug}: voted (oracle)`);
        starred += Number(favorited);
        votedOn += voted.length;
      }
    }
    assert.ok(votedOn > 3, `compared voted shows (${votedOn})`);
    void starred;
    const missing = await getProfilePageEntity(db, { slug: "nobody-has-this-slug" });
    assert.deepStrictEqual(missing, { gate: null, hosted: [], nominated: false }, "a missing slug");
  });
}
