// The share-image resolver (`resolvePage`, `resolveFan`, `locate`) against real SQL (PGlite, demo
// fixtures): pages by slug only (never an id or a handle), their one deterministic address, a hidden
// or missing pair, an episode within its podcast, a fan by their profile slug. `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { appConfigs, nominationSignatures, urlAliases } from "@/db/schema";
import { locate, resolveFan, resolvePage } from "@/services/shareCards/resolve";
import { FIXTURES } from "@/mocks/demo/fixtures";
import * as oracle from "./_oracle/sharePage";
import * as ogOracle from "./_oracle/shareOgPages";
import { serveOverTcp } from "./_wire";

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://sb.test";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const profilesRows = FIXTURES.profiles as Row[];
const podcastRows = FIXTURES.podcasts as Row[];
const episodeRows = (FIXTURES as unknown as Record<string, Row[] | undefined>).episodes ?? [];

const sig = signatures.find((s) => profilesRows.some((p) => p.id === s.nominee_profile_id && p.slug))!;
const show = podcastRows.find((p) => p.id === sig.podcast_id)!;
const nominee = profilesRows.find((p) => p.id === sig.nominee_profile_id)!;

test("a nomination by slugs resolves to its canonical folder and one deterministic address", async () => {
  const db = await getDemoDb();
  const page = await resolvePage(db, { page: "nomination", ids: { podcast: String(show.slug).toUpperCase(), person: String(nominee.slug) } });
  assert.ok(page);
  assert.deepEqual(page.ref, { page: "nomination", ids: { podcast: String(show.slug), person: String(nominee.slug) } });
  assert.equal(page.podcast?.id, show.id);
  const where = locate(page, { ref: page.ref, image: "nomination.default" }, null);
  assert.equal(where!.path, `share/nomination/${String(show.slug)}/${String(nominee.slug)}/gd.jpg`);
});

test("ids and handles are not identities: a page named by them resolves to nothing", async () => {
  const db = await getDemoDb();
  assert.equal(await resolvePage(db, { page: "nomination", ids: { podcast: String(show.id), person: String(nominee.id) } }), null);
  if (nominee.x_handle) {
    assert.equal(await resolvePage(db, { page: "speaker", ids: { person: String(nominee.x_handle) } }), null);
  }
});

test("a show and a person that are not a pair, or do not exist, resolve to nothing", async () => {
  const db = await getDemoDb();
  const stranger = profilesRows.find((p) => p.slug && !signatures.some((s) => s.podcast_id === show.id && s.nominee_profile_id === p.id))!;
  assert.equal(await resolvePage(db, { page: "nomination", ids: { podcast: String(show.slug), person: String(stranger.slug) } }), null);
  assert.equal(await resolvePage(db, { page: "podcast", ids: { podcast: "no-such-show" } }), null);
  assert.equal(await resolvePage(db, { page: "episode", ids: { podcast: String(show.slug), episode: "no-such-episode" } }), null);
});

test("a podcast page resolves by slug", async () => {
  const page = await resolvePage(await getDemoDb(), { page: "podcast", ids: { podcast: String(show.slug) } });
  assert.equal(page?.podcast?.slug, show.slug);
});

test("an episode resolves by its podcast's slug and its own", async () => {
  const ep = episodeRows.find((e) => e.slug && podcastRows.some((p) => p.id === e.podcast_id && p.slug));
  if (!ep) return;
  const pod = podcastRows.find((p) => p.id === ep.podcast_id)!;
  const page = await resolvePage(await getDemoDb(), { page: "episode", ids: { podcast: String(pod.slug), episode: String(ep.slug) } });
  assert.deepEqual(page?.ref, { page: "episode", ids: { podcast: String(pod.slug), episode: String(ep.slug) } });
  const where = locate(page!, { ref: page!.ref, image: "episode.moment", param: "754" }, null);
  assert.equal(where!.path, `share/episode/${String(pod.slug)}/${String(ep.slug)}/em-754.jpg`);
});

test("a fan by their profile slug on a nomination they signed, and not otherwise", async (t) => {
  // The demo database has no pledge tables: the fan's money reads fail and are withheld by design (warned).
  t.mock.method(console, "warn", () => {});
  const db = await getDemoDb();
  const page = (await resolvePage(db, { page: "nomination", ids: { podcast: String(show.slug), person: String(nominee.slug) } }))!;
  const fanProfile = profilesRows.find((p) => p.slug && p.id !== nominee.id)!;
  // Make this signature the fan's own (the demo fixtures may carry no signer).
  await db.update(nominationSignatures).set({ signerId: String(fanProfile.id) }).where(eq(nominationSignatures.id, String(sig.id)));
  const fan = await resolveFan(db, page, String(fanProfile.slug));
  assert.ok(fan);
  assert.equal(fan.slug, String(fanProfile.slug));
  assert.equal(fan.email, String(sig.email).toLowerCase());
  assert.equal(await resolveFan(db, page, "no-such-fan"), null);
});

test("a nomination's page is one statement, the same page the old two-wave read built (frozen oracle)", async () => {
  const db = await getDemoDb();
  const pairs = Array.from(new Map(signatures.map((s) => [`${s.podcast_id}/${s.nominee_profile_id}`, s])).values()).slice(0, 40);
  const refsOf = () =>
    pairs.flatMap((s) => {
      const p = podcastRows.find((r) => r.id === s.podcast_id);
      const n = profilesRows.find((r) => r.id === s.nominee_profile_id);
      return p?.slug && n?.slug ? [{ page: "nomination" as const, ids: { podcast: ` ${String(p.slug).toUpperCase()}`, person: String(n.slug) } }] : [];
    });
  const compare = async () => {
    for (const ref of [...refsOf(), { page: "nomination" as const, ids: { podcast: String(show.slug), person: "no-such-person" } }]) {
      assert.deepEqual(await resolvePage(db, ref), await oracle.resolveNominationPage(db, ref), JSON.stringify(ref.ids));
    }
  };
  await compare();
  // An alias, a CTA config and a hidden page row, then the same again.
  const [{ id: aliasId }] = await db
    .insert(urlAliases)
    .values({ alias: "parity-alias", entityType: "nomination", podcastId: String(show.id), profileId: String(nominee.id), source: "admin" })
    .returning({ id: urlAliases.id });
  await db.insert(appConfigs).values({ key: "share_card_cta", value: JSON.stringify({ defaults: {}, templates: {} }) }).onConflictDoNothing();
  try {
    await compare();
    assert.equal((await resolvePage(db, { page: "nomination", ids: { podcast: String(show.slug), person: String(nominee.slug) } }))?.siteLabel?.includes("parity-alias"), true);
  } finally {
    await db.delete(urlAliases).where(eq(urlAliases.id, aliasId));
    await db.delete(appConfigs).where(eq(appConfigs.key, "share_card_cta"));
  }
});

test("an episode's and a poll's page are one statement each, the pages the old reads built, on both drivers (frozen oracle)", async () => {
  const db = await getDemoDb();
  const served = await serveOverTcp((db as unknown as { $client: PGlite }).$client);
  const live = connectLive(served.url);
  const rows = async (q: ReturnType<typeof sql>) => ((await db.execute(q)) as unknown as { rows: Record<string, string>[] }).rows;
  try {
    const eps = await rows(sql`select p.slug as podcast, e.slug as episode from episodes e join podcasts p on p.id = e.podcast_id where p.slug is not null order by 1, 2`);
    const polls = (await rows(sql`select slug from polls order by slug`)).map((r) => r.slug);
    assert.ok(eps.length > 0 && polls.length > 0, "the demo has episodes and polls");
    const episodeIds = [
      ...eps.map((r) => ({ podcast: ` ${r.podcast.toUpperCase()}`, episode: r.episode })),
      { podcast: eps[0].podcast, episode: "no-such-episode" },
      { podcast: "no-such-show", episode: eps[0].episode },
    ];
    // Every poll, drafts and archived ones included (not public: null on both sides).
    const pollSlugs = [...polls.map((s) => ` ${s.toUpperCase()}`), "no-such-poll"];
    const compare = async (label: string) => {
      for (const [driver, d] of [["pglite", db], ["wire", live]] as Array<[string, Db]>) {
        for (const ids of episodeIds) {
          assert.deepEqual(await resolvePage(d, { page: "episode", ids }), await ogOracle.resolveEpisodePage(d, ids), `${label} ${driver} episode ${JSON.stringify(ids)}`);
        }
        for (const poll of pollSlugs) {
          assert.deepEqual(await resolvePage(d, { page: "poll", ids: { poll } }), await ogOracle.resolvePollPage(d, poll), `${label} ${driver} poll ${poll}`);
        }
      }
    };
    await compare("no CTA config");
    // A configured CTA config, then one that is not JSON (both read as the config reader reads them).
    const configured = JSON.stringify({ defaults: { enabled: true, label: "Vote now" }, templates: { "nomination-milestone": { style: "gold" } } });
    for (const value of [configured, "not json"]) {
      await db.insert(appConfigs).values({ key: "share_card_cta", value }).onConflictDoUpdate({ target: appConfigs.key, set: { value } });
      await compare(value);
      const label = (await resolvePage(live, { page: "episode", ids: episodeIds[0] }))?.ctaConfig?.defaults.label;
      assert.equal(label, value === configured ? "Vote now" : undefined, "the CTA config rides in the statement (empty when it is not JSON)");
    }
    // One statement each (before: the episode three in a row, the poll two side by side).
    const statements = async (work: () => Promise<unknown>) => (await served.record(work)).statements.length;
    assert.equal(await statements(() => resolvePage(live, { page: "episode", ids: episodeIds[0] })), 1);
    assert.equal(await statements(() => resolvePage(live, { page: "poll", ids: { poll: polls[0] } })), 1);
  } finally {
    await db.delete(appConfigs).where(eq(appConfigs.key, "share_card_cta"));
    await (live as unknown as { $client: Pool }).$client.end();
    await served.close();
  }
});
