// The blog's reads and the blog agent's reads and writes against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { blogCategories, blogPosts, blogPostTags, blogTags } from "@/db/schema";
import { createPost, deletePost, getBlogPostGate, getPostById, listBlogPosts, listPostsForAgent, listRelatedPosts, listSitemapPosts, updatePost } from "@/services/blog";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const posts = FIXTURES.blog_posts as Row[];
const categories = FIXTURES.blog_categories as Row[];
const tags = FIXTURES.blog_tags as Row[];
const postTags = FIXTURES.blog_post_tags as Row[];
const published = posts.filter((p) => p.status === "published");
const newest = [...published].sort((a, b) => Date.parse(String(b.published_at)) - Date.parse(String(a.published_at)));

test("the rows the reads join are loaded", async () => {
  const db = await getDemoDb();
  assert.equal((await db.select({ id: blogPosts.id }).from(blogPosts)).length, posts.length, "posts");
  assert.equal((await db.select({ id: blogCategories.id }).from(blogCategories)).length, categories.length, "categories");
  assert.equal((await db.select({ id: blogTags.id }).from(blogTags)).length, tags.length, "tags");
  assert.equal((await db.select({ id: blogPostTags.postId }).from(blogPostTags)).length, postTags.length, "post tags");
  assert.ok(published.length >= 2);
});

test("the gate: a post with its category and tags; a draft previews; an archived or unknown slug is none", async () => {
  const db = await getDemoDb();
  const first = posts[0];
  const post = (await getBlogPostGate(db, String(first.slug)))!;
  assert.equal(post.id, first.id);
  assert.equal(post.category?.id, first.category_id);
  assert.deepEqual(
    new Set(post.tags!.map((t) => t.id)),
    new Set(postTags.filter((pt) => pt.post_id === first.id).map((pt) => pt.tag_id)),
  );
  assert.equal((await getBlogPostGate(db, "no-such-post")), null);
  await db.update(blogPosts).set({ status: "draft" }).where(eq(blogPosts.id, String(first.id)));
  assert.equal((await getBlogPostGate(db, String(first.slug)))?.status, "draft");
  await db.update(blogPosts).set({ status: "archived" }).where(eq(blogPosts.id, String(first.id)));
  assert.equal((await getBlogPostGate(db, String(first.slug))), null);
  await db.update(blogPosts).set({ status: "published" }).where(eq(blogPosts.id, String(first.id)));
});

test("related: the same category first, then the newest others, never the post itself", async () => {
  const db = await getDemoDb();
  const post = newest[0];
  const result = await listRelatedPosts(db, { postId: String(post.id), categoryId: String(post.category_id), limit: 3 });
  const rows = result;
  assert.ok(rows.every((r) => r.id !== post.id));
  assert.equal(rows.length, Math.min(3, published.length - 1));
  const sameCategory = published.filter((p) => p.category_id === post.category_id && p.id !== post.id).length;
  assert.ok(rows.slice(0, sameCategory).every((r) => r.category?.id === post.category_id));
});

test("the index: newest first, counted before paging, filtered by category and tag; unknown slugs ignored", async () => {
  const db = await getDemoDb();
  const all = (await listBlogPosts(db, { categorySlug: null, tagSlug: null, page: 1 }));
  assert.equal(all.totalCount, published.length);
  assert.deepEqual(all.posts.map((p) => p.id), newest.slice(0, 7).map((p) => p.id));
  assert.equal(all.categories.length, categories.length);
  const cat = categories[0];
  const byCategory = (await listBlogPosts(db, { categorySlug: String(cat.slug), tagSlug: null, page: 1 }));
  assert.equal(byCategory.totalCount, published.filter((p) => p.category_id === cat.id).length);
  const tag = tags.find((t) => postTags.some((pt) => pt.tag_id === t.id))!;
  const byTag = (await listBlogPosts(db, { categorySlug: null, tagSlug: String(tag.slug), page: 1 }));
  assert.equal(byTag.totalCount, postTags.filter((pt) => pt.tag_id === tag.id && published.some((p) => p.id === pt.post_id)).length);
  const unknown = (await listBlogPosts(db, { categorySlug: "nope", tagSlug: "nope", page: 1 }));
  assert.equal(unknown.totalCount, published.length);
  const page2 = (await listBlogPosts(db, { categorySlug: null, tagSlug: null, page: 2 }));
  assert.equal(page2.posts.length, Math.max(0, published.length - 7));
});

const AGENT_POST = { title: "What is <em>audience-driven</em> podcasting?", content_html: "<p>Fans pick the guests.</p>", status: "draft" as const, created_by: "agent" as const };

test("the agent creates a draft with a clean unique slug and its tags; the same title gets -2", async () => {
  const db = await getDemoDb();
  const tagId = String(tags[0].id);
  const post = await createPost(db, { ...AGENT_POST, tag_ids: [tagId] });
  assert.equal(post.slug, "what-is-audience-driven-podcasting");
  assert.equal(post.status, "draft");
  assert.equal(post.published_at, null);
  assert.deepEqual(post.tags?.map((t) => t.id), [tagId]);
  assert.equal((await createPost(db, AGENT_POST)).slug, "what-is-audience-driven-podcasting-2");
  await assert.rejects(createPost(db, { ...AGENT_POST, content_html: "<script>alert(1)</script><p class=\"evil\">hi</p>" }), (e: { code: string; details: { issues: string[] } }) => e.code === "blog_html_disallowed" && e.details.issues.length > 0);
});

test("the agent's edit: publish stamps published_at once; a taken slug is a conflict; tags are replaced; nothing to change is invalid", async () => {
  const db = await getDemoDb();
  const post = await createPost(db, { ...AGENT_POST, title: "Edit me" });
  const published = await updatePost(db, { id: post.id, changes: { status: "published", tag_ids: [] } });
  assert.ok(published.published_at);
  const again = await updatePost(db, { id: post.id, changes: { title: "Edited" } });
  assert.equal(again.published_at, published.published_at);
  assert.equal(again.title, "Edited");
  await assert.rejects(updatePost(db, { id: post.id, changes: { slug: String(posts[0].slug) } }), { code: "conflict" });
  await assert.rejects(updatePost(db, { id: post.id, changes: {} }), { code: "invalid_input" });
  await assert.rejects(updatePost(db, { id: "00000000-0000-4000-8000-00000000dead", changes: { title: "x" } }), { code: "not_found" });
});

test("the agent reads any status by id and lists with filters; delete removes it once", async () => {
  const db = await getDemoDb();
  const post = await createPost(db, { ...AGENT_POST, title: "Delete me" });
  assert.equal((await getPostById(db, post.id)).status, "draft");
  const drafts = await listPostsForAgent(db, { status: "draft", page: 1, per_page: 50, sort: "newest", search: "delete me" });
  assert.deepEqual(drafts.posts.map((p) => p.id), [post.id]);
  assert.equal(drafts.pagination.total_count, 1);
  const all = await listPostsForAgent(db, { status: "all", page: 1, per_page: 2, sort: "oldest" });
  assert.equal(all.posts.length, 2);
  assert.ok(all.pagination.total_pages >= 2);
  assert.deepEqual(await deletePost(db, { id: post.id }), { deleted: true });
  await assert.rejects(deletePost(db, { id: post.id }), { code: "not_found" });
  await assert.rejects(getPostById(db, post.id), { code: "not_found" });
});

test("the sitemap lists published posts only", async () => {
  const db = await getDemoDb();
  const slugs = (await listSitemapPosts(db)).map((p) => p.slug);
  const status = new Map((await db.select({ slug: blogPosts.slug, status: blogPosts.status }).from(blogPosts)).map((r) => [r.slug, r.status]));
  assert.ok(slugs.length > 0);
  for (const slug of slugs) assert.equal(status.get(slug), "published");
});
