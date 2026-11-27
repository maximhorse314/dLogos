/**
 * The contract of `GET /api/v2/blog/posts/by-slug/[slug]` (the create-dlogos-blog agent's read),
 * pinned from the demo fixtures. Read by its PGlite test (`services/blog` `getBlogPostGate`) and,
 * for the path and slug, by the route's jest test (the HTTP-only cases).
 *
 * Visibility: published posts only, whoever asks (a signed-in caller sees no drafts); a draft,
 * an archived post and an unknown slug are the same 404.
 */
import { FIXTURES } from "@/mocks/demo/fixtures";
import { IDS } from "@/mocks/demo/fixtures/ids";

type Row = Record<string, unknown>;

export const BY_SLUG = "/api/v2/blog/posts/by-slug";
export const PUBLISHED_SLUG = "why-fans-should-shape-podcasts";
/** Flipped to draft, then archived, by the tests. */
export const OTHER_SLUG = "the-carmack-episode-we-willed-into-existence";
/** The demo backend's bearer token for Maya (`mocks/demo` auth). */
export const SIGNED_IN = {
  authorization: "Bearer demo-jwt." + Buffer.from(JSON.stringify({ sub: IDS.voterMaya, email: "maya.chen@example.com" })).toString("base64"),
};

export const NOT_FOUND = { success: false, error: "Post not found" };

/** The 200 reply for a published fixture post: its row, its category row, its tag rows. */
export function publishedReply(slug: string) {
  const posts = FIXTURES.blog_posts as Row[];
  const post = posts.find((p) => p.slug === slug)!;
  const category = (FIXTURES.blog_categories as Row[]).find((c) => c.id === post.category_id) ?? null;
  const tags = (FIXTURES.blog_post_tags as Row[])
    .filter((pt) => pt.post_id === post.id)
    .map((pt) => (FIXTURES.blog_tags as Row[]).find((t) => t.id === pt.tag_id));
  return { success: true, data: { post: { ...post, category, tags } } };
}

const ISO = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)$/;

/**
 * The reply as its callers read it: a timestamp is its instant (PostgREST wrote `+00:00`,
 * Drizzle writes `.000Z`), tags are a set (neither read ever promised an order).
 */
export function asContract(value: unknown): unknown {
  if (typeof value === "string" && ISO.test(value)) return new Date(value).toISOString();
  if (Array.isArray(value)) return value.map(asContract);
  if (value && typeof value === "object") {
    const out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, asContract(v)]));
    if (Array.isArray(out.tags)) out.tags = [...(out.tags as Row[])].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    return out;
  }
  return value;
}
