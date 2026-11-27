// The catalyst page's one-statement reads return the bytes the reads before them returned
// (`_oracle/catalystPage.ts`, frozen on 2026-10-21: four waves, eight statements per nomination):
// the head (`getCatalystPageHead`: person, lead, claimed, the og chain's facts), the "Also from" list
// (`listCatalystPageOthers`) and the share card's facts (`loadCatalystCard`), on every catalyst in the
// demo plus a seeded person with more nominations than the page shows, through demo mode's PGlite
// driver and through the live client (node-postgres over the wire, `_wire.ts`). `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { getCatalystPageHead, listCatalystPageOthers, loadCatalystCard } from "@/services/catalysts";
import { resolvePage } from "@/services/shareCards/resolve";
import type { CatalystNominationRef } from "@/lib/catalysts/paths";
import { loadCatalystCard as oldCard, loadCatalystPage as oldPage } from "./_oracle/catalystPage";
import { serveOverTcp } from "./_wire";
import { oneOffer } from "./_offerOracle";

type Row = Record<string, string>;

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
const NOW = () => new Date("2026-10-21T12:00:00Z");
/** Every identifier compared: each catalyst's handle and slug, the seeded one, and some that name nobody. */
const identifiers = new Set<string>(["nobodyhere", "nobody-here-123abc", "not a handle!", ""]);
/** Every nomination a `?nom=` can name: each catalyst row's pair, and one nobody has. */
const focuses: Array<CatalystNominationRef | null> = [null, { podcastSlug: "no-such-show", guestSlug: "no-such-guest" }];

const rowsOf = async (db: Db, q: ReturnType<typeof sql>) => ((await db.execute(q)) as unknown as { rows: Row[] }).rows;

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  await seedAMany(demo);
  for (const r of await rowsOf(demo, sql`select distinct p.x_handle, p.slug from nomination_catalysts c join profiles p on p.id = c.catalyst_profile_id`)) {
    if (r.x_handle) identifiers.add(r.x_handle.replace(/^@/, ""));
    if (r.slug) identifiers.add(r.slug);
  }
  for (const r of await rowsOf(demo, sql`select distinct pc.slug as podcast_slug, n.slug as guest_slug from nomination_catalysts c
      join podcasts pc on pc.id = c.podcast_id join profiles n on n.id = c.nominee_profile_id where n.slug is not null order by 1, 2`)) {
    focuses.push({ podcastSlug: r.podcast_slug, guestSlug: r.guest_slug });
  }
});

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

/**
 * One person (@manyask, slug `many-ask-c9p001`) on eight demo pairs, so the page's rule is compared on
 * every branch: champions, invites with and without a post (only on the invite link), a researched-only
 * row, more page rows than the page shows (six), two invites in the same millisecond, an undated row, a
 * rally code with votes through it (their own among them), a topic by a fan, and a peer added at the same
 * time on the same nomination (the card's "No." breaks the tie by id).
 */
async function seedAMany(db: Db) {
  // The voted pairs first (counts on real rows), then the busiest show with nominees nobody voted for yet.
  const pairs = await rowsOf(db, sql`(select s.podcast_id, s.nominee_profile_id, count(*) as votes from nomination_signatures s
      join profiles n on n.id = s.nominee_profile_id where n.slug is not null group by 1, 2)
    union all
    (select (select podcast_id from nomination_signatures group by 1 order by count(*) desc, 1 limit 1), n.id, 0 from profiles n
      where n.slug is not null and n.id not in (select nominee_profile_id from nomination_signatures) order by n.slug limit 8)
    order by votes desc, podcast_id, nominee_profile_id limit 8`);
  assert.equal(pairs.length, 8, "eight pairs");
  await db.execute(sql`insert into profiles (id, slug, x_handle, first_name, last_name, image_url, profile_type)
    values ('00000000-0000-4000-9c00-000000000001', 'many-ask-c9p001', '@manyask', 'Many', 'Ask', '/faces/demo/fan-1.jpg', 'reserved')`);
  const at = (n: number) => `2026-10-${String(10 + n).padStart(2, "0")} 09:00:00.25+00`;
  const values = [
    // pair, supported, invited, claimed, post, ref, created
    [0, true, at(1), at(2), true, "manyref1", at(1)],
    [1, true, null, null, false, null, at(2)],
    [2, false, "2026-10-14 08:00:00.123456+00", null, true, "manyref3", at(3)],
    [3, false, "2026-10-14 08:00:00.123999+00", null, true, null, at(4)],
    [4, false, at(5), null, false, "manyref5", at(5)],
    [5, false, null, null, true, null, at(6)],
    [6, true, at(7), null, true, null, null],
    [7, false, at(8), null, true, null, at(8)],
  ] as const;
  for (const [i, supported, invited, claimed, post, ref, created] of values) {
    const p = pairs[i];
    await db.execute(sql`insert into nomination_catalysts (podcast_id, nominee_profile_id, catalyst_profile_id, name, supported, invited_at, claimed_at,
        claim_source, ref_code, support_proof_url, support_quote, support_posted_at, created_at)
      values (${p.podcast_id}, ${p.nominee_profile_id}, '00000000-0000-4000-9c00-000000000001', 'Many Ask', ${supported}, ${invited}, ${claimed},
        ${claimed ? "x" : null}, ${ref}, ${post ? `https://x.com/manyask/status/${i}` : null}, ${post ? `Please book this one (${i})` : null},
        ${post ? "2026-09-01 10:00:00+00" : null}, ${created}::timestamptz)`);
  }
  // created_at has a default: make the undated row undated.
  await db.execute(sql`update nomination_catalysts set created_at = null where catalyst_profile_id = '00000000-0000-4000-9c00-000000000001' and podcast_id = ${pairs[6].podcast_id} and nominee_profile_id = ${pairs[6].nominee_profile_id}`);
  // A peer added at the same moment on pair 0 (ties by id), and one undated.
  await db.execute(sql`insert into nomination_catalysts (podcast_id, nominee_profile_id, name, supported, invited_at, created_at)
    values (${pairs[0].podcast_id}, ${pairs[0].nominee_profile_id}, 'Peer A', true, null, ${at(1)}),
           (${pairs[0].podcast_id}, ${pairs[0].nominee_profile_id}, 'Peer B', false, ${at(1)}, ${at(0)})`);
  await db.execute(sql`update nomination_signatures set referrer_code = 'manyref1'
    where id in (select id from nomination_signatures where podcast_id = ${pairs[0].podcast_id} and nominee_profile_id = ${pairs[0].nominee_profile_id} order by id limit 3)`);
  await db.execute(sql`insert into nomination_signatures (podcast_id, nominee_profile_id, signer_id, first_name, last_name, email, invite_code, referrer_code, is_public, created_at)
    values (${pairs[0].podcast_id}, ${pairs[0].nominee_profile_id}, '00000000-0000-4000-9c00-000000000001', 'Many', 'Ask', 'many@example.com', 'MANYOWN1', 'manyref1', true, '2026-10-20 10:00:00+00')`);
  await db.execute(sql`insert into topics (podcast_id, speaker_profile_id, source, title, type)
    values (${pairs[2].podcast_id}, ${pairs[2].nominee_profile_id}, 'user', 'A fan question for the many', 'question')`);
  identifiers.add("manyask");
  identifiers.add("many-ask-c9p001");
}

const drivers = () => [
  ["pglite", demo],
  ["wire", live],
] as const;

const seen: string[] = [];
function same(label: string, actual: unknown, expected: unknown) {
  const bytes = JSON.stringify(expected);
  assert.equal(JSON.stringify(actual), bytes, label);
  seen.push(bytes);
}

test("the head and the list: the old page's person, lead, claimed and other nominations, and the og chain's page, for every identifier, link and nomination", async () => {
  let pages = 0;
  for (const [driver, db] of drivers()) {
    for (const identifier of Array.from(identifiers)) {
      for (const invite of [false, true]) {
        for (const focus of focuses) {
          const label = `${driver} /c/${identifier}${invite ? "?claim" : ""}${focus ? ` nom=${focus.podcastSlug}/${focus.guestSlug}` : ""}`;
          const [old, head, others] = await Promise.all([
            oldPage(db, identifier, { invite, focus, now: NOW }),
            getCatalystPageHead(db, identifier, { invite, focus, now: NOW }),
            listCatalystPageOthers(db, identifier, { invite, focus }),
          ]);
          if (!old) {
            assert.equal(head, null, `${label}: no page`);
            same(`${label}: no others`, others, []);
            continue;
          }
          pages += 1;
          assert.ok(head, `${label}: a page`);
          same(`${label}: person`, head.person, old.person);
          same(`${label}: lead`, head.lead, old.nominations[0]);
          same(`${label}: claimed`, head.claimed, old.claimed);
          same(`${label}: others count`, head.others, old.nominations.length - 1);
          same(
            `${label}: others`,
            others,
            old.nominations.slice(1).map((n) => ({ catalystId: n.catalystId, podcast: n.podcast, nominee: n.nominee, nominationPath: n.nominationPath, voteCount: n.voteCount })),
          );
          const lead = old.nominations[0];
          const ogPage = await resolvePage(db, { page: "nomination", ids: { podcast: lead.podcast.slug!, person: lead.nominee.slug! } });
          same(`${label}: og page`, head.og, ogPage);
          // The lead's pledge offer rides in the head: the one-pair reads' answer.
          same(`${label}: vote offer`, head.voteOffer, await oneOffer(db, { podcastSlug: lead.podcast.slug!, nomineeSlug: lead.nominee.slug! }));
        }
      }
    }
  }
  assert.ok(pages >= 20, `pages compared: ${pages}`);
  // Every branch of the rule was on a compared page.
  for (const needle of ["\"catalystNumber\":2", "\"votesSinceAsked\":null", "\"broughtCount\":3", "\"fanTopicCount\":1", "\"claimSource\":\"x\"", "\"claimedAt\":\"2026", "\"recentVoters\":[{", "Please book this one (2)"]) {
    assert.ok(seen.some((json) => json.includes(needle)), `no comparison carried ${needle}`);
  }
  assert.ok(seen.some((json) => json === "5"), "a page with five others (more rows than the page shows)");
  assert.ok(seen.some((json) => json === "true"), "a claimed page");
});

test("the share card's facts: the old card for every catalyst row, and null where the old was", async () => {
  const cards = await rowsOf(demo, sql`select pc.slug as podcast_slug, n.slug as guest_slug, p.slug as catalyst_slug
    from nomination_catalysts c join podcasts pc on pc.id = c.podcast_id join profiles n on n.id = c.nominee_profile_id
    join profiles p on p.id = c.catalyst_profile_id where n.slug is not null and p.slug is not null order by 1, 2, 3`);
  assert.ok(cards.length >= 10, "catalyst rows to compare");
  const refs = [
    ...cards.map((c) => ({ podcastSlug: c.podcast_slug, guestSlug: c.guest_slug, catalystSlug: c.catalyst_slug })),
    { podcastSlug: cards[0].podcast_slug, guestSlug: cards[0].guest_slug, catalystSlug: "nobody-here-123abc" },
    { podcastSlug: "no-such-show", guestSlug: cards[0].guest_slug, catalystSlug: cards[0].catalyst_slug },
  ];
  let found = 0;
  for (const [driver, db] of drivers()) {
    for (const ref of refs) {
      const [old, card] = await Promise.all([oldCard(db, ref, { now: NOW }), loadCatalystCard(db, ref, { now: NOW })]);
      if (old) found += 1;
      same(`${driver} card ${ref.podcastSlug}/${ref.guestSlug}/${ref.catalystSlug}`, card, old);
    }
  }
  assert.ok(found >= 10, `cards compared: ${found}`);
});
