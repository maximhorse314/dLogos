# Phase 13: Blog

Status: Done. `/blog` list + post pages render from fixtures.

## What changed

- `mocks/demo/fixtures/blog.ts`: 2 categories, 3 tags, 3 published posts (with
  `content_html` bodies on-theme: fan-shaped podcasts, the Carmack episode story, AI slop
  vs real conversation) + their post-tag join rows. Columns mirror migration
  20260402000001.
- `relations.ts`: `blog_posts.category_id -> blog_categories`, `blog_post_tags.{post_id,
  tag_id}` (the list/post pages use embedded selects `blog_posts(*, blog_categories(*))`
  and `blog_post_tags -> blog_tags(*)`).
- Moved the 4 blog tables from the ledger into fixtures.
- Builder: added `not("col","in","(a,b,c)"|[...])` - the related-posts query
  (`lib/load-blog.ts` `loadRelatedPosts`) excludes the current post via a postgrest IN
  string; the builder only had `not(is|eq)`. +1 builder test.

## Verification

`/blog` + both post pages 200 in DEMO_STRICT, zero unmocked/unparsed throws; screenshot
confirms featured post, category filter tabs, post cards with authors/dates. 80 demo
tests (was 79, +1 for not-in), tsc clean.
