# dLogos Blog CMS — Design Spec

## Context

dLogos needs a blog system to serve two audiences: (1) fans/listeners discovering the platform, and (2) podcasters considering it — plus SEO/growth content. Content will be created by admins via a WYSIWYG editor in the existing admin panel, and programmatically by the OpenClaw Slack agent. The system must support rich content including images, embeds, and internal dLogos page cards.

## Architecture Decision

**MDX/Markdown stored in Supabase** with a WYSIWYG editor (Tiptap + `tiptap-markdown` extension).

- Content format: Markdown (stored as text in Supabase, easy for agents to generate)
- Editor: Tiptap WYSIWYG that outputs Markdown (rich editing UX, simple storage)
- Rendering: `marked` to convert Markdown to HTML for display
- Images: Supabase Storage (`blog-images` bucket)
- No auth on APIs for now (open access)

### Why not file-based MDX?
Requires git commits for every post — no API for agent integration, no admin CRUD UI.

### Why not external CMS (Sanity/Strapi)?
Adds infrastructure, cost, and split auth. Supabase already handles everything needed.

### Why not Tiptap JSON storage?
Markdown is simpler for agents to generate (plain text vs structured JSON), easier to inspect/debug, and portable.

## Database Schema

### `blog_categories`
| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid | PK, default `gen_random_uuid()` |
| `name` | text | NOT NULL, e.g. "Community", "For Podcasters", "Updates" |
| `slug` | text | NOT NULL, UNIQUE, URL-friendly |
| `sort_order` | integer | Default 0, for display ordering |
| `created_at` | timestamptz | Default `now()` |

### `blog_tags`
| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid | PK, default `gen_random_uuid()` |
| `name` | text | NOT NULL, UNIQUE |
| `slug` | text | NOT NULL, UNIQUE |
| `created_at` | timestamptz | Default `now()` |

### `blog_posts`
| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid | PK, default `gen_random_uuid()` |
| `slug` | text | NOT NULL, UNIQUE, auto-generated from title |
| `title` | text | NOT NULL |
| `description` | text | Excerpt / SEO description |
| `content_md` | text | Markdown source (source of truth) |
| `content_html` | text | Pre-rendered HTML (generated on save) |
| `cover_image_url` | text | Hero/OG image URL |
| `category_id` | uuid | FK to `blog_categories`, nullable |
| `status` | text | CHECK (`draft`, `published`, `archived`), default `draft` |
| `author_name` | text | Free text (e.g. "dLogos Team", "OpenClaw Agent") |
| `published_at` | timestamptz | Set when status changes to `published` |
| `meta_title` | text | SEO override title |
| `meta_description` | text | SEO override description |
| `created_by` | text | `admin` or `agent` — tracks content origin |
| `created_at` | timestamptz | Default `now()` |
| `updated_at` | timestamptz | Default `now()`, updated via trigger |

### `blog_post_tags`
| Column | Type | Notes |
|--------|------|-------|
| `post_id` | uuid | FK to `blog_posts`, ON DELETE CASCADE |
| `tag_id` | uuid | FK to `blog_tags`, ON DELETE CASCADE |
| PK | composite | (`post_id`, `tag_id`) |

### Indexes
- `blog_posts(slug)` — UNIQUE
- `blog_posts(status, published_at DESC)` — for listing published posts
- `blog_posts(category_id)` — for filtering by category

### RLS
Disabled for now (open access). Can be added later when auth requirements solidify.

### Supabase Storage
- Bucket: `blog-images` (public)
- Path pattern: `blog/{post_id}/{filename}`
- Public URL: `{SUPABASE_URL}/storage/v1/object/public/blog-images/blog/{post_id}/{filename}`

## API Routes

All under `pages/api/v2/blog/`. Using `withPublicReadApi` for all routes (open access for now). Zod validation on all inputs.

### `posts/index.ts` — GET, POST

**GET** — List posts with filtering/pagination
- Query params: `status`, `category_id`, `tag_id`, `page`, `per_page`, `sort` (`newest`, `oldest`)
- Returns: `{ posts: BlogPost[], pagination: { total, page, per_page, total_pages } }`
- Only returns `published` posts by default; `status=draft` or `status=all` for admin views

**POST** — Create a new post
- Body: `{ title, content_md, description?, cover_image_url?, category_id?, tag_ids?, status?, author_name?, meta_title?, meta_description?, created_by? }`
- Auto-generates `slug` from `title` (using `slugify`, with collision handling by appending `-2`, `-3`, etc.)
- Auto-generates `content_html` from `content_md` using `marked`
- If `status === "published"`, sets `published_at` to now
- Returns: created post object

### `posts/[id].ts` — GET, PUT, DELETE

**GET** — Single post by ID

**PUT** — Update post fields. Re-generates `content_html` if `content_md` changes. If status changes to `published` and `published_at` is null, sets it.

**DELETE** — Soft delete (set status to `archived`) or hard delete

### `posts/by-slug/[slug].ts` — GET

Public endpoint for the frontend blog pages to fetch by slug.

### `categories/index.ts` — GET, POST

**GET** — List all categories (sorted by `sort_order`)
**POST** — Create category `{ name }`, auto-generates slug

### `tags/index.ts` — GET, POST

**GET** — List all tags
**POST** — Create tag `{ name }`, auto-generates slug

### `upload.ts` — POST

Accepts multipart form data with an image file. Uploads to `blog-images` bucket in Supabase Storage. Returns `{ url: "public URL" }`.

## Zod Schemas

File: `schemas/blog.ts`

```typescript
import { z } from "zod";

export const CreateBlogPostSchema = z.object({
  title: z.string().min(1).max(200),
  content_md: z.string().min(1),
  description: z.string().max(500).optional(),
  cover_image_url: z.string().url().optional(),
  category_id: z.string().uuid().optional(),
  tag_ids: z.array(z.string().uuid()).optional(),
  status: z.enum(["draft", "published"]).default("draft"),
  author_name: z.string().max(100).optional(),
  meta_title: z.string().max(100).optional(),
  meta_description: z.string().max(300).optional(),
  created_by: z.enum(["admin", "agent"]).default("admin"),
});

export const UpdateBlogPostSchema = CreateBlogPostSchema.partial();

export const BlogPostsQuerySchema = z.object({
  status: z.enum(["draft", "published", "archived", "all"]).default("published"),
  category_id: z.string().uuid().optional(),
  tag_id: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().default(1),
  per_page: z.coerce.number().int().positive().max(50).default(10),
  sort: z.enum(["newest", "oldest"]).default("newest"),
});
```

## Public Blog Pages

### `/blog` — Blog Index

File: `pages/blog/index.tsx`

- Uses `getServerSideProps` since content is database-driven
- Fetches published posts from Supabase directly (server-side)
- Card layout: title, description, cover image, category badge, date, author
- Pagination (6 posts per page)
- Category filter tabs at top
- Tag filter as pills/chips
- SEO: `<head>` with title, description, canonical URL
- Styled with dLogos design system (dark theme, Tailwind)

### `/blog/[slug]` — Blog Post

File: `pages/blog/[slug].tsx`

- `getServerSideProps` fetches post by slug
- Renders `content_html` via `dangerouslySetInnerHTML` (HTML pre-generated on save)
- Cover image with purple gradient border (matching podcast artwork pattern)
- Author name, date, category badge, tags
- Social sharing (Twitter/X, LinkedIn)
- Related posts section (same category, most recent 3)
- SEO: full Open Graph + Twitter Card meta tags
- Internal dLogos embed cards (see below)

### Internal dLogos Link Embeds

When Markdown contains a dLogos URL, the renderer detects it and renders a rich card:

- **Podcast URL** (`/podcasts/[slug]`): Card with podcast artwork (purple gradient border), name, description, nomination count
- **Guest URL** (`/podcasts/[slug]/guests/[handle]`): Card with speaker avatar (gold ring), name, vote count
- **Topic URL**: Card with topic text, vote count

Implementation: Custom `marked` renderer extension that detects dLogos URLs in `<a>` tags and replaces them with card components. Pre-process during `content_html` generation: parse Markdown, find dLogos URLs, fetch their OG data, and inject card HTML inline.

## Admin UI

### Blog Tab in `/admin`

New tab "Blog" added to the existing admin page tab bar (alongside Metrics, Podcasts, Profiles, etc.).

#### Post List View
- Table: title, status (badge), category, author, date, actions (edit/delete)
- Search by title
- Filter by status (all/draft/published/archived)
- "New Post" button opens editor
- Uses SWR to fetch from `/api/v2/blog/posts?status=all`

#### Post Editor
Opens as a full-width section (replaces the list view) or as a slide-over panel.

**Layout:**
- Top: Title input (large text)
- Main: Tiptap WYSIWYG editor with toolbar
- Sidebar/bottom: metadata fields

**Tiptap Editor Config:**
- Extensions: StarterKit, Link, Image (with upload), Placeholder, Markdown
- Toolbar: Headings (H1-H3), Bold, Italic, Strikethrough, Link, Blockquote, Bullet List, Ordered List, Code Block, Image Upload, YouTube Embed, Twitter/X Embed, dLogos Internal Link
- Image upload: drag-drop or toolbar button -> uploads to Supabase Storage -> inserts Markdown image
- Embeds: paste YouTube/Twitter URL -> converts to embed syntax
- dLogos internal links: paste dLogos URL -> inserts as special embed marker (e.g. `:::dlogos-embed{url="/podcasts/lex-fridman"}:::`)

**Metadata Sidebar:**
- Category: select dropdown (with "Create new" option)
- Tags: multi-select with autocomplete (with "Create new" option)
- Cover image: upload button with preview
- SEO section (collapsible): meta title, meta description
- Author name: text input, default "dLogos Team"
- Status indicator

**Actions:**
- "Save Draft" — saves with `status: draft`
- "Publish" — saves with `status: published`, sets `published_at`
- "Unpublish" — moves back to draft
- "Delete" — confirmation dialog, then archives

#### Categories & Tags Management
Simple list with inline add/edit/delete. Accessible from the Blog tab as a sub-section or settings gear icon.

## Agent Integration

The OpenClaw Slack agent creates blog posts by POSTing to `/api/v2/blog/posts`:

```json
{
  "title": "Top 5 Most Nominated Guests This Week",
  "content_md": "# Weekly Roundup\n\nHere are this week's...",
  "description": "Weekly roundup of the most nominated podcast guests",
  "status": "draft",
  "author_name": "OpenClaw Agent",
  "created_by": "agent",
  "category_id": "uuid-of-updates-category"
}
```

- `status` is configurable: `"draft"` for human review, `"published"` for auto-publish
- Agent can also call PUT to update existing posts
- No auth required (open APIs for now)

## Dependencies to Add

```
@tiptap/react
@tiptap/starter-kit
@tiptap/extension-link
@tiptap/extension-image
@tiptap/extension-placeholder
tiptap-markdown (community extension for MD output)
marked (for server-side MD to HTML)
slugify (for slug generation)
```

## File Structure

```
pages/
  blog/
    index.tsx              # Public blog listing
    [slug].tsx             # Public blog post
  api/v2/blog/
    posts/
      index.ts             # GET list, POST create
      [id].ts              # GET, PUT, DELETE single post
      by-slug/
        [slug].ts          # GET by slug (public)
    categories/
      index.ts             # GET, POST
    tags/
      index.ts             # GET, POST
    upload.ts              # POST image upload
components/
  blog/
    BlogPostCard.tsx        # Card for listing page
    BlogPostContent.tsx     # Rendered post content with embed support
    BlogCategoryFilter.tsx  # Category tabs/pills
    BlogTagFilter.tsx       # Tag pills
    DLogosEmbedCard.tsx     # Rich card for internal dLogos links
  admin/
    BlogAdminSection.tsx    # Main blog admin tab content
    BlogPostEditor.tsx      # Tiptap editor + metadata form
    BlogPostList.tsx        # Admin post list table
    BlogCategoryManager.tsx # Category CRUD
    BlogTagManager.tsx      # Tag CRUD
schemas/
  blog.ts                  # Zod schemas
hooks/
  useBlogPosts.ts           # SWR hook for blog posts
  useBlogCategories.ts      # SWR hook for categories
  useBlogTags.ts            # SWR hook for tags
interfaces/
  blog.ts                  # TypeScript interfaces
supabase/
  migrations/
    20260402000001_create_blog_tables.sql
```

## Verification Plan

1. **Database**: Run migration, verify tables created with correct columns and constraints
2. **API CRUD**: Use curl to create, read, update, delete posts via API. Verify slug generation, HTML generation, status transitions
3. **Image upload**: Upload image via API, verify it appears in Supabase Storage and URL is accessible
4. **Admin UI**: Create a post via admin editor, verify Markdown stored correctly, preview renders properly
5. **Public pages**: Navigate to `/blog` and `/blog/[slug]`, verify posts display with correct styling, SEO tags, social sharing
6. **Agent flow**: POST a Markdown post via curl simulating agent, verify it appears in admin and (if published) on public blog
7. **Internal embeds**: Add a dLogos URL in post content, verify it renders as a rich card on the public page
8. **Categories/Tags**: Create categories and tags, assign to posts, verify filtering works on listing page
