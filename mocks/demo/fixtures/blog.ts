import type { Row } from "../store";
import { seqId } from "./ids";

// Blog: 2 categories, 3 tags, 3 published posts + their tag links. Columns
// mirror migration 20260402000001. content_html renders in the post body
// (dangerouslySetInnerHTML in the real page); kept short + safe here.
const CAT_PRODUCT = seqId(901, 1);
const CAT_STORIES = seqId(901, 2);

export const blogCategories: Row[] = [
  { id: CAT_PRODUCT, name: "Product", slug: "product", sort_order: 1, created_at: "2026-06-01T10:00:00Z" },
  { id: CAT_STORIES, name: "Stories", slug: "stories", sort_order: 2, created_at: "2026-06-01T10:00:00Z" },
];

const TAG_AI = seqId(902, 1);
const TAG_PODCASTS = seqId(902, 2);
const TAG_COMMUNITY = seqId(902, 3);

export const blogTags: Row[] = [
  { id: TAG_AI, name: "AI", slug: "ai", created_at: "2026-06-01T10:00:00Z" },
  { id: TAG_PODCASTS, name: "Podcasts", slug: "podcasts", created_at: "2026-06-01T10:00:00Z" },
  { id: TAG_COMMUNITY, name: "Community", slug: "community", created_at: "2026-06-01T10:00:00Z" },
];

function post(
  n: number,
  slug: string,
  title: string,
  description: string,
  categoryId: string,
  bodyHtml: string,
  publishedAt: string,
): Row {
  return {
    id: seqId(903, n),
    slug,
    title,
    description,
    content_md: null,
    content_html: bodyHtml,
    cover_image_url: null,
    category_id: categoryId,
    status: "published",
    author_name: "dLogos Team",
    published_at: publishedAt,
    meta_title: title,
    meta_description: description,
    created_by: "admin",
    created_at: publishedAt,
    updated_at: publishedAt,
  };
}

export const blogPosts: Row[] = [
  post(
    1,
    "why-fans-should-shape-podcasts",
    "Why fans should shape which podcasts happen",
    "The best conversations start with demand. Here's how nominating and voting turns a wish into a booked episode.",
    CAT_PRODUCT,
    "<p>Every great episode starts as a question: who should sit across from this host? For too long that call belonged to bookers and inboxes. We think the audience should have the loudest vote.</p><p>Nominate a guest, rally signatures, and pledge to make it worth everyone's time. When demand is visible, it becomes bookable.</p>",
    "2026-07-20T10:00:00Z",
  ),
  post(
    2,
    "the-carmack-episode-we-willed-into-existence",
    "The Carmack episode we willed into existence",
    "Thousands of signatures, one booked conversation. A look at how a nomination became a real episode.",
    CAT_STORIES,
    "<p>It started as a nomination on a Tuesday. Within weeks it had thousands of signatures and a wall of reasons why this conversation mattered.</p><p>This is the story of how a community turned a shared wish into a three-hour conversation - and what it says about where podcasting is going.</p>",
    "2026-07-28T10:00:00Z",
  ),
  post(
    3,
    "ai-slop-vs-real-conversation",
    "AI slop vs. real conversation",
    "Why authentic, long-form human dialogue matters more as the feed fills with generated noise.",
    CAT_PRODUCT,
    "<p>The internet is filling up with plausible, frictionless, forgettable content. The antidote isn't more of it - it's real people talking to each other for a long time, unedited.</p><p>That's the whole bet. Fund the conversations worth having.</p>",
    "2026-08-01T10:00:00Z",
  ),
];

// join rows (post_id, tag_id) - blog_post_tags has no id column
export const blogPostTags: Row[] = [
  { post_id: seqId(903, 1), tag_id: TAG_PODCASTS },
  { post_id: seqId(903, 1), tag_id: TAG_COMMUNITY },
  { post_id: seqId(903, 2), tag_id: TAG_PODCASTS },
  { post_id: seqId(903, 3), tag_id: TAG_AI },
  { post_id: seqId(903, 3), tag_id: TAG_COMMUNITY },
];
