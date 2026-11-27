// `services/spin`'s reads and its stored pool against real SQL (PGlite, demo fixtures).
// `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { appendSpinPool, loadPoolForDatabase, loadSpinScope, loadSwipeDeck, readPoolLookup, readSpinPool } from "@/services/spin";
import type { SpinCard, SpinShow, SpinSpeaker } from "@/lib/spin/types";
import { FIXTURES } from "@/mocks/demo/fixtures";
import { IDS } from "@/mocks/demo/fixtures/ids";

type Row = Record<string, unknown>;
const podcasts = FIXTURES.podcasts as Row[];
const profiles = FIXTURES.profiles as Row[];
const signatures = FIXTURES.nomination_signatures as Row[];
const hidden = new Set(
  (FIXTURES.podcast_nomination_metadata as Row[])
    .filter((m) => (m.page_config as { hidden?: unknown } | null)?.hidden === true)
    .map((m) => `${m.podcast_id}:${m.nominee_profile_id}`),
);

const speaker = (key: string): SpinSpeaker => ({ key, name: key, tagline: "", imageUrl: "https://x/y.jpg", dlogosSlug: null, xHandle: null, lanes: [], categories: [] });
const card = (speakerKey: string, showKey = "jre"): SpinCard => ({ speakerKey, showKey, verdict: "jackpot", headline: "", line: "why", sources: [], existing: null });

test("the stored pool: empty until a batch lands; concurrent batches merge, a pairing never twice", async () => {
  const db = await getDemoDb();
  const before = await readSpinPool(db);
  await Promise.all([
    appendSpinPool(db, { speakers: [speaker("a")], cards: [card("a")] }),
    appendSpinPool(db, { speakers: [speaker("b")], cards: [card("b")] }),
    appendSpinPool(db, { speakers: [speaker("a")], cards: [card("a")] }),
  ]);
  const after = await readSpinPool(db);
  const added = after.cards.length - before.cards.length;
  assert.equal(added, 2, "a and b once each");
  assert.ok(after.speakers.some((s) => s.key === "a") && after.speakers.some((s) => s.key === "b"));
  assert.ok(after.updatedAt);
});

test("the pool for this database: the shows and people it holds, re-pointed by Apple id and X handle", async () => {
  const db = await getDemoDb();
  const jre = podcasts.find((p) => p.id === IDS.podcastJre)!;
  const carmack = profiles.find((p) => p.id === IDS.profCarmack)!;
  const pool = {
    shows: [{ key: "jre", name: "JRE", host: "", imageUrl: "", dlogosId: IDS.podcastJre, dlogosSlug: String(jre.slug), lanes: [], categories: [] } as SpinShow],
    speakers: [{ ...speaker("carmack"), xHandle: String(carmack.x_handle).replace(/^@/, "") }],
    cards: [card("carmack")],
  };
  const lookup = await readPoolLookup(db, pool);
  assert.ok(lookup.presentShowIds.has(IDS.podcastJre));
  assert.equal(lookup.speakersByHandle.get(String(carmack.x_handle))?.slug, carmack.slug);
  const here = await loadPoolForDatabase(db, pool);
  assert.equal(here.testPool, false, "every pinned show is here: the pool as built");
});

test("a show's Spin holds the show and lands on its real, visible nominations", async () => {
  const db = await getDemoDb();
  const scope = await loadSpinScope(db, { podcastId: IDS.podcastJre });
  assert.ok(scope);
  assert.equal(scope!.lock, "show");
  const jre = podcasts.find((p) => p.id === IDS.podcastJre)!;
  assert.equal(scope!.shows[0].dlogosSlug, jre.slug);
  const real = scope!.cards.filter((c) => c.existing);
  const nominees = new Set(signatures.filter((s) => s.podcast_id === IDS.podcastJre && !hidden.has(`${s.podcast_id}:${s.nominee_profile_id}`)).map((s) => String(s.nominee_profile_id)));
  assert.ok(real.length > 0 && real.length <= nominees.size);
  assert.equal(await loadSpinScope(db, { podcastId: "00000000-0000-4000-8000-00000000dead" }), null);
});

test("a person's Spin holds the person", async () => {
  const scope = await loadSpinScope(await getDemoDb(), { profileId: IDS.profCarmack });
  assert.ok(scope);
  assert.equal(scope!.lock, "speaker");
  assert.equal(scope!.speakers[0].dlogosSlug, profiles.find((p) => p.id === IDS.profCarmack)!.slug);
});

test("the Swipe deck: the site's nominations as rooms, keyed by both slugs, with their ids", async () => {
  const db = await getDemoDb();
  const deck = await loadSwipeDeck(db, {});
  assert.ok(deck.rooms.length > 0);
  assert.ok(deck.rooms.every((r) => r.podcastSlug && r.nomineeSlug && r.nomineeProfileId));
  assert.equal(new Set(deck.rooms.map((r) => r.id)).size, deck.rooms.length);
  const show = await loadSwipeDeck(db, { podcastId: IDS.podcastJre });
  assert.ok(show.rooms.every((r) => r.podcastId === IDS.podcastJre));
});
