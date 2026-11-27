// The podcast page's entity statement (the gate and the og chain's page facts in one,
// `getPodcastPageEntity`) and the one-statement gate and og facts return what the reads before them
// returned (`_oracle/podcastGate.ts`, frozen 2026-10-21): every demo show, a show with share overrides
// and the site-wide CTA config set, an unknown slug, through both drivers (demo PGlite and the live
// client over the wire). `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { getPodcastGate, getPodcastPageEntity } from "@/services/podcasts";
import { resolvePage } from "@/services/shareCards/resolve";
import { SHARE_CARD_CTA_KEY } from "@/services/appConfig/shareCardCta";
import { getPodcastGate as oldGate, resolvePodcastPage as oldPodcastPage } from "./_oracle/podcastGate";
import { serveOverTcp } from "./_wire";

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let slugs: string[] = [];

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  slugs = ((await demo.execute(sql`select slug from podcasts where slug is not null order by slug`)) as unknown as { rows: { slug: string }[] }).rows.map((r) => r.slug);
  assert.ok(slugs.length > 3, "the demo has shows");
  // A show with share overrides (one the schema refuses on another), and the CTA config set.
  await demo.execute(sql`update podcasts set page_config = coalesce(page_config, '{}'::jsonb) || '{"share_overrides": {"seoDefaultVariant": "pd"}}'::jsonb where slug = ${slugs[0]}`);
  await demo.execute(sql`update podcasts set page_config = coalesce(page_config, '{}'::jsonb) || '{"share_overrides": {"seoDefaultVariant": 42}}'::jsonb where slug = ${slugs[1]}`);
  await demo.execute(sql`insert into app_configs (key, value) values (${SHARE_CARD_CTA_KEY}, '{"templates": {}}'::jsonb) on conflict (key) do nothing`);
});

after(async () => {
  await (live as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  await stop();
});

test("the gate and the og page facts: one statement, as before, every show and an unknown slug, both drivers", async () => {
  let hosted = 0;
  for (const db of [demo, live]) {
    for (const slug of [...slugs, "no-such-show-000"]) {
      const gate = await oldGate(db, { slug });
      const page = await oldPodcastPage(db, slug);
      hosted += gate?.hosts.length ? 1 : 0;
      assert.deepEqual(await getPodcastGate(db, { slug }), gate, `${slug} gate`);
      assert.deepEqual(await resolvePage(db, { page: "podcast", ids: { podcast: slug } }), page, `${slug} og facts`);
      const entity = await getPodcastPageEntity(db, { slug });
      assert.equal(JSON.stringify(entity), JSON.stringify({ gate, ogPage: page }), `${slug} entity`);
    }
  }
  assert.ok(hosted > 0, "a show with hosts was compared");
});
