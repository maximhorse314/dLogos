// The viewer bundle (`getNominationViewer`, ONE statement) returns the bytes the viewer reads before it
// returned (`_oracle/viewerBase.ts`, frozen on 2026-10-20: the viewer row bundle, the boost cents, the
// star): every demo pair, each of its signers (by profile, by address, both), strangers, a missing
// name, invite codes with referrals, boosts on and off, a star; through demo mode's PGlite driver and
// the live client (node-postgres over the wire, `_wire.ts`). `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { getNominationPageCore, getNominationViewer } from "@/services/nominations";
import { SECTION_VISIBILITY_DEFAULTS } from "@/lib/nomination/sections";
import { getNominationPageViewer as oldViewer, oldViewerBoostCents, oldViewerFavorite } from "./_oracle/viewerBase";
import { serveOverTcp } from "./_wire";

type Pair = { podcastId: string; nomineeProfileId: string; podcastSlug: string; nomineeSlug: string };
type Viewer = { profileId: string | null; email: string | null };

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let pairs: Pair[] = [];
let stranger: Viewer;

const rows = async <T,>(db: Db, q: ReturnType<typeof sql>) => ((await db.execute(q)) as unknown as { rows: T[] }).rows;

before(async () => {
  demo = await getDemoDb();
  pairs = (
    await rows<Record<string, string>>(
      demo,
      sql`select distinct s.podcast_id, s.nominee_profile_id, p.slug as podcast_slug, n.slug as nominee_slug
      from nomination_signatures s join podcasts p on p.id = s.podcast_id join profiles n on n.id = s.nominee_profile_id
      where n.slug is not null order by 1, 2`,
    )
  ).map((r) => ({ podcastId: r.podcast_id, nomineeProfileId: r.nominee_profile_id, podcastSlug: r.podcast_slug, nomineeSlug: r.nominee_slug }));
  assert.ok(pairs.length > 5, "the demo has pairs to compare");
  await seedWhatTheDemoLacks(demo);
  // A profile that signed nothing, under an address no signature carries.
  const [s] = await rows<{ id: string }>(demo, sql`select id from profiles p where not exists (select 1 from nomination_signatures s where s.signer_id = p.id) order by id limit 1`);
  stranger = { profileId: s.id, email: "nobody@example.com" };
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
});

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

/**
 * What the demo has none of: invite codes, some referred by other signatures, a signer whose profile lacks
 * a name, paid boosts by signers, stars, a show with boosting off, a signature under an upper-case
 * address (the stats read matches the exact address).
 */
async function seedWhatTheDemoLacks(db: Db) {
  const run = (q: ReturnType<typeof sql>) => db.execute(q);
  // Every other signature carries an invite code (the stats read only for one).
  await run(sql`update nomination_signatures set invite_code = upper(substr(md5(id::text), 1, 8)) where invite_code is null and (hashtext(id::text) % 2) = 0`);
  await run(sql`update nomination_signatures s set referrer_code = r.invite_code
    from (select invite_code, row_number() over (order by created_at) n from nomination_signatures where signer_id is not null and invite_code is not null) r
    where r.n <= 3 and s.signer_id is null and s.id in (select id from nomination_signatures where signer_id is null order by created_at limit 6)`);
  await run(sql`update profiles set first_name = null where id in (select signer_id from nomination_signatures where signer_id is not null order by created_at limit 2)`);
  await run(sql`update profiles set last_name = null where id in (select signer_id from nomination_signatures where signer_id is not null order by created_at desc limit 1)`);
  await run(sql`insert into nomination_boosts (podcast_id, nominee_profile_id, profile_id, amount_cents, status)
    select podcast_id, nominee_profile_id, signer_id, 300 + (row_number() over ())::int, case when row_number() over () % 4 = 0 then 'pending' else 'paid' end
    from nomination_signatures where signer_id is not null limit 12`);
  await run(sql`insert into nomination_favorites (profile_id, podcast_id, nominee_profile_id)
    select distinct signer_id, podcast_id, nominee_profile_id from nomination_signatures where signer_id is not null limit 8 on conflict do nothing`);
  await run(sql`update podcasts set page_config = coalesce(page_config, '{}'::jsonb) || '{"boost_enabled": false}'::jsonb
    where id = (select podcast_id from nomination_boosts order by podcast_id limit 1)`);
  await run(sql`update nomination_signatures set email = upper(email) where id = (select id from nomination_signatures where signer_id is not null order by created_at desc limit 1)`);
}

const drivers = () => [
  ["pglite", demo],
  ["wire", live],
] as const;

const seen: string[] = [];

/** The same bytes, or the first difference. */
function same(label: string, actual: unknown, expected: unknown) {
  const bytes = JSON.stringify(expected);
  assert.equal(JSON.stringify(actual), bytes, label);
  seen.push(bytes);
}

/** Who looks at a pair: each signer by profile and address, by address alone (any case), by profile alone, a stranger. */
async function viewersOf(db: Db, p: Pair): Promise<Viewer[]> {
  const signers = await rows<{ signer_id: string | null; email: string }>(
    db,
    sql`select signer_id, email from nomination_signatures where podcast_id = ${p.podcastId} and nominee_profile_id = ${p.nomineeProfileId} order by created_at`,
  );
  const out: Viewer[] = [stranger, { profileId: stranger.profileId, email: null }];
  for (const s of signers) {
    if (s.signer_id) {
      const [profile] = await rows<{ email: string | null }>(db, sql`select email from profiles where id = ${s.signer_id}`);
      out.push({ profileId: s.signer_id, email: profile?.email ?? s.email }, { profileId: s.signer_id, email: s.email });
    }
    out.push({ profileId: null, email: s.email.toUpperCase() }, { profileId: null, email: s.email });
  }
  return out;
}

test("viewer: one statement, the old viewer rows, boost cents and star for every pair and viewer", async () => {
  let compared = 0;
  for (const [driver, db] of drivers()) {
    for (const p of pairs) {
      for (const v of await viewersOf(db, p)) {
        const label = `${driver} ${p.podcastSlug}/${p.nomineeSlug} ${JSON.stringify(v)}`;
        // By the route's slugs (the page's first wave): the statement resolves the pair and the boost switch.
        const next = await getNominationViewer(db, { pair: { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug }, ...v });
        const old = await oldViewer(db, { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, ...v });
        assert.ok(next && old, label);
        const { boost_cents, favorited, ...rest } = next;
        same(label, rest, old);
        if (v.profileId) {
          assert.equal(boost_cents, await oldViewerBoostCents(db, { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug, profileId: v.profileId }), `${label} boost`);
          assert.equal(favorited, await oldViewerFavorite(db, { profileId: v.profileId, podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId }), `${label} star`);
          if (boost_cents > 0) seen.push("boost>0");
          if (favorited) seen.push("starred");
        }
        compared++;
      }
    }
  }
  assert.ok(compared > 50, `compared ${compared}`);
  for (const needle of [/"signer_stats":\{/, /"share_views":[1-9]/, /"signatures_since_you":[1-9]/, /"signer_stats":null/, /"signature":null/, /"profile":null/, /boost>0/, /starred/]) {
    assert.ok(seen.some((s) => needle.test(s)), `no comparison carried ${needle}`);
  }
});

test("viewer: null with no identity; ONE statement (one round trip) on the wire", async () => {
  const p = pairs[0];
  assert.equal(await getNominationViewer(live, { pair: { podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId }, profileId: null, email: null }), null);
  const pool = (live as unknown as { $client: Pool }).$client;
  const query = pool.query.bind(pool);
  let statements = 0;
  pool.query = ((...args: Parameters<Pool["query"]>) => {
    statements++;
    return query(...args);
  }) as Pool["query"];
  try {
    const [signer] = await rows<{ signer_id: string; email: string }>(
      demo,
      sql`select signer_id, email from nomination_signatures where podcast_id = ${p.podcastId} and nominee_profile_id = ${p.nomineeProfileId} and signer_id is not null limit 1`,
    );
    const viewer = signer ? { profileId: signer.signer_id, email: signer.email } : stranger;
    await getNominationViewer(live, { pair: { podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug }, ...viewer });
  } finally {
    pool.query = query;
  }
  assert.equal(statements, 1);
});
