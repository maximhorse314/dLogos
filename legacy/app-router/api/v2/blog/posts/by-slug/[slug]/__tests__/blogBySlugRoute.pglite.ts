// The by-slug route's contract on PGlite (demo fixtures): the Drizzle path, `getBlogPostGate`.
// The route's HTTP-only cases (a failed read, other methods) are its jest test. `npm run test:pglite`.
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { createMocks } from "node-mocks-http";
import { getDemoDb } from "@/db/demo";
import { blogPosts } from "@/db/schema";
import { getDemoStore } from "@/mocks/demo/store";
import { getSeededDemoClient } from "@/mocks/demo/appClient";
import handler from "@/app/api/v2/blog/posts/by-slug/[slug]/handler";
import { asContract, NOT_FOUND, OTHER_SLUG, PUBLISHED_SLUG, publishedReply, SIGNED_IN } from "@/__tests__/helpers/blogPostBySlug";

const saved = process.env.DEMO_MODE;
process.env.DEMO_MODE = "1";
after(() => {
  if (saved === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = saved;
});

let ip = 0;
async function get(slug: string, headers: Record<string, string> = {}) {
  const { req, res } = createMocks({ method: "GET", url: `/api/v2/blog/posts/by-slug/${slug}`, query: { slug }, headers: { "x-forwarded-for": `10.31.0.${++ip}`, ...headers } });
  await handler(req as never, res as never);
  return { status: res._getStatusCode(), body: asContract(res._getJSONData()) };
}

/** Both backends, so the test reads the same rows whichever one the route queries. */
async function setStatus(slug: string, status: string) {
  await (await getDemoDb()).update(blogPosts).set({ status }).where(eq(blogPosts.slug, slug));
  getDemoStore().table("blog_posts").find((p) => p.slug === slug)!.status = status;
}

beforeEach(async () => {
  getSeededDemoClient();
  getDemoStore().reset();
  await setStatus(OTHER_SLUG, "published");
});

test("a published post with its category and tags, to anyone", async () => {
  const expected = { status: 200, body: asContract(publishedReply(PUBLISHED_SLUG)) };
  assert.deepEqual(await get(PUBLISHED_SLUG), expected);
  assert.deepEqual(await get(PUBLISHED_SLUG, SIGNED_IN), expected);
});

test("a draft is hidden from everyone, signed in or not", async () => {
  await setStatus(OTHER_SLUG, "draft");
  assert.deepEqual(await get(OTHER_SLUG), { status: 404, body: NOT_FOUND });
  assert.deepEqual(await get(OTHER_SLUG, SIGNED_IN), { status: 404, body: NOT_FOUND });
});

test("an archived post is hidden", async () => {
  await setStatus(OTHER_SLUG, "archived");
  assert.deepEqual(await get(OTHER_SLUG), { status: 404, body: NOT_FOUND });
});

test("an unknown slug is 404", async () => {
  assert.deepEqual(await get("no-such-post"), { status: 404, body: NOT_FOUND });
});
