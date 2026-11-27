---
name: create-dlogos-blog
description: Use when the user types /create-dlogos-blog or asks to create / draft / publish a new dLogos blog post. Generates body HTML conforming to the dLogos editorial allowlist, POSTs to https://dlogos.xyz/api/v2/blog/posts as a draft, and returns the draft URL.
---

# Create dLogos Blog Post

End-to-end skill for drafting and publishing dLogos editorial blog posts. Takes a topic, raw notes, or finished HTML — produces a draft on prod and returns the live URL.

## When to Use

Trigger phrases:
- `/create-dlogos-blog`
- "create a new blog post on dLogos about ..."
- "draft a dLogos blog post"
- "publish to dLogos blog"
- User pastes blog content and asks to put it on the blog

Do NOT use when:
- User just wants to edit an existing post — direct them to `/admin → Blog`.
- User is asking how to write a post (advice only, not action).

## Inputs

Ask the user (one batch via `AskUserQuestion`) for:

1. **Title** (required) — the post title. Plain text only, no `<em>` (the title becomes the slug). The user can edit the stored title in admin afterwards to add `<em>...</em>` for the gold-italic accent on the H1.
2. **Source material** (required, one of):
   - A topic / one-line brief → you'll write the full post from scratch
   - Raw notes or a rough draft → you'll restructure into the editorial format
   - Finished HTML body → you'll validate + post as-is
3. **Description** (optional) — 1–2 sentence deck shown under the title and in OG preview. Max 500 chars.
4. **Author name** (optional) — defaults to `Brian — Co-founder, dLogos`. The static authors map currently maps every author name to Brian's avatar.
5. **Cover image URL** (optional) — Supabase Storage public URL (e.g. `https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/blog-images/foo.png`). If absent, og:image falls back to the default dLogos logo.

If the user gave full inputs in their initial message, skip the question and proceed.

## Workflow

### Step 0 — Read the canonical sample

**Always read `references/sample-audience-driven-podcasting.html` first.** It's a complete, allowlist-validated dLogos blog post (`What is audience-driven podcasting?`) and serves as the canonical reference for:

- Structure and depth (BLUF → 8 numbered H2s → section rules → pull-quote → comparison table → proof callout → FAQ)
- Voice (editorial, confident, "we"/"you", evidence-backed)
- Length per section (2–4 sentence paragraphs, 4–8 H2s)
- Exact markup for every reusable pattern (BLUF, num eyebrow, pull-quote, compare-table, proof-callout, FAQ details)
- Paragraph-to-pattern ratio (most of the post is prose; rich blocks are sparing)

Treat it as the gold standard — when writing new posts, match its rhythm and section depth unless the user specifies otherwise. When in doubt about a pattern's exact tag/class structure, copy from the sample.

### Step 1 — Generate or restructure the body HTML

Apply the dLogos editorial format (see **Authoring Format** below; sample shows it in full). Produce raw HTML for the post BODY only.

- **From a topic**: write a complete 800–2000 word post with 4–8 numbered sections, mirroring the sample's shape.
- **From notes/draft**: restructure into the format, preserving the user's voice and arguments. Add a BLUF if missing.
- **From finished HTML**: skip generation. Go to Step 2.

### Step 2 — Validate against the allowlist

Before POSTing, scan the body HTML and reject if it contains:
- Any tag outside: `div, section, aside, p, br, hr, h2, h3, h4, ul, ol, li, strong, em, span, a, code, blockquote, cite, details, summary, img, figcaption`
- Any class outside: `bluf, bluf-label, num, section-rule, pull-quote, pull-quote-cite, compare-table, compare-row, compare-cell, header, label, dlogos, check, cross, proof-callout, proof-label, proof-headline, proof-stats, stat-num, stat-label, proof-link, faq-list, faq-item, faq-answer`
- Any inline `style="..."` attribute
- Any `<script>`, `<style>`, `<iframe>`, `<table>`, `<form>`, `data-*` attributes
- Any `<h2>` without an `id`
- Any `<img>` with a `src` you didn't get from the user — this skill has no upload step, so an inline image is only valid if the user supplied a hosted URL (e.g. a Supabase Storage public URL, same as `cover_image_url`)

If validation fails, fix the body and re-validate. Don't POST invalid HTML — the server will reject with a 400 anyway, but failing client-side keeps the error message tighter.

### Step 3 — POST to the live API

Every call needs the blog agent's API key in an `x-api-key` header (`BLOG_API_KEY`: ask the engineer for it and export it in your shell; it is never committed). Without it the API answers 401. Writes are limited to 20 a minute.

```bash
curl -sX POST https://dlogos.xyz/api/v2/blog/posts \
  -H 'Content-Type: application/json' \
  -H "x-api-key: $BLOG_API_KEY" \
  -d '{
    "title": "<plain-text title, no <em> tags>",
    "content_html": "<the body HTML>",
    "description": "<optional 1–2 sentence deck>",
    "cover_image_url": "<optional public URL>",
    "author_name": "Brian — Co-founder, dLogos",
    "status": "draft",
    "created_by": "agent",
    "meta_title": "<optional, falls back to title>",
    "meta_description": "<optional, falls back to description>"
  }'
```

Use `created_by: "agent"` (the schema allows `"admin"` or `"agent"` — agent flags content created by Claude vs human-authored).

**Default to `status: "draft"`.** Never publish unless the user explicitly says "publish" or "live". Even then, confirm once before flipping.

### Step 4 — Parse the response and return the URL

Success shape:
```json
{
  "success": true,
  "data": {
    "post": {
      "id": "<uuid>",
      "slug": "<kebab-slug>",
      "title": "...",
      "status": "draft",
      ...
    }
  }
}
```

Return to the user:
- **Draft URL**: `https://dlogos.xyz/blog/<slug>` (drafts are viewable by direct link with an amber "Draft" banner)
- **Admin URL**: `https://dlogos.xyz/admin` (Blog tab → edit to add cover image, tweak title to include `<em>` for gold-italic accent, publish)
- **Post ID** (for later API calls — e.g. PUT to rename slug or change status)

Failure shape:
```json
{ "success": false, "error": "Blog HTML contains disallowed content:\n• <tag> is not allowed..." }
```

Read the error carefully, fix the body, retry.

### Step 5 — Offer post-creation actions

After successfully creating the draft, offer:
- **Edit title with gold-italic accent** — PUT to `/api/v2/blog/posts/<id>` with `{title: "Original <em>word</em> title"}`. Slug is now immutable (won't regenerate), so the slug stays clean while the H1 gets the accent. Confirm with the user before doing this.
- **Publish** — only on explicit user request. PUT with `{status: "published"}`.

---

## Authoring Format (dLogos editorial)

Copy this format exactly when writing body HTML from a topic or notes.

### Required structure

1. Open with a `<div class="bluf">` containing a `<span class="bluf-label">In one paragraph</span>` and ONE tight paragraph summarizing the whole post.

   ```html
   <div class="bluf">
     <span class="bluf-label">In one paragraph</span>
     <strong>Topic</strong> is ... It does ... The result: ...
   </div>
   ```

2. **Numbered `<h2>` sections** with inline `<span class="num">` eyebrows. Every h2 needs a kebab-case `id`:

   ```html
   <h2 id="definition"><span class="num">§ 01 / Definition</span>What is X?</h2>
   ```

3. **Body paragraphs**: 2–4 sentences each. Use `<strong>` for emphasis sparingly. `<em>` for italic accents.

4. **Section dividers** between numbered sections:

   ```html
   <hr class="section-rule">
   ```

5. **At most ONE pull-quote** per post:

   ```html
   <blockquote class="pull-quote">
     Quote text here.
     <cite class="pull-quote-cite">— Attribution</cite>
   </blockquote>
   ```

6. **Optional: ONE comparison table** (use sparingly):

   ```html
   <div class="compare-table">
     <div class="compare-row header">
       <div class="compare-cell">Property</div>
       <div class="compare-cell">A</div>
       <div class="compare-cell">B</div>
       <div class="compare-cell">dLogos</div>
     </div>
     <div class="compare-row">
       <div class="compare-cell label">Row label</div>
       <div class="compare-cell"><span class="cross">✕</span> ...</div>
       <div class="compare-cell"><span class="check">✓</span> ...</div>
       <div class="compare-cell dlogos"><span class="check">✓</span> ...</div>
     </div>
   </div>
   ```

7. **Optional: ONE proof callout** (stats block, max 3 stats):

   ```html
   <div class="proof-callout">
     <div class="proof-label">Case study · Month YYYY</div>
     <div class="proof-headline">One sentence framing the proof.</div>
     <div class="proof-stats">
       <div><div class="stat-num">800</div><div class="stat-label">Signatures</div></div>
       <div><div class="stat-num">250K</div><div class="stat-label">Views</div></div>
       <div><div class="stat-num">10%</div><div class="stat-label">Share rate</div></div>
     </div>
     <a href="/case-study-slug" class="proof-link">Read the full case study →</a>
   </div>
   ```

8. **Optional: FAQ list** at the end (3–10 items):

   ```html
   <div class="faq-list">
     <details class="faq-item" open>
       <summary>Question?</summary>
       <div class="faq-answer">Answer paragraph.</div>
     </details>
     <details class="faq-item">
       <summary>Another question?</summary>
       <div class="faq-answer">Answer.</div>
     </details>
   </div>
   ```

9. **Optional: inline image** after any paragraph — only if the user gave you a hosted URL (this skill has no upload step):

   ```html
   <img src="https://.../foo.png" alt="Descriptive alt text">
   <figcaption>Optional caption</figcaption>
   ```

### Voice

- Editorial, confident, structured.
- First-person plural ("we") when speaking from dLogos.
- Second-person ("you") when addressing hosts or fans.
- Specific, evidence-backed claims over generalities.
- No marketing fluff. No "in today's fast-paced world" openers.

### Length

- Target: **800–2000 words**.
- Sections: **4–8 numbered H2s**.

### First-paragraph drop cap

The first paragraph AFTER the BLUF gets a decorative drop cap (CSS handles it). Make it punchy — short, declarative sentences.

### Hard rules

- ❌ NO inline `style="..."` attributes.
- ❌ NO `<script>`, `<style>`, `<iframe>`, `<table>`, `<form>`.
- ❌ NO custom classes outside the allowlist.
- ❌ NO fabricated `<img src="...">` — only use a URL the user actually gave you.
- ❌ NO `data-*` attributes (only those baked into the existing patterns).
- ❌ NO `<em>` in the **submitted title** — the title is slugified literally; `<em>` becomes `lessemgreater` in the URL. (Add `<em>` to the title via admin AFTER creation if you want the gold accent on the H1 — slug stays clean.)
- ✅ EVERY `<h2>` needs an `id`.
- ✅ First paragraph after BLUF is punchy (drop cap).

---

## API Reference

### Endpoint

`POST https://dlogos.xyz/api/v2/blog/posts`

- **Auth**: `x-api-key: $BLOG_API_KEY` (401 without it); writes rate-limited 20/min
- **Content-Type**: `application/json`

### Request body

| Field | Type | Required | Notes |
|---|---|---|---|
| `title` | string (1-200 chars) | ✅ | Plain text. Becomes the slug. |
| `content_html` | string | ✅ (or `content_md`) | Body HTML. Server-validated against allowlist. |
| `content_md` | string | ✅ (or `content_html`) | Markdown alternative; rendered via `marked`. Prefer `content_html` for editorial posts. |
| `description` | string (max 500) | optional | Used as `og:description` + deck. |
| `cover_image_url` | URL | optional | Used as `og:image` + article hero. |
| `category_id` | uuid | optional | Existing `blog_categories.id`. |
| `tag_ids` | uuid[] | optional | Existing `blog_tags.id[]`. |
| `status` | `"draft"` \| `"published"` | optional (default `draft`) | Use `draft` unless user explicitly asks to publish. |
| `author_name` | string (max 100) | optional | Defaults to `dLogos Team`. Use `Brian — Co-founder, dLogos` for now. |
| `meta_title` | string (max 100) | optional | Falls back to title. |
| `meta_description` | string (max 300) | optional | Falls back to description. |
| `created_by` | `"admin"` \| `"agent"` | optional (default `admin`) | Use `"agent"` when Claude is generating. |

### Response (200)

```json
{
  "success": true,
  "data": {
    "post": {
      "id": "uuid",
      "slug": "kebab-slug",
      "title": "...",
      "status": "draft",
      "published_at": "ISO-8601",
      "content_html": "...",
      "category": null | { "id": "...", "name": "...", "slug": "..." },
      ...
    }
  }
}
```

### Response (400 — validation failure)

```json
{
  "success": false,
  "error": "Blog HTML contains disallowed content:\n• <table> is not allowed. Use the comparison-table div pattern instead..."
}
```

The error message lists every issue. Fix the body and retry.

### Slug rename (post-creation)

If the slug ends up bad (rare since we strip `<em>` server-side), rename via:

```bash
curl -sX PUT https://dlogos.xyz/api/v2/blog/posts/<id> \
  -H 'Content-Type: application/json' \
  -H "x-api-key: $BLOG_API_KEY" \
  -d '{"slug":"new-kebab-slug"}'
```

Validated against `/^[a-z0-9]+(?:-[a-z0-9]+)*$/`, uniqueness-checked. Returns 409 on collision.

### Add gold-italic to title after creation

```bash
curl -sX PUT https://dlogos.xyz/api/v2/blog/posts/<id> \
  -H 'Content-Type: application/json' \
  -H "x-api-key: $BLOG_API_KEY" \
  -d '{"title":"Original <em>word</em> title"}'
```

Slug stays clean (no regeneration on PUT). H1 renders the `<em>` with the gold-clipped italic accent.

---

## Example

User says: `/create-dlogos-blog Write a post about why hosts should treat audience signal as a coordination problem, not a content problem.`

Claude:

1. Asks via `AskUserQuestion`: cover image URL? Confirm author = Brian?
2. Writes ~1200 words in the editorial format. Includes BLUF, 5 numbered H2s, one pull-quote, no comparison table, no proof callout, 4-item FAQ.
3. Validates body against the allowlist locally.
4. POSTs with `status: "draft"`, `created_by: "agent"`.
5. Returns:

> **Draft created**: https://dlogos.xyz/blog/hosts-coordination-not-content
> Post ID: `<uuid>` · Status: draft · Word count: ~1200
>
> Edit in admin: https://dlogos.xyz/admin → Blog tab
> Or PUT to add gold-italic to title:
> `curl -X PUT https://dlogos.xyz/api/v2/blog/posts/<uuid> -H "x-api-key: $BLOG_API_KEY" -H 'Content-Type: application/json' -d '{"title":"Hosts: <em>coordination</em>, not content"}'`
>
> Want me to add the `<em>` accent or publish now?
