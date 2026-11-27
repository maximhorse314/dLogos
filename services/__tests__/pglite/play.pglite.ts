// A page's Spin scope and Swipe deck read in one statement (`services/spin/play.ts`) return what the
// reads before them returned (`_oracle/playScope.ts`, `_oracle/playSwipe.ts`, frozen 2026-10-21): every
// demo show and every nominated person, the site's deck, through both drivers (demo PGlite and the
// live client over the wire); by a slug lookup (`IdRef`) the same as by id; and the pool lookup as
// one statement the same as its four reads. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { podcasts, profiles } from "@/db/schema";
import { spinShows, spinSpeakers } from "@/lib/spin/data";
import { loadSpinScope, loadSwipeDeck, readPlay, readPoolLookup } from "@/services/spin";
import { loadSpinScope as oldSpinScope, readPoolLookup as oldPoolLookup } from "./_oracle/playScope";
import { loadSwipeDeck as oldSwipeDeck } from "./_oracle/playSwipe";
import { serveOverTcp } from "./_wire";

type Row = Record<string, string>;
let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let shows: Row[] = [];
let people: Row[] = [];

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  shows = ((await demo.execute(sql`select id, slug from podcasts where slug is not null order by 1`)) as unknown as { rows: Row[] }).rows;
  people = ((await demo.execute(sql`select distinct p.id, p.slug from nomination_signatures s join profiles p on p.id = s.nominee_profile_id where p.slug is not null order by 1`)) as unknown as { rows: Row[] }).rows;
  assert.ok(shows.length > 2 && people.length > 2, "the demo has shows and people to compare");
});

after(async () => {
  await (live as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  await stop();
});

/** Every `asOf` (the read's clock) left out: the rest must match byte for byte. */
const timeless = (value: unknown) => JSON.parse(JSON.stringify(value, (key, v) => (key === "asOf" ? undefined : v)));
const showRef = (slug: string) => sql`(select ${podcasts.id} from ${podcasts} where ${podcasts.slug} = ${slug})`;
const personRef = (slug: string) => sql`(select ${profiles.id} from ${profiles} where ${profiles.slug} = ${slug})`;

test("a show's and a person's Spin: as before, both drivers; by slug the same", async () => {
  let thin = 0;
  for (const db of [demo, live]) {
    for (const show of shows) {
      const before = timeless(await oldSpinScope(db, { podcastId: show.id }));
      assert.deepEqual(timeless(await loadSpinScope(db, { podcastId: show.id })), before, `show ${show.slug}`);
      assert.deepEqual(timeless((await readPlay(db, { podcastId: showRef(show.slug) }, { spin: true, swipe: false })).spin), before, `show ${show.slug} by slug`);
    }
    for (const person of people) {
      const before = timeless(await oldSpinScope(db, { profileId: person.id }));
      assert.deepEqual(timeless(await loadSpinScope(db, { profileId: person.id })), before, `person ${person.slug}`);
      assert.deepEqual(timeless((await readPlay(db, { profileId: personRef(person.slug) }, { spin: true, swipe: false })).spin), before, `person ${person.slug} by slug`);
    }
    assert.equal(await loadSpinScope(db, { podcastId: "00000000-0000-4000-8000-000000000000" }), null, "no show, no Spin");
  }
  for (const show of shows) if ((await oldSwipeDeck(demo, { podcastId: show.id })).rooms.some((r) => r.fill)) thin++;
  assert.ok(thin > 0, "a thin deck's top-up was compared");
});

test("Swipe decks (the site's, each show's, each person's): as before, both drivers; one statement with the Spin the same", async () => {
  for (const db of [demo, live]) {
    assert.deepEqual(timeless(await loadSwipeDeck(db, {})), timeless(await oldSwipeDeck(db, {})), "the site's deck");
    for (const show of shows) {
      const before = timeless(await oldSwipeDeck(db, { podcastId: show.id }));
      assert.deepEqual(timeless(await loadSwipeDeck(db, { podcastId: show.id })), before, `show ${show.slug}`);
      const both = await readPlay(db, { podcastId: showRef(show.slug) }, { spin: true, swipe: true, hidden: true });
      assert.deepEqual(timeless(both.swipe), before, `show ${show.slug}: the deck beside its Spin, by slug`);
      assert.deepEqual(timeless(both.spin), timeless(await oldSpinScope(db, { podcastId: show.id })), `show ${show.slug}: the Spin beside its deck`);
      assert.ok(Array.isArray(both.hidden), "the hidden pairs ride along on request");
    }
    for (const person of people) {
      assert.deepEqual(timeless(await loadSwipeDeck(db, { nomineeProfileId: person.id })), timeless(await oldSwipeDeck(db, { nomineeProfileId: person.id })), `person ${person.slug}`);
    }
    const [pair] = shows.flatMap((s) => people.map((p) => ({ podcastId: s.id, nomineeProfileId: p.id }))).slice(0, 1);
    assert.deepEqual(timeless(await loadSwipeDeck(db, pair)), timeless(await oldSwipeDeck(db, pair)), "a pair's deck");
  }
});

test("the pool lookup in one statement: the same sets and maps as its four reads", async () => {
  const pool = { speakers: spinSpeakers, shows: spinShows };
  const plain = (l: Awaited<ReturnType<typeof oldPoolLookup>>) => ({
    presentShowIds: Array.from(l.presentShowIds).sort(),
    showsByItunes: Array.from(l.showsByItunes.entries()).sort(([a], [b]) => a - b),
    presentSpeakerSlugs: Array.from(l.presentSpeakerSlugs).sort(),
    speakersByHandle: Array.from(l.speakersByHandle.entries()).sort(([a], [b]) => a.localeCompare(b)),
  });
  for (const db of [demo, live]) {
    const after = await readPoolLookup(db, pool);
    assert.deepEqual(plain(after), plain(await oldPoolLookup(db, pool)));
    const held = new Set(["00000000-0000-4000-8000-000000000001"]);
    assert.deepEqual(plain(await readPoolLookup(db, pool, held)), plain(await oldPoolLookup(db, pool, held)), "with the present shows in hand");
    for (const slug of Array.from(after.presentSpeakerSlugs)) assert.ok(after.profileIds.get(slug), `${slug}: its profile id`);
  }
});
