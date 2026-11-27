// The blog post page's reads return the bytes the reads before them returned (`_oracle/blog.ts`, frozen on
// 2026-10-21): the gate (now one statement, its tags a JSON column) and the related posts (one statement, by id
// or by the page's slug), plus the agent's reads that share the gate's row reader, over every demo post and a
// draft, an archived post, a post without a category and one without tags; through demo mode's PGlite driver
// and through the live client (node-postgres over the wire, `_wire.ts`). `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { getBlogPostGate, getPostById, listPostsForAgent, listRelatedPosts, listRelatedPostsBySlug } from "@/services/blog";
import { getBlogPostGate as oldGate, getPostById as oldById, listPostsForAgent as oldAgentList, listRelatedPosts as oldRelated } from "./_oracle/blog";
import { serveOverTcp } from "./_wire";

type Post = { id: string; slug: string; category_id: string | null; status: string };

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let posts: Post[] = [];

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  // Shapes the three demo posts lack: a draft, an archived post, a post without a category, one without tags,
  // and two posts published at the same moment (the tie order).
  const run = (q: ReturnType<typeof sql>) => demo.execute(q);
  await run(sql`insert into blog_posts (id, slug, title, description, content_html, category_id, status, author_name, published_at, created_at, updated_at) values
    ('00000000-0000-4000-8000-0000000b2001', 'a-draft', 'A draft', null, '<p>Draft</p>', (select id from blog_categories order by sort_order limit 1), 'draft', null, null, '2026-08-02 10:00:00.123+00', '2026-08-02 10:00:00.123+00'),
    ('00000000-0000-4000-8000-0000000b2002', 'an-archived-post', 'Archived', 'Old', '<p>Old</p>', null, 'archived', 'Ed', '2026-05-01 10:00:00+00', '2026-05-01 10:00:00+00', '2026-05-01 10:00:00+00'),
    ('00000000-0000-4000-8000-0000000b2003', 'no-category', 'No category', 'None', '<p>Plain</p>', null, 'published', 'Ed', '2026-08-01 10:00:00+00', '2026-08-01 10:00:00+00', '2026-08-01 10:00:00+00'),
    ('00000000-0000-4000-8000-0000000b2004', 'same-moment', 'Same moment', 'Tie', '<p>Tie</p>', (select id from blog_categories order by sort_order limit 1), 'published', null, '2026-08-01 10:00:00+00', '2026-08-01 10:00:00+00', '2026-08-01 10:00:00+00')`);
  await run(sql`insert into blog_post_tags (post_id, tag_id) select '00000000-0000-4000-8000-0000000b2004', id from blog_tags`);
  await run(sql`insert into blog_post_tags (post_id, tag_id) select '00000000-0000-4000-8000-0000000b2001', id from blog_tags where slug = 'podcasts'`);
  const { rows } = (await demo.execute(sql`select id, slug, category_id, status from blog_posts order by slug`)) as unknown as { rows: Post[] };
  posts = rows;
  assert.ok(posts.length >= 7, "the demo posts and the added shapes");
});

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

const drivers = (): Array<[string, Db]> => [
  ["pglite", demo],
  ["wire", live],
];

test("the gate: one statement, the old post with its category and tags, for every slug and a missing one", async () => {
  for (const [driver, db] of drivers()) {
    for (const slug of [...posts.map((p) => p.slug), "no-such-post"]) {
      assert.deepEqual(await getBlogPostGate(db, slug), await oldGate(demo, slug), `${driver}: ${slug}`);
    }
  }
});

test("the agent's reads that share the gate's row reader: by id, and every page of the list", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of posts) assert.deepEqual(await getPostById(db, p.id), await oldById(demo, p.id), `${driver}: ${p.slug}`);
    for (const status of ["all", "draft", "published", "archived"] as const) {
      for (const sort of ["newest", "oldest"] as const) {
        for (const page of [1, 2, 3]) {
          const q = { status, sort, page, per_page: 3 };
          assert.deepEqual(await listPostsForAgent(db, q), await oldAgentList(demo, q), `${driver}: ${JSON.stringify(q)}`);
        }
      }
    }
  }
});

test("related: one statement, the old list by id and by the page's slug, for every post and limit", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of posts) {
      for (const limit of [1, 2, 3, 10]) {
        const expected = await oldRelated(demo, { postId: p.id, categoryId: p.category_id, limit });
        assert.deepEqual(await listRelatedPosts(db, { postId: p.id, categoryId: p.category_id, limit }), expected, `${driver}: by id ${p.slug} ${limit}`);
        // The page's read: the gate's post (published or a draft) found inside the statement; nothing for any other.
        const bySlug = await listRelatedPostsBySlug(db, { slug: p.slug, limit });
        assert.deepEqual(bySlug, p.status === "archived" ? [] : expected, `${driver}: by slug ${p.slug} ${limit}`);
      }
    }
    assert.deepEqual(await listRelatedPostsBySlug(db, { slug: "no-such-post", limit: 3 }), [], `${driver}: an unknown slug`);
  }
});
