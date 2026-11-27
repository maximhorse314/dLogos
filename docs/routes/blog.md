# /blog, /blog/[slug]

_Blog — App Router rebuild_

## Architecture

**Status: Built (parallel phase).** Verified 2026-09-29 against staging on the shared dev
server. `/blog` and `/blog/[slug]` (`app/(app)/blog/`) beside the canonical
Pages routes `legacy/pages-router/pages/blog/index.tsx` and `legacy/pages-router/pages/blog/[slug].tsx`, which are **not touched**
(migration §2c). Cross-page cutover items: [app-router-finalization.md](../archive/2026-10-app-router-docs/app-router-finalization.md).

In use: linked from the site nav ("Resources → Blog"), the landing's blog strip and the
footer; the blog posts are the site's SEO/AEO long-form. PostHog traffic was not pulled.

### Design pillars

1. **The gate is the post, and the page is one wave.** `services/blog` `getBlogPostGate` reads the post with
   its category and tags in one statement; "Keep reading" (`listRelatedPostsBySlug`) finds the post and its
   category inside its own statement, so both start at once (2026-10-21, "Data path" below). The gate answers
   the 404 (from `generateMetadata`), the `<head>`, the hero and the body; a failed read is never a 404 or
   an error page (the head from the URL alone, the hero's failed state).
2. **Drafts behave as on Pages.** Previewable by anyone with the link (there is no admin check
   on either route), with the draft banner, `noindex, nofollow` set explicitly (so it survives
   the cutover's robots flip) and no JSON-LD.
3. **Server markup, two small islands.** The ToC is computed on the server from the stored
   HTML, so it is in the first paint; the island keeps only the scroll-spy. The share buttons
   are `data-share` markup for one delegated host (`runShare`, same `share_v1:content_share`).
   The index's filter pills and pagination are links to the same `?category=` / `?tag=` /
   `?page=` URLs the Pages route `router.push`ed.
4. **The prose stylesheet is scoped to the post route.** `styles/blog-prose.css` is imported by
   `[slug]/page.tsx` only (the Pages tree imports it from `_app.tsx`). Its rules are plain CSS
   under `.blog-prose`; the post HTML may only carry the curated classes in
   `lib/blog/htmlAllowlist.ts`, none of which is a Tailwind utility, so the app tree's narrowed
   Tailwind content set (`tailwind.app.config.js`) needs no safelist.

### Chrome

The `(app)` shell (`app/(app)/layout.tsx` → `AppShell`). As production's `AppLayout` does, the
signed-out nav is fixed over `/blog` and `/blog/[slug]` (with its spacer; the ToC's `top-24`
clears it — `NavPlacement` picks that from the path), with the site footer below.

### Sections

No section registry: neither page has `page_config`, seeding, nav pills or deep-link aliases.
The post's anchors are the stored `h2[id]`s (`scroll-margin-top: 100px` in the prose CSS).

| Page | Block | Source | Critical / deferred |
|---|---|---|---|
| index | hero + category pills | `loadBlogIndex.categories` | critical |
| index | featured + grid + pagination | `loadBlogIndex.posts` / `totalCount` | critical (one await) |
| post | draft banner, breadcrumb, pills, title, deck, byline, share, cover | gate | critical |
| post | ToC + body + CTA + author bio | gate (`content_html`) | critical |
| post | Keep reading | `loadRelated` (`listRelatedPostsBySlug`, by the slug) | own `<Suspense>`, beside the gate |

### Reads

| Read | Today | Critical | Invalidation domain |
|---|---|---|---|
| Post gate | `getBlogPostGate(slug)`: `blog_posts` by `slug` + status, its category joined, its tags a JSON column (one statement) | yes (404 + head) | post edit / publish |
| Related | `listRelatedPostsBySlug(slug, 3)`: same-category published first, then the newest; the post and its category resolved in the statement | own boundary | any publish |
| Index | `loadBlogIndex({ categorySlug, tagSlug, page })`: category-slug lookup ‖ tag-slug → post ids ‖ categories; then one page (7) of post summaries with `count: exact` | yes | any publish |

The index read (`blogIndexCached`, `app/(app)/blog/_lib/reads.ts`, over `services/blog`) mirrors
the Pages `getServerSideProps`. It drops what the page never renders: post bodies (it selects
the card columns), every post's tags, and the full tag list. The blog API routes
(`/api/v2/blog/*`) are rate-limited (`withPublicReadApi`), so they are not called (F14).

### Caching strategy (documented, not built)

| Surface | Per viewer? | Treatment | `cacheLife` | Tags |
|---|---|---|---|---|
| Post gate (+ `<head>`) | no | cached data, keyed by slug, tagged by post id | hours | `blog:post:{id}` |
| Related | no | cached data | hours | `blog:list` |
| Index page (per category/tag/page) | no | cached data | revalidate 5 m | `blog:list` |

Writers are few (admin editor, `create-dlogos-blog` agent POSTs): the post `PUT`/`POST` routes
would `revalidateTag` both tags once they can (App Router route handler or the DB-trigger path,
caching doc §4). Drafts must stay uncached or be keyed by status, since a publish flips
`noindex`.

### v2 caller spec

| Read | Today | Subject | Fields rendered | Filter / sort / size | Includes | Implied indexes (verify with `EXPLAIN` first) |
|---|---|---|---|---|---|---|
| Post by slug | 3–4 plain reads | `slug` | all post columns; category `name, slug`; tags `id, name, slug` | `status in (published, draft)` | category, tags | `blog_posts (slug)` unique — exists? verify |
| Post list | 2–3 plain reads | `(category_slug?, tag_slug?)` | `id, slug, title, description, cover_image_url, author_name, published_at, created_at`, category `name` | `status = published`, `published_at desc`, 7 | category | `blog_posts (status, category_id, published_at desc)`; `blog_post_tags (tag_id, post_id)` |
| Related | 1–2 plain reads | post id | same as list | same category first, then newest; 3 | category | same as list |

A `get_blog_posts_page` (2c list contract, slug filters resolved inside) would make the index
one round trip; not needed for latency (every read is a small indexed read).

### Writes and analytics

| Action | Pages chokepoint | App Router chokepoint | Event |
|---|---|---|---|
| Share on X / LinkedIn / copy link | `useShare` | `data-share` → `useDelegatedClicks` → `runShare` | `share_v1:content_share` (`content_type: "blog"`, `surface: "blog_post"`) |

No other user action on either page is captured (filter pills and pagination were not tracked
on Pages either). `$pageview` comes from the providers' PostHog init.

### Copied components (§2c)

| Pages source | App file | Converted |
|---|---|---|
| `legacy/pages-router/pages/blog/index.tsx` (page, `FeaturedPostCard`, `EmptyState`, pagination) | `blog/page.tsx`, `_components/BlogIndexView.tsx`, `_lib/indexState.ts` | GSSP → `loadBlogIndex`; `router.push` buttons → links (`blogIndexHref` = `pushQuery`); a disabled prev/next stays a disabled `<button>` |
| `components/blog/BlogPostCard.tsx` | `_components/BlogPostCard.tsx` | server component; `SiteLink`; cover through `renderableImage` + `next/image` |
| `legacy/pages-router/pages/blog/[slug].tsx` (page, `ShareButton`, `CopyLinkButton`, `CtaCard`, `AuthorBio`) | `[slug]/page.tsx`, `[slug]/_components/PostParts.tsx` | GSSP → gate + streamed related; `useShare` → `data-share` + `ActionHost` |
| `components/blog/BlogPostContent.tsx` | `PostParts.tsx` `BlogPostContent`, `_lib/content.ts` `demoteH1s` | server |
| `components/blog/BlogToc.tsx` | `[slug]/_components/BlogToc.tsx`, `_lib/content.ts` `extractToc` | items from the server; island keeps the IntersectionObserver only |
| `components/v3` `GoldRingAvatar` | `app/_shared/primitives/avatars` (existing) | — |
| `legacy/pages-router/404.tsx` | `[slug]/not-found.tsx` | copy + markup |

`BlogCategoryFilter`, `BlogTagFilter` are not rendered by either page.

### Admin tools removed

None: neither Pages route has inline admin UI (posts are edited in the admin blog editor).

### Deviations from the Pages route

| Deviation | Why |
|---|---|
| The ToC is in the server HTML | Pages built it after mount, so the body first painted in the 220px ToC column and jumped right on hydration |
| Body pinned to the text column (`md:col-start-2`) | On Pages a post with fewer than 3 `h2[id]`s renders no ToC and its body auto-places into the 220px column at md+ (staging "welcome-to-the-dlogos-blog"). All production posts today have ≥ 4, so production shows no difference |
| Index canonical / og:url = `/blog` | Pages' `SEOHead` got no `url`, so its canonical was the home page |
| Index reads fewer columns / tables | Post bodies, per-post tags and the tag list were read and never rendered |
| Copy link keeps `aria-label="Copy link"` after a copy | The delegated host sets `data-copied` instead of re-rendering; a failed copy toasts an error (Pages was silent) |
| Keep reading streams | Below the fold; it waits on the gate's category |
| `renderableImage` + `next/image` on covers | CLAUDE.md §3 rule 11 (no image proxy) |
| Avatars are the shared server `GoldRingAvatar` | initials under the image instead of an `onError` swap |

### Verification, 2026-09-29 (shared dev server, staging data, signed out)

- **HTML diff** (tag + class + text walk) `/blog` vs `/blog` and `/blog/what-is-audience-driven-podcasting` vs its App Router twin: identical apart from the deviations above and the footer (`SiteFooter`, the one App Router footer).
- **Filters:** `?category=` (known, unknown), `?tag=` (known, unknown), both combined, `?page=2` → same post set as Pages.
- **Layout vs production** (`https://dlogos.xyz`, Playwright, 390/768/1440): index `h1` boxes identical; post `h1`, ToC and body x/width identical (y differs with the data). The shared dev server's Pages stylesheet renders these routes without their arbitrary-value utilities, so production, not dev Pages, was the visual reference.
- **Metadata:** title, description, canonical, og:url/type/image, twitter card, `BlogPosting` + `BreadcrumbList` JSON-LD at parity. Googlebot gets them and the full body in order (one `B:` template: Keep reading).
- **404:** unknown slug → 404 (browser and Twitterbot UA).
- **Interactions:** copy link writes `https://dlogos.xyz/blog/<slug>` and sets `data-copied`; X opens the intent; a ToC click scrolls and highlights.
- **Not checked:** signed-in view, a draft (staging has none listed; demo fixtures have none), a production build / bundle size, the new classes on the running dev server (its app Tailwind content set is computed at start, so classes first written by these new files need a restart — `scripts/check-app-css-coverage.mjs` passes against a fresh build).

### Strengths & weaknesses

- **Strength:** first byte waits on 3–4 tiny indexed reads; no client data library; the article, ToC and metadata are all in the server HTML.
- **Weakness:** two loaders for one list (`loadBlogIndex` and the Pages GSSP inline copy) until the Pages route retires; reads fail soft to empty on the index ("We haven't published anything yet"), as on Pages.
- **Fragile (both trees):** `blog-prose.css` names `'Author'` literally; it resolves only because font-family matching is case-insensitive and `next/font` declares the face as `author` (checked in the browser). `var(--font-author)` would say what it means.
- **Next:** cache per the table above; `get_blog_posts_page` if the list grows.

```mermaid
sequenceDiagram
    participant P as [slug]/page.tsx
    participant G as getBlogPostGate
    participant R as listRelatedPostsBySlug
    participant B as Browser
    par one wave, both by the slug
        P->>G: getBlogPostGate(slug): post + category + tags, one statement
    and
        P->>R: listRelatedPostsBySlug(slug): the post's category found in the statement
    end
    alt missing (no published/draft row)
        P-->>B: 404 (not-found.tsx)
    else unavailable (read failed)
        P-->>B: head from the URL (indexable), hero's failed state
    else ok
        P-->>B: head + hero + ToC + body + CTA + bio
    end
    R-->>B: Keep reading (own Suspense, whenever it answers)
```

## Working notes

### Architecture v2 (PR 11, 2026-10-10)

Tier: **daily** (`cacheLife("daily")`: built at deploy, refreshed once a day, so a new post shows
within a day). Reads: `services/blog` (Drizzle: `getBlogPostGate`, `listRelatedPosts`,
`listBlogPosts`) through `app/(app)/blog/_lib/reads.ts`. A published post is cached for the day; a draft (previewable by link,
`noindex`, no JSON-LD) or a miss for seconds, so publishing shows at once and a 404 is never held.

**The blog agent's API** (`.claude/skills/create-dlogos-blog`, the only outside caller): `GET|POST
/api/v2/blog/posts` and `GET|PUT|DELETE /api/v2/blog/posts/[id]`, native routes on `guardRequest`
with `auth: "apiKey"` (`x-api-key` = env `BLOG_API_KEY`, `lib/blog/agentGuard.ts`; no origin, bot or
CORS checks: a keyed server-to-server caller) over `services/blog` `listPostsForAgent`, `createPost`,
`getPostById`, `updatePost`, `deletePost` (Drizzle, transactions, the editorial HTML allow-list in the
service: `blog_html_disallowed` with each issue in the message). Same URLs and payloads; every method
now needs the key (the writes were open, tech debt S1, closed 2026-10-16; the reads too, since
`status=all` lists drafts). `GET /api/v2/blog/posts/by-slug/[slug]` retired to `legacy/app-router/`
(no caller: the agent never used it, the page reads `getBlogPostGate`). `/sitemap-blog.xml` is a
native route over `listSitemapPosts` (published only, an empty urlset on a failed read). Tests:
`__tests__/app/api/v2/blog/posts/route.test.ts`, `__tests__/app/api/sitemap-blog.test.ts` (HTTP), the
reads and writes on PGlite (`services/__tests__/pglite/blog.pglite.ts`). **Deploy step:** set
`BLOG_API_KEY` in Vercel (every environment) and give it to whoever runs the skill.

`/blog`: the frame (title, tagline) is static; the list region (pills, featured, grid, pager) is
one `<Suspense>` filled with the default state at build. A `?category=` / `?tag=` / `?page=` URL
is applied in the browser through `loadBlogBody` (`SwapRegion`, `urlState` with no section prefix);
the pills and the pager are real links the region intercepts. The page never reads the query
string.

`/blog/[slug]`: `generateMetadata` runs the gate and 404s a missing post; `generateStaticParams`
is `SAVED_PAGES.blogPost`, picked at build: the newest published post (posts have no read count;
`readBlogIndex`, the index's first card), else the not-found sample (caching playbook §4). Regions: head (JSON-LD, no space),
hero, body (ToC, article, CTA, author), "Keep reading"; each awaits `params` in its own boundary.

| Region | Tier | Fallback | In the saved HTML |
|---|---|---|---|
| `/blog` list (`blog-list`) | daily | pills, a featured card, a row of three cards | yes |
| Post hero (`blog-hero`) | daily | crumb, pills, title lines, deck, byline bones | yes |
| Post body (`blog-body`) | daily | ToC and text blocks, the post's height (skeleton fit) | yes |
| Keep reading (`blog-related`) | daily | heading and the post's cards, its height (skeleton fit) | yes |

| | Before (PR 10 tip) | After |
|---|---|---|
| `next build` | `/blog` `ƒ`; `/blog/[slug]` per request | `/blog` `◐` (1d); `/blog/[slug]` `◐`, one post saved at build (1d) |
| First-load JS (raw / gzip) | index 981 / 307 kB; post 988 / 310 kB | index 949 / 297 kB; post 951 / 298 kB |
| Built HTML (`/blog`) | none | 113 kB |
| First byte (browser / Googlebot / GPTBot / Twitterbot) | — | index 10 / 5 / 56 / 71 ms; post 13 / 5 / 58 / 69 ms |
| Missing post | 404 | 404 for GPTBot and Twitterbot; 200 + `noindex` for a browser and Googlebot |
| `check:skeletons` 1440 / 390 | — | every region within 4 px (index and the reference post); CLS 0 / 0 |

### Skeleton fit (2026-10-21)

The post's skeletons are static and read CSS variables with the reference post's values as defaults
(`var(--sk-…, <staging reference>)`, docs/playbooks/page.md §5). One hole, `SkeletonFitRegion`
(`_components/regions.tsx`, its own no-fallback `<Suspense>` in `page.tsx`, listed in
`noSpaceBoundaries.ts`), writes this post's values as one `<style id="fb">` on `[data-blog-post]` once that `<style>` is in place
("The fit applies only in place" below), from the gate
and the related read (cached, keyed by the slug: the same promises the regions await). Nothing for a
missing or unreadable post: those regions render a 404 or their failed state. Estimates:
`_lib/skeletonFit.ts`, every text height by `textFit` line counts at the box's real width.

| Variables | Region part | Estimate |
|---|---|---|
| `--sk-bh-m/d` | hero height | measured base (paddings, crumb, one pill row, byline) + title lines + deck lines (+ 48) + extra pill rows + draft banner (46 / 66 px) + cover (2.5:1, at least 300 px) |
| `--sk-tt-*`, `--sk-dk-*` | title / deck line bones | the title at 20ch of Author 600 (737 px at 1440), the deck at 60ch (656 px), capped at the column (358 px at 390) |
| `--sk-d-dr`, `--sk-d-cv`, `--sk-cv` | draft banner, cover bones, the cover's margin | shown for a draft / a renderable cover; the cover's `mb-12 sm:mb-20` collapses out of the hero's box, so the skeleton carries it as its own margin |
| `--sk-bb-m/d` | text column | `content_html` parsed into blocks, each sized from `styles/blog-prose.css` at 358 / 680 px with margins collapsed as the browser does: paragraphs (the 21 px lead, the drop cap's indent), h2 with its `.num` eyebrow, h3, h4, lists, `.bluf`, rules, pull quote and cite, `.compare-table` rows, `.proof-callout` and its stats grid, FAQ items (closed: the question), images (their `width` / `height`, else 16:9), figcaptions, `pre`; then the CTA card and author bio (measured). From md, the ToC instead when it is taller |
| `--sk-d-toc` | ToC column bones | hidden under three `h2[id]` |
| `--sk-kr-m/d`, `--sk-d-kr`, `--sk-d-k2/k3` | Keep reading | hidden without cards; cards stacked at 390 (48 px apart), the tallest at 1440; a card = 16:10 art, eyebrow, title and description (two lines each at most), author row |

Signed in and signed out lay out the same at 1440 and 390 (the shell's sidebar leaves the 1,100 px
container whole), so there are no `-i` variables. The busiest fit (a draft with a cover, long title,
deck and body, one card) is 16 variables, 275 B; `__tests__/skeletonFit.test.ts` pins it under
`SKELETON_FIT_INLINE_LIMIT`.

| Check (demo build, 2026-10-21) | Result |
|---|---|
| `check:skeletons`, the 3 demo posts, 1440 and 390, signed out and in | every region within 1 px (was: hero, body and Keep reading off by up to 9,300 px); CLS 0 signed out and at 390; signed in at 1440 0.0003, all of it the shell's top bar (`div.ml-auto.flex`), the same on `/blog` (no fit there): none in a blog region. A demo post's `<style>` is 175 B |
| The 3 production post bodies (bluf, numbered h2, h3, pull quotes, compare tables, proof callouts, FAQ) injected into a demo post's prose | 1440: within 1 px; 390: 1 to 39 px over 5,190 to 10,720 px (a paragraph's wrap off by one line, a compare table's rows) |
| Titles and decks (5 each), draft banner, cover, injected | title lines exact; one deck of ten off by a line at 1440; banner and cover exact |

Limits (tech debt S3 below): images carry no stored size (the editor's allow-list keeps `src` and `alt`),
so each is a 16:9 guess; widths from 768 to 1,099 px use 1440's numbers; italic and bold glyphs are
measured as regular. Not measured on a staging preview (engineer's call, 2026-10-21: no measurement
during the work).

### The fit applies only in place (2026-10-22)

**The shift.** On Vercel previews, first visits of posts with no saved page yet shifted (round 6: CLS 0.128 / 0.049
at 1440, 0.283 / 0.191 at 390; develop before #2575 0; saved posts and repeats 0). Cause, reproduced on a demo build
with a local-only server delay on the two reads: on such a visit the fit `<style>` streams in the resume with the
hero and body, inside React's hidden block (`<div hidden id="S:…">`) until React reveals the batch (`$RC` waits for
the next frame, or 300 ms after the last reveal). A `<style>` applies wherever it is parsed, so the rule on
`[data-blog-post]` resized the hero and body skeletons already on screen (title, deck and byline bones, the body's
top) up to ~120 ms before the content replaced them. When the related read answers last, the fit lands after the
reveal and nothing moves, which is why the shift depends on the reads' order.

**The fix.** The rule matches the root only once its `<style>` is in place: first as `style~[data-blog-post]` (the
root after the `<style>`), since 2026-10-22 through the shared fit for every page (`fitRoot`,
`html:not(:has([hidden] #fb)) [data-blog-post]`, page playbook §5). In a saved page the `<style>` is inline before
the root (under 500 B, never outlined), so it applies from the first paint as before; on a first visit it matches
only once React has moved it in place, in the same reveal as the hero and body. Pinned in
`__tests__/skeletonFit.test.ts` (the rule does not match while the `<style>` waits in the hidden block).

| First visit, unsaved post, demo build + server delay (gate / related) | 1440 before → after | 390 before → after |
|---|---|---|
| 400 / 0 ms (the gate answers last) | 0.0041 → 0 | 0.0499 → 0 in 6 of 7 runs (one 0.0263: tech debt below) |
| 300 / 300 ms | 0.0041 → 0 | 0.0499 → 0 |
| 0 / 400 ms (related last) | 0 → 0 | 0 → 0 |
| 600 / 150 ms | 0 → 0 | 0 → 0 |

Saved posts and repeat visits: 0 before and after. `check:skeletons` (demo build, 1440 and 390, signed out and in,
with the new rule): the post saved at build, every region within 0 px, CLS 0. **An unsaved post's first visit now
reports the defaults** (hero −33 / −52 px, body thousands of px): the check holds every reveal, so the `<style>`
stays in the hidden block and no longer applies, which is what a reader sees until the batched reveal swaps every
skeleton at once (CLS 0 in the check too). Before the fix that check passed only because the `<style>` applied from
the hidden block, the shift above. `check:skeletons` now visits each URL once first (a warm GET), so it measures the saved page; `--first-visit` skips it.

### The waves (two waves per request, 2026-10-22)

The top of the page first (services playbook §4, "Two waves"): the gate (the post: head, hero, body) in wave 1, started by the
first region to ask (`loadBlogPostGate` registers it, `startWave1`); "Keep reading", below the article,
once it has settled (`inWave2` in `_lib/loaders.ts`). Measured on the podcast page (warm visits, n = 48 each): the gate alone answered in 94 ms instead of 184 ms beside its five siblings, the hero painted 128 ms sooner (1657 → 1529 ms, p = 0.013), the last region unchanged.

| Uncached first visit (`blogPostWaves.pglite.ts`) | before (one wave) | after (two waves) |
|---|---|---|
| waves | 1 | 2 |
| the page's own statements per wave | [2] | [1, 1] |

- **The hero and body complete on wave 1 alone** (`blogPostReveal.pglite.ts`); "Keep reading" starts as
  the gate answers.

### Data path and streaming (2026-10-21, page.md §19)

**Audit before** (`origin/develop` c5fd003dc, counted from the code's awaits and measured by
`blogPostWaves.pglite.ts` on every demo post):

| Region | Awaits | Reveals at (wave) |
|---|---|---|
| Head (JSON-LD), hero, body | `params` → gate (`getBlogPostGate`: post + category, then its tags) | W2 |
| Keep reading | `params` → gate (W1–W2) → related by the post's id and category (same category, then a fill read) | W3–W4 |
| `generateMetadata` | gate | W2 |

Ranked fixes, all done here: (1) Keep reading waited for the gate's ids (services.md §4 rule 1) → by the slug,
one statement; (2) the gate's tags were a second statement → a JSON column of the post's row; (3) a failed gate
threw to `error.tsx` (page.md §2) → the head from the URL alone, the hero's failed state.

**After.**

| Read (one statement each, both in wave 1) | Builder / runner | Tier | Awaited by |
|---|---|---|---|
| Gate: post, category, tags | `readPosts` (the agent's `getPostById` / `listPostsForAgent` share it) → `getBlogPostGate` | daily (published), seconds (draft, miss, failure) | `generateMetadata`, head, hero, body |
| Keep reading | `relatedPostsQuery` (`IdRef` post and category) → `listRelatedPosts` (by id) / `listRelatedPostsBySlug` (the page) | daily | Keep reading |

| | Before | After |
|---|---|---|
| Waves, uncached first visit (`blogPostWaves.pglite.ts`, every demo post) | 4 | 1 |
| The page's own first-wave statements (a warm server; layouts cached) | 1 | 2 (of `KEEP_OPEN` 10) |

**Reveal order** (`blogPostReveal.pglite.ts`, the route's real render with each read's round trip set apart):

| Slow read | Head, hero, body complete | Keep reading completes |
|---|---|---|
| gate 1100 ms, related 500 ms | after the gate (≈1200 ms) | after related (≈580 ms), before the gate |
| gate 500 ms, related 1100 ms | after the gate (≈540 ms), before related | after related (≈1250 ms) |

Before, Keep reading could not complete before the gate (it started after it).

**A failed gate** (page.md §2): `loadBlogPostGate` returns `unavailable` (and rethrows while the URL's page is
saved, so a failure never saves a page: caching.md §1); `generateMetadata` returns `unavailableMetadata(slug)`
(a title from the slug, the canonical path, indexable: never `noindex`, never a throw); the hero renders
`SectionFailed` in its own box; head and body render nothing; Keep reading is its own read. A missing post is
still `notFound()`. Pinned by `_lib/__tests__/unavailable.test.tsx`.

**Parity**: `blogBundles.pglite.ts`: the gate, the agent's two reads that share its row reader, and the related
posts by id and by slug, byte-identical to the frozen reads (`_oracle/blog.ts`) on every demo post plus a draft,
an archived post, a post without a category or tags and a publish-time tie, through PGlite and the live client.
The new statements read `blog_posts` by its unique `slug` and the same published-by-date order as before (a few
dozen rows): no EXPLAIN at volume was needed (CHANGE, 2026-10-21).

**Numbers**: measured at the end by the coordinator, across all pages.

## Tech debt

### [S4][ux] Hydration can re-show the hero skeleton after a first visit's reveal (2026-10-22)

What: in 1 of 7 first visits at 390 (demo build, gate read delayed 400 ms), the hero and body were revealed from the
server's HTML, then the hero's skeleton came back for ~300 ms and the content returned with the RSC data: React
client-rendered the hero's boundary during hydration (page.md §14, "Nothing above a boundary updates synchronously
during hydration"); the re-shown skeleton then took the fit (CLS 0.0263). Not seen on 1440 or in the other runs; the
trigger above the boundary was not found. Fix: find the synchronous update during hydration (React's dev build names
it) and move it into a transition. Files: `app/(app)/blog/[slug]/**`, the app shell's providers.

### [S3][seo] A post's image heights and mid widths are skeleton estimates (2026-10-10, narrowed 2026-10-21)

What: the skeleton fit (Working notes, "Skeleton fit") sizes each post's hero, body and Keep reading
from its own data, so text-only posts fit; two parts are still guesses. An inline image has no stored
size (the allow-list strips `width` / `height`), so it is sized at 16:9 of the column, and a viewport
from 768 to 1,099 px gets 1440's estimate. Only a URL's first visit shows the skeleton. Fix: store the
image size at upload (the editor's Insert Image) and keep `width` / `height` in the allow-list. Files:
`app/(app)/blog/[slug]/_lib/skeletonFit.ts`, `lib/blog/htmlAllowlist.ts`.

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

### [S1][security] `POST /api/v2/blog/upload` is unauthenticated and now takes 50MB video (2026-08-28)

The route accepts video, and a raw-binary body alongside the JSON+base64 shape, so
campaign clips can be hosted and their URL pasted into Airtable. It still runs under
`withPublicReadApi` — rate limiting only — and then writes with the service-role client,
so anyone can put a 50MB file in the public `blog-images` bucket. Same hole as the rest
of the blog write surface (g5, task t5), but the blast radius grew from ~10MB images to
50MB video, and `apiSecurity`'s rate limiter is an in-memory Map, per warm serverless
instance rather than global (g25), so "10 per minute" is weaker than it reads.

Fix with the rest of the blog writes: `requireAdmin` on the write branch, or a service
`x-api-key` path if the Airtable automation is to keep calling it without an admin
session.

Related: `MAX_UPLOAD_BYTES` in that route and the Supabase project storage limit have to
be kept in step by hand, in two different places. Nothing enforces that they agree.

**Vercel caps the request body at 4.5MB (413 `FUNCTION_PAYLOAD_TOO_LARGE`).** The inline
paths — JSON+base64 (~3.4MB of file once the 4/3 inflation is counted) and raw binary
(4.5MB) — die at that platform limit before the handler runs, so the `MAX_UPLOAD_BYTES`
streaming check only ever matters for a ~4.5MB ceiling on those two paths. Only the
presign path (signed upload URL, added in BLD-2484) reaches the 50MB cap, because the
bytes bypass the Vercel function entirely.
