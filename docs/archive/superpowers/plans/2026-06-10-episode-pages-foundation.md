# Episode Pages Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship canonical episode pages for every episode of connected shows — persisted episodes, playback with `?t=` deep links, 5-star ratings + reviews, watchlist/favorites, timestamped comments, fan-profile sections, and SEO — per the approved spec `docs/superpowers/specs/2026-06-10-canonical-episode-pages-design.md`.

**Architecture:** One new migration adds `episodes` + three fan-primitive tables. RSS parsing is extracted from the existing `episodes-rss` endpoint into a pure lib, reused by a `syncPodcastEpisodes` upserter that runs lazily from SSR and from an admin endpoint. The page is SSR (`getServerSideProps`) at `/podcasts/[slug]/episodes/[episodeSlug]`, composed from `components/episode/*` using the v3 design system. APIs follow the exact `topics/[id]/comments.ts` security pattern. The AI pipeline (transcripts, takeaways, fact-checks, entities) is **Plan 2** — this plan creates none of those tables.

**Tech Stack:** Next.js Pages Router + TypeScript, Supabase (service-role writes, RLS public reads), SWR, TailwindCSS + `@/components/v3`, Zod, Jest (`next/jest`).

**Execution notes (house rules):**
- Work in a worktree off latest develop: `git fetch origin && git worktree add .claude/worktrees/episode-pages-foundation -b feature/episode-pages-foundation origin/develop`. Run ALL jest/tsc commands from inside the worktree (`cd` there first — phantom "Invalid hook call" failures occur otherwise).
- Migrations are applied by CI/CD on merge — never run DDL against prod/staging manually. Verify the migration timestamp is unique among `supabase/migrations/` (collision breaks Supabase Preview).
- Do NOT push. PRs target `develop`.
- Skip `npx tsc --noEmit` between tasks; run it once in the final task.

---

## File Structure

```
supabase/migrations/20260610100000_create_episode_tables.sql   (new — schema)
lib/episodes/slug.ts                 (new — slug generation, pure)
lib/episodes/time.ts                 (new — ?t= parsing + ms formatting, pure)
lib/episodes/rssParser.ts            (new — pure RSS/Atom→RssEpisode[], extracted from episodes-rss.ts)
lib/episodes/feedSync.ts             (new — fetch feed + upsert episodes)
lib/episodes/loadEpisodePage.ts      (new — SSR data loader w/ lazy sync)
pages/api/v2/podcasts/[id]/episodes-sync.ts   (new — admin manual sync)
pages/api/v2/podcasts/[id]/episodes-rss.ts    (modify — read from table first)
pages/api/v2/episodes/[id]/rating.ts          (new — GET aggregate+reviews, POST upsert own)
pages/api/v2/episodes/[id]/saves.ts           (new — GET own state, POST add, DELETE remove)
pages/api/v2/episodes/[id]/comments.ts        (new — GET list, POST create)
pages/api/v2/profiles/[id]/episode-activity.ts (new — favorites + reviews for profile page)
pages/podcasts/[slug]/episodes/[episodeSlug].tsx (new — the page)
pages/api/sitemap-episodes.xml.ts    (new) + edits to pages/api/sitemap.xml.ts, next.config.js
components/episode/playerContext.tsx (new — seekTo context)
components/episode/EpisodeAudioPlayer.tsx (new)
components/episode/EpisodeHero.tsx   (new)
components/episode/EpisodeRightRail.tsx (new — rate/save/share rail)
components/episode/RateThisEpisode.tsx (new — stars + review + post-rating share)
components/episode/SaveButtons.tsx   (new — watchlist + favorite toggles)
components/episode/EpisodeReviewsSection.tsx (new)
components/episode/EpisodeCommentsSection.tsx (new — timestamped comments)
components/profile/EpisodeActivitySections.tsx (new) + edit components/profile/FanProfileView.tsx
hooks/useEpisodeRatings.ts, hooks/useEpisodeSaves.ts, hooks/useEpisodeComments.ts (new)
interfaces/episode.ts                (new — shared types)
__tests__/lib/episodes/*.test.ts     (new — unit tests)
```

Reference files to read before starting (patterns to mirror, do not diverge):
- `pages/api/v2/topics/[id]/comments.ts` — API security/auth/zod pattern
- `pages/api/v2/podcasts/[id]/episodes-rss.ts` — current RSS parsing (source for extraction)
- `pages/podcasts/[slug]/index.tsx` — SSR page pattern, cache headers, `JsonLdScript`
- `supabase/migrations/20260107000000_create_campaigns_tables.sql` — migration conventions
- `components/v3/index.ts` — `GlassCard`, `V3SectionHeader`, `PodcastGradientBorder`

---

### Task 1: Schema migration

**Files:**
- Create: `supabase/migrations/20260610100000_create_episode_tables.sql`

- [ ] **Step 1: Confirm the timestamp is unique and latest**

Run: `ls supabase/migrations/ | sort | tail -3`
Expected: the newest existing file has a timestamp earlier than `20260610100000`. If not, bump ours to a later unique value.

- [ ] **Step 2: Write the migration**

```sql
-- Canonical episodes synced from podcast RSS feeds, plus fan primitives
-- (saves, ratings, comments). AI-pipeline tables land in a later migration.

CREATE TABLE IF NOT EXISTS public.episodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  guid text NOT NULL,
  slug text NOT NULL,
  title text NOT NULL,
  description text,
  date_published timestamptz,
  duration_seconds integer,
  audio_url text,
  episode_url text,
  image_url text,
  youtube_url text,
  transcript_status text NOT NULL DEFAULT 'none'
    CHECK (transcript_status IN ('none','queued','ready','failed')),
  transcript_source text
    CHECK (transcript_source IN ('rss','youtube','asr')),
  campaign_guest_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (podcast_id, guid),
  UNIQUE (podcast_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_episodes_podcast_published
  ON public.episodes USING btree (podcast_id, date_published DESC);

CREATE TRIGGER update_episodes_updated_at
  BEFORE UPDATE ON public.episodes
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.episode_saves (
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('watchlist','favorite')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (profile_id, episode_id, kind)
);

CREATE INDEX IF NOT EXISTS idx_episode_saves_profile
  ON public.episode_saves USING btree (profile_id, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_episode_saves_episode
  ON public.episode_saves USING btree (episode_id, kind);

CREATE TABLE IF NOT EXISTS public.episode_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  review text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (episode_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_episode_ratings_episode
  ON public.episode_ratings USING btree (episode_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_episode_ratings_profile
  ON public.episode_ratings USING btree (profile_id, created_at DESC);

CREATE TRIGGER update_episode_ratings_updated_at
  BEFORE UPDATE ON public.episode_ratings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.episode_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_comment_id uuid REFERENCES public.episode_comments(id) ON DELETE CASCADE,
  content text NOT NULL,
  timestamp_ms integer,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_episode_comments_episode
  ON public.episode_comments USING btree (episode_id, created_at DESC);

ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS episode_auto_process boolean NOT NULL DEFAULT false;
ALTER TABLE public.podcasts
  ADD COLUMN IF NOT EXISTS last_episodes_synced_at timestamptz;

-- RLS: public reads; all writes go through API routes using the service-role
-- client (bypasses RLS). Watchlist saves are private to the owner, so anon
-- SELECT only exposes favorites.
ALTER TABLE public.episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_saves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "episodes_public_read" ON public.episodes
  FOR SELECT USING (true);
CREATE POLICY "episode_saves_favorites_public_read" ON public.episode_saves
  FOR SELECT USING (kind = 'favorite');
CREATE POLICY "episode_ratings_public_read" ON public.episode_ratings
  FOR SELECT USING (true);
CREATE POLICY "episode_comments_public_read" ON public.episode_comments
  FOR SELECT USING (true);
```

- [ ] **Step 3: Sanity-check the SQL references**

Run: `grep -l "update_updated_at_column" supabase/migrations/*.sql | head -1`
Expected: at least one file — confirms the trigger function already exists in the schema (it does; `20260107000000_create_campaigns_tables.sql` uses it).

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20260610100000_create_episode_tables.sql
git commit -m "feat(episodes): schema for episodes, saves, ratings, comments"
```

---

### Task 2: Slug + time utilities (pure, TDD)

**Files:**
- Create: `lib/episodes/slug.ts`, `lib/episodes/time.ts`
- Test: `__tests__/lib/episodes/slug.test.ts`, `__tests__/lib/episodes/time.test.ts`

- [ ] **Step 1: Write failing tests**

`__tests__/lib/episodes/slug.test.ts`:
```typescript
import { slugifyEpisodeTitle, generateEpisodeSlug } from "@/lib/episodes/slug";

describe("slugifyEpisodeTitle", () => {
  it("lowercases, strips punctuation, hyphenates", () => {
    expect(slugifyEpisodeTitle("Dario Amodei: AI & the Future!")).toBe(
      "dario-amodei-ai-the-future"
    );
  });
  it("strips diacritics", () => {
    expect(slugifyEpisodeTitle("Café Münster")).toBe("cafe-munster");
  });
  it("truncates to 80 chars without trailing hyphen", () => {
    const slug = slugifyEpisodeTitle("a".repeat(60) + " " + "b".repeat(60));
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith("-")).toBe(false);
  });
  it("falls back to 'episode' for empty/symbol-only titles", () => {
    expect(slugifyEpisodeTitle("!!!")).toBe("episode");
  });
});

describe("generateEpisodeSlug", () => {
  it("returns base when unused", () => {
    expect(generateEpisodeSlug("My Show", new Set())).toBe("my-show");
  });
  it("appends -2, -3 on collision", () => {
    const existing = new Set(["my-show", "my-show-2"]);
    expect(generateEpisodeSlug("My Show", existing)).toBe("my-show-3");
  });
});
```

`__tests__/lib/episodes/time.test.ts`:
```typescript
import { parseTimeParam, formatMs } from "@/lib/episodes/time";

describe("parseTimeParam", () => {
  it("parses plain seconds", () => expect(parseTimeParam("5025")).toBe(5025));
  it("parses 1h24m30s", () => expect(parseTimeParam("1h24m30s")).toBe(5070));
  it("parses 90m", () => expect(parseTimeParam("90m")).toBe(5400));
  it("parses 45s", () => expect(parseTimeParam("45s")).toBe(45));
  it("rejects garbage", () => expect(parseTimeParam("abc")).toBeNull());
  it("rejects undefined", () => expect(parseTimeParam(undefined)).toBeNull());
});

describe("formatMs", () => {
  it("formats under an hour as m:ss", () => expect(formatMs(83_000)).toBe("1:23"));
  it("formats over an hour as h:mm:ss", () =>
    expect(formatMs(5_070_000)).toBe("1:24:30"));
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run (from the worktree): `npm test -- __tests__/lib/episodes/`
Expected: FAIL — cannot find module `@/lib/episodes/slug`.

- [ ] **Step 3: Implement**

`lib/episodes/slug.ts`:
```typescript
const MAX_SLUG_LEN = 80;

export function slugifyEpisodeTitle(title: string): string {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LEN)
    .replace(/-+$/g, "");
  return base || "episode";
}

export function generateEpisodeSlug(
  title: string,
  existingSlugs: Set<string>
): string {
  const base = slugifyEpisodeTitle(title);
  if (!existingSlugs.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}-${i}`;
    if (!existingSlugs.has(candidate)) return candidate;
  }
  // 1000 same-title episodes on one podcast: practically unreachable.
  return `${base}-${existingSlugs.size + 1}`;
}
```

`lib/episodes/time.ts`:
```typescript
/** Parses ?t= values: plain seconds ("5025") or compound ("1h24m30s"). */
export function parseTimeParam(value: string | undefined | null): number | null {
  if (!value) return null;
  if (/^\d+$/.test(value)) return parseInt(value, 10);
  const match = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!match || (!match[1] && !match[2] && !match[3])) return null;
  const [, h, m, s] = match;
  return (parseInt(h || "0", 10) * 3600 +
    parseInt(m || "0", 10) * 60 +
    parseInt(s || "0", 10));
}

export function formatMs(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- __tests__/lib/episodes/`
Expected: PASS (10 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/episodes/slug.ts lib/episodes/time.ts __tests__/lib/episodes/
git commit -m "feat(episodes): slug generation and t-param utilities"
```

---

### Task 3: Extract pure RSS parser from episodes-rss endpoint

**Files:**
- Create: `lib/episodes/rssParser.ts`
- Modify: `pages/api/v2/podcasts/[id]/episodes-rss.ts` (delete the moved functions, import from lib)
- Test: `__tests__/lib/episodes/rssParser.test.ts`

The endpoint currently owns `stripCdata`, `cleanText`, `parseDuration`, `parseRssItem`, and the parse half of `fetchAndParseEpisodes`. Move ALL parsing into a pure function; the endpoint keeps only fetch + cache + pagination.

- [ ] **Step 1: Write failing test with an inline fixture**

`__tests__/lib/episodes/rssParser.test.ts`:
```typescript
import { parseRssFeed } from "@/lib/episodes/rssParser";

const RSS_FIXTURE = `<?xml version="1.0"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
<channel>
  <title>Test Pod</title>
  <itunes:image href="https://img.example/channel.jpg"/>
  <item>
    <guid>ep-guid-1</guid>
    <title><![CDATA[Episode One: The & Test]]></title>
    <description><![CDATA[<p>Hello <b>world</b></p>]]></description>
    <pubDate>Tue, 02 Jun 2026 10:00:00 GMT</pubDate>
    <itunes:duration>1:02:03</itunes:duration>
    <enclosure url="https://audio.example/1.mp3" type="audio/mpeg"/>
    <link>https://show.example/1</link>
  </item>
  <item>
    <guid>ep-guid-2</guid>
    <title>Episode Two</title>
    <pubDate>Wed, 03 Jun 2026 10:00:00 GMT</pubDate>
    <itunes:duration>1800</itunes:duration>
  </item>
</channel>
</rss>`;

describe("parseRssFeed", () => {
  it("parses items newest-first with cleaned fields", () => {
    const episodes = parseRssFeed(RSS_FIXTURE);
    expect(episodes).toHaveLength(2);
    expect(episodes[0].guid).toBe("ep-guid-2"); // newest first
    expect(episodes[1].title).toBe("Episode One: The & Test");
    expect(episodes[1].description).toBe("Hello world");
    expect(episodes[1].duration).toBe(3723);
    expect(episodes[1].audio_url).toBe("https://audio.example/1.mp3");
    expect(episodes[1].image_url).toBe("https://img.example/channel.jpg");
  });
  it("throws on non-feed XML", () => {
    expect(() => parseRssFeed("<html></html>")).toThrow();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- __tests__/lib/episodes/rssParser.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Create the lib by moving code**

`lib/episodes/rssParser.ts` — move `stripCdata`, `cleanText`, `parseDuration`, `parseRssItem` verbatim from `pages/api/v2/podcasts/[id]/episodes-rss.ts` (lines ~21–124), then add the pure entry point (this is the parse half of the old `fetchAndParseEpisodes`, lines ~159–206, without fetch/cache):

```typescript
import { parse } from "node-html-parser";
import type { RssEpisode } from "@/interfaces/podcast";

// ... stripCdata, cleanText, parseDuration, parseRssItem moved here verbatim ...

export function parseRssFeed(rssContent: string): RssEpisode[] {
  const root = parse(rssContent, {
    lowerCaseTagName: false,
    parseNoneClosedTags: true,
  });

  let channel = root.querySelector("channel");
  const isAtom = !channel;
  if (isAtom) channel = root.querySelector("feed");
  if (!channel) throw new Error("Invalid RSS/Atom feed format");

  const channelImageUrl =
    channel.querySelector("itunes\\:image")?.getAttribute("href") ||
    channel.querySelector("image url")?.text?.trim() ||
    channel.querySelector("image")?.querySelector("url")?.text?.trim() ||
    "";

  const itemTag = isAtom ? "entry" : "item";
  const episodes: RssEpisode[] = [];
  for (const item of channel.querySelectorAll(itemTag)) {
    const episode = parseRssItem(item, channelImageUrl);
    if (episode) episodes.push(episode);
  }

  episodes.sort((a, b) => {
    if (!a.date_published && !b.date_published) return 0;
    if (!a.date_published) return 1;
    if (!b.date_published) return -1;
    return new Date(b.date_published).getTime() - new Date(a.date_published).getTime();
  });
  return episodes;
}
```

- [ ] **Step 4: Rewire the endpoint**

In `pages/api/v2/podcasts/[id]/episodes-rss.ts`: delete the moved functions; `import { parseRssFeed } from "@/lib/episodes/rssParser";`; inside `fetchAndParseEpisodes`, replace everything from `const root = parse(...)` through the sort with `const episodes = parseRssFeed(rssContent);`. Keep the in-memory cache and fetch/timeout logic unchanged.

- [ ] **Step 5: Run tests**

Run: `npm test -- __tests__/lib/episodes/rssParser.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/episodes/rssParser.ts "pages/api/v2/podcasts/[id]/episodes-rss.ts" __tests__/lib/episodes/rssParser.test.ts
git commit -m "refactor(episodes): extract pure RSS parser from episodes-rss endpoint"
```

---

### Task 4: Feed sync (upsert episodes)

**Files:**
- Create: `lib/episodes/feedSync.ts`, `interfaces/episode.ts`
- Test: `__tests__/lib/episodes/feedSync.test.ts`

- [ ] **Step 1: Define shared types**

`interfaces/episode.ts`:
```typescript
export interface Episode {
  id: string;
  podcast_id: string;
  guid: string;
  slug: string;
  title: string;
  description: string | null;
  date_published: string | null;
  duration_seconds: number | null;
  audio_url: string | null;
  episode_url: string | null;
  image_url: string | null;
  youtube_url: string | null;
  transcript_status: "none" | "queued" | "ready" | "failed";
  campaign_guest_profile_id: string | null;
}

export interface EpisodeRatingSummary {
  average: number | null;
  count: number;
}

export interface EpisodeReview {
  id: string;
  stars: number;
  review: string | null;
  created_at: string;
  author: { id: string; name: string | null; username: string | null; image_url: string | null };
}

export interface EpisodeComment {
  id: string;
  content: string;
  timestamp_ms: number | null;
  parent_comment_id: string | null;
  created_at: string;
  author: { id: string; name: string | null; username: string | null; image_url: string | null };
}
```

(If `profiles` display columns differ — check `interfaces/` for the existing profile shape and reuse it for `author` — the three fields above exist on `profiles` as `name`/`username`/`image_url`; verify with `grep -n "username" interfaces/*.ts` and adjust the select strings in later tasks to match.)

- [ ] **Step 2: Write failing test**

`__tests__/lib/episodes/feedSync.test.ts`:
```typescript
import { syncPodcastEpisodes } from "@/lib/episodes/feedSync";

// Minimal fake of the supabase-js fluent API used by feedSync.
function makeFakeSupabase(existingRows: Array<{ guid: string; slug: string }>) {
  const upserted: any[] = [];
  const updates: any[] = [];
  const fake = {
    upserted,
    updates,
    from(table: string) {
      return {
        select: () => ({
          eq: () => Promise.resolve({ data: existingRows, error: null }),
        }),
        upsert: (rows: any[], _opts: any) => {
          upserted.push(...rows);
          return Promise.resolve({ data: rows, error: null });
        },
        update: (patch: any) => ({
          eq: () => {
            updates.push({ table, patch });
            return Promise.resolve({ data: null, error: null });
          },
        }),
      };
    },
  };
  return fake as any;
}

const FEED = `<?xml version="1.0"?>
<rss version="2.0"><channel><title>P</title>
<item><guid>g1</guid><title>Hello World</title>
<pubDate>Tue, 02 Jun 2026 10:00:00 GMT</pubDate>
<enclosure url="https://a/1.mp3" type="audio/mpeg"/></item>
</channel></rss>`;

beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: () => Promise.resolve(FEED),
  }) as any;
});

describe("syncPodcastEpisodes", () => {
  it("upserts parsed episodes with generated slugs", async () => {
    const supabase = makeFakeSupabase([]);
    const result = await syncPodcastEpisodes(supabase, {
      id: "pod-1",
      feed_url: "https://feed.example/rss",
    });
    expect(result.synced).toBe(1);
    expect(supabase.upserted[0]).toMatchObject({
      podcast_id: "pod-1",
      guid: "g1",
      slug: "hello-world",
      title: "Hello World",
      audio_url: "https://a/1.mp3",
    });
  });

  it("keeps the existing slug for known guids", async () => {
    const supabase = makeFakeSupabase([{ guid: "g1", slug: "kept-slug" }]);
    await syncPodcastEpisodes(supabase, { id: "pod-1", feed_url: "https://f" });
    expect(supabase.upserted[0].slug).toBe("kept-slug");
  });

  it("stamps last_episodes_synced_at on the podcast", async () => {
    const supabase = makeFakeSupabase([]);
    await syncPodcastEpisodes(supabase, { id: "pod-1", feed_url: "https://f" });
    expect(supabase.updates).toContainEqual(
      expect.objectContaining({ table: "podcasts" })
    );
  });
});
```

- [ ] **Step 3: Run to verify failure**

Run: `npm test -- __tests__/lib/episodes/feedSync.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement**

`lib/episodes/feedSync.ts`:
```typescript
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseRssFeed } from "./rssParser";
import { generateEpisodeSlug } from "./slug";

const FETCH_TIMEOUT_MS = 10_000;

interface SyncTarget {
  id: string;
  feed_url: string;
}

/**
 * Fetches a podcast's RSS feed and upserts every item into `episodes`.
 * Existing rows (matched on guid) keep their slug; metadata refreshes.
 * Idempotent — safe to call from SSR, admin, or (later) the worker.
 */
export async function syncPodcastEpisodes(
  supabase: SupabaseClient,
  podcast: SyncTarget
): Promise<{ synced: number }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const response = await fetch(podcast.feed_url, {
    headers: {
      "User-Agent": "dLogos-RSS-Parser/1.0",
      Accept: "application/rss+xml, application/xml, text/xml, application/atom+xml",
    },
    signal: controller.signal,
  });
  clearTimeout(timeoutId);
  if (!response.ok) {
    throw new Error(`Feed fetch failed: ${response.status}`);
  }

  const parsed = parseRssFeed(await response.text()).filter((e) => e.guid);

  const { data: existing, error: existingError } = await supabase
    .from("episodes")
    .select("guid, slug")
    .eq("podcast_id", podcast.id);
  if (existingError) throw existingError;

  const slugByGuid = new Map((existing ?? []).map((r) => [r.guid, r.slug]));
  const usedSlugs = new Set((existing ?? []).map((r) => r.slug));

  const rows = parsed.map((e) => {
    let slug = slugByGuid.get(e.guid);
    if (!slug) {
      slug = generateEpisodeSlug(e.title, usedSlugs);
      usedSlugs.add(slug);
    }
    return {
      podcast_id: podcast.id,
      guid: e.guid,
      slug,
      title: e.title,
      description: e.description ?? null,
      date_published: e.date_published ?? null,
      duration_seconds: e.duration ?? null,
      audio_url: e.audio_url ?? null,
      episode_url: e.episode_url ?? null,
      image_url: e.image_url ?? null,
    };
  });

  if (rows.length > 0) {
    const { error: upsertError } = await supabase
      .from("episodes")
      .upsert(rows, { onConflict: "podcast_id,guid" });
    if (upsertError) throw upsertError;
  }

  await supabase
    .from("podcasts")
    .update({ last_episodes_synced_at: new Date().toISOString() })
    .eq("id", podcast.id);

  return { synced: rows.length };
}
```

- [ ] **Step 5: Run tests**

Run: `npm test -- __tests__/lib/episodes/feedSync.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add lib/episodes/feedSync.ts interfaces/episode.ts __tests__/lib/episodes/feedSync.test.ts
git commit -m "feat(episodes): feed sync upserts episodes from RSS"
```

---

### Task 5: Admin sync endpoint

**Files:**
- Create: `pages/api/v2/podcasts/[id]/episodes-sync.ts`

- [ ] **Step 1: Implement the endpoint**

Mirror the admin gate from `pages/api/v2/admin/seed-page/episode-breakdown.ts` (lines 133–155):

```typescript
import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import {
  createBackendServiceRoleClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { isDLogosEmail } from "@/utils/utils";
import { syncPodcastEpisodes } from "@/lib/episodes/feedSync";
import { ApiResponse } from "@/types/api";

const QuerySchema = z.object({ id: z.string().uuid("Invalid podcast ID") });

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabaseUser = await getBackendSupabaseUser(req);
  if (!supabaseUser?.email || !isDLogosEmail(supabaseUser.email)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res.status(400).json(errorResponse("Invalid podcast ID"));
  }

  const supabase = createBackendServiceRoleClient();
  const { data: podcast, error } = await supabase
    .from("podcasts")
    .select("id, feed_url")
    .eq("id", queryResult.data.id)
    .single();
  if (error || !podcast) {
    return res.status(404).json(errorResponse("Podcast not found"));
  }
  if (!podcast.feed_url) {
    return res.status(400).json(errorResponse("Podcast has no feed_url"));
  }

  try {
    const result = await syncPodcastEpisodes(supabase, podcast);
    return res.status(200).json(successResponse(result));
  } catch (e) {
    console.error("[episodes-sync] failed:", e);
    return res.status(500).json(errorResponse("Episode sync failed"));
  }
}
```

Note: if `createBackendServiceRoleClient` takes arguments in this codebase, match the call shape used in `pages/api/v2/topics/[id]/comments.ts`.

- [ ] **Step 2: Verify it compiles**

Run: `npx eslint "pages/api/v2/podcasts/[id]/episodes-sync.ts" --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to .`
Expected: no errors (use this eslint invocation in worktrees — plain `npx eslint` fails with a duplicate storybook plugin).

- [ ] **Step 3: Commit**

```bash
git add "pages/api/v2/podcasts/[id]/episodes-sync.ts"
git commit -m "feat(episodes): admin endpoint to sync a podcast's episodes"
```

---

### Task 6: SSR page loader with lazy sync

**Files:**
- Create: `lib/episodes/loadEpisodePage.ts`
- Test: `__tests__/lib/episodes/loadEpisodePage.test.ts`

- [ ] **Step 1: Write failing test**

```typescript
import { isSyncStale } from "@/lib/episodes/loadEpisodePage";

describe("isSyncStale", () => {
  it("is stale when never synced", () => {
    expect(isSyncStale(null)).toBe(true);
  });
  it("is stale after 6 hours", () => {
    const sevenHoursAgo = new Date(Date.now() - 7 * 3600_000).toISOString();
    expect(isSyncStale(sevenHoursAgo)).toBe(true);
  });
  it("is fresh within 6 hours", () => {
    const oneHourAgo = new Date(Date.now() - 3600_000).toISOString();
    expect(isSyncStale(oneHourAgo)).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- __tests__/lib/episodes/loadEpisodePage.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

`lib/episodes/loadEpisodePage.ts`:
```typescript
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { syncPodcastEpisodes } from "./feedSync";
import type { Episode, EpisodeRatingSummary, EpisodeReview } from "@/interfaces/episode";

const SYNC_STALE_MS = 6 * 3600_000;

export function isSyncStale(lastSyncedAt: string | null): boolean {
  if (!lastSyncedAt) return true;
  return Date.now() - new Date(lastSyncedAt).getTime() > SYNC_STALE_MS;
}

export interface EpisodePageData {
  podcast: {
    id: string;
    slug: string;
    name: string;
    image_url: string | null;
  };
  episode: Episode;
  rating: EpisodeRatingSummary;
  reviews: EpisodeReview[];
  campaignGuest: { username: string | null; name: string | null } | null;
}

export async function loadEpisodePage(
  podcastSlug: string,
  episodeSlug: string
): Promise<EpisodePageData | null> {
  const supabase = createBackendServiceRoleClient();

  const { data: podcast } = await supabase
    .from("podcasts")
    .select("id, slug, name, image_url, feed_url, last_episodes_synced_at")
    .eq("slug", podcastSlug)
    .single();
  if (!podcast) return null;

  const findEpisode = () =>
    supabase
      .from("episodes")
      .select("*")
      .eq("podcast_id", podcast.id)
      .eq("slug", episodeSlug)
      .single();

  let { data: episode } = await findEpisode();

  // Lazy sync: unknown episode or stale catalog → resync once, retry.
  if ((!episode || isSyncStale(podcast.last_episodes_synced_at)) && podcast.feed_url) {
    try {
      await syncPodcastEpisodes(supabase, { id: podcast.id, feed_url: podcast.feed_url });
    } catch (e) {
      console.error("[loadEpisodePage] lazy sync failed:", e);
    }
    if (!episode) ({ data: episode } = await findEpisode());
  }
  if (!episode) return null;

  const { data: ratingRows } = await supabase
    .from("episode_ratings")
    .select("stars")
    .eq("episode_id", episode.id);
  const count = ratingRows?.length ?? 0;
  const average =
    count > 0
      ? Math.round((ratingRows!.reduce((s, r) => s + r.stars, 0) / count) * 10) / 10
      : null;

  const { data: reviews } = await supabase
    .from("episode_ratings")
    .select("id, stars, review, created_at, author:profiles(id, name, username, image_url)")
    .eq("episode_id", episode.id)
    .not("review", "is", null)
    .order("created_at", { ascending: false })
    .limit(10);

  let campaignGuest = null;
  if (episode.campaign_guest_profile_id) {
    const { data: guest } = await supabase
      .from("profiles")
      .select("username, name")
      .eq("id", episode.campaign_guest_profile_id)
      .single();
    campaignGuest = guest ?? null;
  }

  return {
    podcast: {
      id: podcast.id,
      slug: podcast.slug,
      name: podcast.name,
      image_url: podcast.image_url,
    },
    episode,
    rating: { average, count },
    reviews: (reviews as unknown as EpisodeReview[]) ?? [],
    campaignGuest,
  };
}
```

(The `author:profiles(...)` join syntax requires an FK from `episode_ratings.profile_id` → `profiles.id`, which Task 1 created. If the embedded join errors at runtime, fall back to a second query keyed by the review `profile_id`s.)

- [ ] **Step 4: Run tests**

Run: `npm test -- __tests__/lib/episodes/loadEpisodePage.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/episodes/loadEpisodePage.ts __tests__/lib/episodes/loadEpisodePage.test.ts
git commit -m "feat(episodes): SSR loader with lazy feed sync"
```

---

### Task 7: Player context + audio player

**Files:**
- Create: `components/episode/playerContext.tsx`, `components/episode/EpisodeAudioPlayer.tsx`

- [ ] **Step 1: Player context**

`components/episode/playerContext.tsx`:
```tsx
"use client";

import React, { createContext, useCallback, useContext, useRef } from "react";

interface PlayerContextValue {
  registerAudio: (el: HTMLAudioElement | null) => void;
  seekTo: (seconds: number, autoplay?: boolean) => void;
  getCurrentSeconds: () => number;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function EpisodePlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const registerAudio = useCallback((el: HTMLAudioElement | null) => {
    audioRef.current = el;
  }, []);

  const seekTo = useCallback((seconds: number, autoplay = true) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = seconds;
    if (autoplay) void audio.play().catch(() => {});
    audio.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const getCurrentSeconds = useCallback(
    () => audioRef.current?.currentTime ?? 0,
    []
  );

  return (
    <PlayerContext.Provider value={{ registerAudio, seekTo, getCurrentSeconds }}>
      {children}
    </PlayerContext.Provider>
  );
}

export function useEpisodePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("useEpisodePlayer must be used inside EpisodePlayerProvider");
  return ctx;
}
```

- [ ] **Step 2: Audio player**

`components/episode/EpisodeAudioPlayer.tsx`:
```tsx
"use client";

import React, { useEffect, useRef } from "react";
import { useRouter } from "next/router";
import { parseTimeParam } from "@/lib/episodes/time";
import { useEpisodePlayer } from "./playerContext";

interface Props {
  audioUrl: string;
  title: string;
}

/**
 * Native HTML5 audio with browser controls. Seeks to ?t= on mount
 * (plain seconds or 1h24m30s form). Custom scrubber with chapter ticks
 * arrives with the AI pipeline (Plan 2).
 */
export function EpisodeAudioPlayer({ audioUrl, title }: Props) {
  const router = useRouter();
  const localRef = useRef<HTMLAudioElement | null>(null);
  const { registerAudio } = useEpisodePlayer();

  useEffect(() => {
    registerAudio(localRef.current);
    return () => registerAudio(null);
  }, [registerAudio]);

  useEffect(() => {
    if (!router.isReady) return;
    const t = parseTimeParam(
      Array.isArray(router.query.t) ? router.query.t[0] : router.query.t
    );
    if (t !== null && localRef.current) {
      localRef.current.currentTime = t;
    }
  }, [router.isReady, router.query.t]);

  return (
    <audio
      ref={localRef}
      controls
      preload="metadata"
      src={audioUrl}
      title={title}
      className="w-full"
    />
  );
}
```

- [ ] **Step 3: Verify lint**

Run: `npx eslint components/episode/ --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to .`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add components/episode/playerContext.tsx components/episode/EpisodeAudioPlayer.tsx
git commit -m "feat(episodes): player context and audio player with t-param seek"
```

---

### Task 8: Ratings API

**Files:**
- Create: `pages/api/v2/episodes/[id]/rating.ts`, `schemas/episode.ts`
- Test: `__tests__/schemas/episode.test.ts`

- [ ] **Step 1: Write failing schema test**

`__tests__/schemas/episode.test.ts`:
```typescript
import {
  UpsertRatingSchema,
  SaveKindSchema,
  CreateEpisodeCommentSchema,
} from "@/schemas/episode";

describe("UpsertRatingSchema", () => {
  it("accepts stars 1-5 with optional review", () => {
    expect(UpsertRatingSchema.safeParse({ stars: 5 }).success).toBe(true);
    expect(UpsertRatingSchema.safeParse({ stars: 3, review: "solid" }).success).toBe(true);
  });
  it("rejects stars outside 1-5 and non-integers", () => {
    expect(UpsertRatingSchema.safeParse({ stars: 0 }).success).toBe(false);
    expect(UpsertRatingSchema.safeParse({ stars: 6 }).success).toBe(false);
    expect(UpsertRatingSchema.safeParse({ stars: 4.5 }).success).toBe(false);
  });
  it("rejects reviews over 2000 chars", () => {
    expect(
      UpsertRatingSchema.safeParse({ stars: 4, review: "x".repeat(2001) }).success
    ).toBe(false);
  });
});

describe("SaveKindSchema", () => {
  it("accepts only watchlist/favorite", () => {
    expect(SaveKindSchema.safeParse("watchlist").success).toBe(true);
    expect(SaveKindSchema.safeParse("favorite").success).toBe(true);
    expect(SaveKindSchema.safeParse("like").success).toBe(false);
  });
});

describe("CreateEpisodeCommentSchema", () => {
  it("requires non-empty content", () => {
    expect(CreateEpisodeCommentSchema.safeParse({ content: "" }).success).toBe(false);
    expect(CreateEpisodeCommentSchema.safeParse({ content: "gm" }).success).toBe(true);
  });
  it("accepts optional timestamp_ms >= 0 and parent id", () => {
    expect(
      CreateEpisodeCommentSchema.safeParse({ content: "at the 1h mark", timestamp_ms: 3600000 }).success
    ).toBe(true);
    expect(
      CreateEpisodeCommentSchema.safeParse({ content: "x", timestamp_ms: -5 }).success
    ).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- __tests__/schemas/episode.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement schemas**

`schemas/episode.ts`:
```typescript
import { z } from "zod";

export const EpisodeIdQuerySchema = z.object({
  id: z.string().uuid("Invalid episode ID"),
});

export const UpsertRatingSchema = z.object({
  stars: z.number().int().min(1).max(5),
  review: z.string().trim().max(2000).optional(),
});

export const SaveKindSchema = z.enum(["watchlist", "favorite"]);

export const CreateEpisodeCommentSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  timestamp_ms: z.number().int().min(0).optional(),
  parent_comment_id: z.string().uuid().optional(),
});
```

- [ ] **Step 4: Run schema tests**

Run: `npm test -- __tests__/schemas/episode.test.ts`
Expected: PASS.

- [ ] **Step 5: Implement the route**

`pages/api/v2/episodes/[id]/rating.ts`:
```typescript
import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/auth";
import { EpisodeIdQuerySchema, UpsertRatingSchema } from "@/schemas/episode";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) {
    return res.status(400).json(errorResponse("Invalid episode ID"));
  }
  const episodeId = idValidation.data.id;

  if (req.method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
      rateLimit: { maxRequests: 60, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
    return handleGet(req, res, episodeId);
  }

  if (req.method === "POST") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
    return handleUpsert(req, res, episodeId);
  }

  return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
}

async function handleGet(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  episodeId: string
) {
  const supabase = createBackendServiceRoleClient();
  const { data: rows, error } = await supabase
    .from("episode_ratings")
    .select("stars")
    .eq("episode_id", episodeId);
  if (error) return res.status(500).json(errorResponse("Failed to load ratings"));

  const count = rows?.length ?? 0;
  const average =
    count > 0
      ? Math.round((rows!.reduce((s, r) => s + r.stars, 0) / count) * 10) / 10
      : null;

  const { data: reviews } = await supabase
    .from("episode_ratings")
    .select("id, stars, review, created_at, author:profiles(id, name, username, image_url)")
    .eq("episode_id", episodeId)
    .not("review", "is", null)
    .order("created_at", { ascending: false })
    .limit(20);

  return res.status(200).json(successResponse({ average, count, reviews: reviews ?? [] }));
}

async function handleUpsert(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  episodeId: string
) {
  const bodyResult = UpsertRatingSchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res.status(400).json(errorResponse("Invalid rating payload"));
  }

  const supabase = createBackendServiceRoleClient();
  let profileId: string;
  try {
    profileId = await getAllAuthUserProfileId(req, supabase);
  } catch {
    return res.status(401).json(errorResponse("Authentication required"));
  }

  const { data, error } = await supabase
    .from("episode_ratings")
    .upsert(
      {
        episode_id: episodeId,
        profile_id: profileId,
        stars: bodyResult.data.stars,
        review: bodyResult.data.review || null,
      },
      { onConflict: "episode_id,profile_id" }
    )
    .select("id, stars, review")
    .single();
  if (error) {
    console.error("[episode rating] upsert failed:", error);
    return res.status(500).json(errorResponse("Failed to save rating"));
  }
  return res.status(200).json(successResponse({ rating: data }));
}
```

- [ ] **Step 6: Commit**

```bash
git add schemas/episode.ts "pages/api/v2/episodes/[id]/rating.ts" __tests__/schemas/episode.test.ts
git commit -m "feat(episodes): ratings API with 5-star upsert and aggregates"
```

---

### Task 9: Saves API (watchlist + favorites)

**Files:**
- Create: `pages/api/v2/episodes/[id]/saves.ts`

- [ ] **Step 1: Implement**

```typescript
import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/auth";
import { EpisodeIdQuerySchema, SaveKindSchema } from "@/schemas/episode";

// GET    → current user's save state { watchlist: bool, favorite: bool }
// POST   → body { kind } adds a save
// DELETE → ?kind= removes a save
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) {
    return res.status(400).json(errorResponse("Invalid episode ID"));
  }
  const episodeId = idValidation.data.id;

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "POST", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendServiceRoleClient();
  let profileId: string;
  try {
    profileId = await getAllAuthUserProfileId(req, supabase);
  } catch {
    return res.status(401).json(errorResponse("Authentication required"));
  }

  if (req.method === "GET") {
    const { data } = await supabase
      .from("episode_saves")
      .select("kind")
      .eq("episode_id", episodeId)
      .eq("profile_id", profileId);
    const kinds = new Set((data ?? []).map((r) => r.kind));
    return res.status(200).json(
      successResponse({ watchlist: kinds.has("watchlist"), favorite: kinds.has("favorite") })
    );
  }

  const kindResult = SaveKindSchema.safeParse(
    req.method === "POST" ? req.body?.kind : req.query.kind
  );
  if (!kindResult.success) {
    return res.status(400).json(errorResponse("kind must be watchlist or favorite"));
  }
  const kind = kindResult.data;

  if (req.method === "POST") {
    const { error } = await supabase
      .from("episode_saves")
      .upsert(
        { episode_id: episodeId, profile_id: profileId, kind },
        { onConflict: "profile_id,episode_id,kind" }
      );
    if (error) return res.status(500).json(errorResponse("Failed to save"));
    return res.status(200).json(successResponse({ saved: true, kind }));
  }

  if (req.method === "DELETE") {
    const { error } = await supabase
      .from("episode_saves")
      .delete()
      .eq("episode_id", episodeId)
      .eq("profile_id", profileId)
      .eq("kind", kind);
    if (error) return res.status(500).json(errorResponse("Failed to remove save"));
    return res.status(200).json(successResponse({ saved: false, kind }));
  }

  return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
}
```

- [ ] **Step 2: Lint**

Run: `npx eslint "pages/api/v2/episodes/[id]/saves.ts" --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to .`
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add "pages/api/v2/episodes/[id]/saves.ts"
git commit -m "feat(episodes): saves API for watchlist and favorites"
```

---

### Task 10: Comments API (timestamped, single-level threads)

**Files:**
- Create: `pages/api/v2/episodes/[id]/comments.ts`

- [ ] **Step 1: Implement**

```typescript
import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/auth";
import { EpisodeIdQuerySchema, CreateEpisodeCommentSchema } from "@/schemas/episode";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) {
    return res.status(400).json(errorResponse("Invalid episode ID"));
  }
  const episodeId = idValidation.data.id;

  if (req.method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
      rateLimit: { maxRequests: 60, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    const supabase = createBackendServiceRoleClient();
    const { data, error } = await supabase
      .from("episode_comments")
      .select(
        "id, content, timestamp_ms, parent_comment_id, created_at, author:profiles(id, name, username, image_url)"
      )
      .eq("episode_id", episodeId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return res.status(500).json(errorResponse("Failed to load comments"));
    return res.status(200).json(successResponse({ comments: data ?? [] }));
  }

  if (req.method === "POST") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    const bodyResult = CreateEpisodeCommentSchema.safeParse(req.body);
    if (!bodyResult.success) {
      return res.status(400).json(errorResponse("Invalid comment payload"));
    }
    const { content, timestamp_ms, parent_comment_id } = bodyResult.data;

    const supabase = createBackendServiceRoleClient();
    let profileId: string;
    try {
      profileId = await getAllAuthUserProfileId(req, supabase);
    } catch {
      return res.status(401).json(errorResponse("Authentication required"));
    }

    // Single-level threads: a parent must belong to this episode and must
    // itself be a top-level comment.
    if (parent_comment_id) {
      const { data: parent } = await supabase
        .from("episode_comments")
        .select("id, episode_id, parent_comment_id")
        .eq("id", parent_comment_id)
        .single();
      if (!parent || parent.episode_id !== episodeId || parent.parent_comment_id) {
        return res.status(400).json(errorResponse("Invalid parent comment"));
      }
    }

    const { data, error } = await supabase
      .from("episode_comments")
      .insert({
        episode_id: episodeId,
        profile_id: profileId,
        content,
        timestamp_ms: timestamp_ms ?? null,
        parent_comment_id: parent_comment_id ?? null,
      })
      .select("id, content, timestamp_ms, parent_comment_id, created_at")
      .single();
    if (error) {
      console.error("[episode comments] insert failed:", error);
      return res.status(500).json(errorResponse("Failed to post comment"));
    }
    return res.status(201).json(successResponse({ comment: data }));
  }

  return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
}
```

- [ ] **Step 2: Lint, commit**

```bash
npx eslint "pages/api/v2/episodes/[id]/comments.ts" --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to .
git add "pages/api/v2/episodes/[id]/comments.ts"
git commit -m "feat(episodes): timestamped comments API"
```

---

### Task 11: SWR hooks

**Files:**
- Create: `hooks/useEpisodeRatings.ts`, `hooks/useEpisodeSaves.ts`, `hooks/useEpisodeComments.ts`

All three follow the house SWR options (CLAUDE.md): `revalidateOnFocus: true, revalidateOnReconnect: true, revalidateIfStale: true, keepPreviousData: true`.

- [ ] **Step 1: Implement the three hooks**

`hooks/useEpisodeRatings.ts`:
```typescript
import useSWR from "swr";
import type { EpisodeReview } from "@/interfaces/episode";

const fetcher = async (url: string) => {
  const res = await fetch(url);
  const json = await res.json();
  if (!json.success) throw new Error(json.error || "Request failed");
  return json.data as { average: number | null; count: number; reviews: EpisodeReview[] };
};

export function useEpisodeRatings(episodeId: string | null) {
  const { data, error, isLoading, mutate } = useSWR(
    episodeId ? `/api/v2/episodes/${episodeId}/rating` : null,
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    }
  );
  return { ratings: data, error, isLoading, mutate };
}
```

`hooks/useEpisodeSaves.ts` (this route is auth-required even for GET — attach auth headers the same way the codebase's other authed fetches do; check how `useEngageQuickVote` or `services/` attach the access token and use that exact mechanism where the placeholder comment is below):
```typescript
import useSWR from "swr";

const fetcher = async (url: string) => {
  // Attach auth headers here per the codebase's authed-fetch pattern.
  const res = await fetch(url);
  const json = await res.json();
  if (!json.success) throw new Error(json.error || "Request failed");
  return json.data as { watchlist: boolean; favorite: boolean };
};

export function useEpisodeSaves(episodeId: string | null) {
  const { data, error, isLoading, mutate } = useSWR(
    episodeId ? `/api/v2/episodes/${episodeId}/saves` : null,
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    }
  );
  return { saves: data, error, isLoading, mutate };
}
```

`hooks/useEpisodeComments.ts`:
```typescript
import useSWR from "swr";
import type { EpisodeComment } from "@/interfaces/episode";

const fetcher = async (url: string) => {
  const res = await fetch(url);
  const json = await res.json();
  if (!json.success) throw new Error(json.error || "Request failed");
  return json.data as { comments: EpisodeComment[] };
};

export function useEpisodeComments(episodeId: string | null) {
  const { data, error, isLoading, mutate } = useSWR(
    episodeId ? `/api/v2/episodes/${episodeId}/comments` : null,
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    }
  );
  return { comments: data, error, isLoading, mutate };
}
```

- [ ] **Step 2: Lint, commit**

```bash
npx eslint hooks/useEpisodeRatings.ts hooks/useEpisodeSaves.ts hooks/useEpisodeComments.ts --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to .
git add hooks/useEpisodeRatings.ts hooks/useEpisodeSaves.ts hooks/useEpisodeComments.ts
git commit -m "feat(episodes): SWR hooks for ratings, saves, comments"
```

---

### Task 12: Page UI — hero, rail, sections, page route

**Files:**
- Create: `components/episode/EpisodeHero.tsx`, `components/episode/EpisodeRightRail.tsx`, `components/episode/RateThisEpisode.tsx`, `components/episode/SaveButtons.tsx`, `components/episode/EpisodeReviewsSection.tsx`, `components/episode/EpisodeCommentsSection.tsx`
- Create: `pages/podcasts/[slug]/episodes/[episodeSlug].tsx`

Design system rules (from the episode-page spec v2): `GlassCard` + `V3SectionHeader` from `@/components/v3`, violet accent `dld-violet`, page root `min-h-screen bg-white dark:bg-[#090909] text-gray-900 dark:text-white`, podcast art in `PodcastGradientBorder`. Auth-gated actions open the shallow-login flow — find the existing pattern (`AuthenticationDialog` usage or the engage flow's `deferAuthUntilSubmit`) and reuse it; do not hand-roll a login prompt.

- [ ] **Step 1: EpisodeHero**

```tsx
import React from "react";
import NextLink from "next/link";
import { PodcastGradientBorder } from "@/components/v3";
import { EpisodeAudioPlayer } from "./EpisodeAudioPlayer";
import { formatMs } from "@/lib/episodes/time";
import { profileUrl } from "@/lib/seo/profileUrl";
import type { EpisodePageData } from "@/lib/episodes/loadEpisodePage";

export function EpisodeHero({ data }: { data: EpisodePageData }) {
  const { episode, podcast, rating, campaignGuest } = data;
  return (
    <section className="mx-auto max-w-[1440px] px-6 md:px-10 pt-10 flex flex-col lg:flex-row gap-8">
      <div className="lg:w-1/2 flex flex-col gap-4">
        <PodcastGradientBorder className="w-40 h-40">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={episode.image_url || podcast.image_url || ""}
            alt={episode.title}
            className="w-full h-full object-cover rounded-lg"
          />
        </PodcastGradientBorder>
        {episode.audio_url ? (
          <EpisodeAudioPlayer audioUrl={episode.audio_url} title={episode.title} />
        ) : (
          <p className="text-sm text-gray-500">No audio available for this episode.</p>
        )}
      </div>
      <div className="lg:w-1/2 min-w-0">
        {campaignGuest?.username && (
          <NextLink
            href={profileUrl(campaignGuest.username)}
            className="inline-block mb-3 text-[11px] font-semibold uppercase tracking-wider text-dld-gold2"
          >
            Fan-funded · born from a campaign for {campaignGuest.name} →
          </NextLink>
        )}
        <NextLink
          href={`/podcasts/${podcast.slug}`}
          className="text-sm text-dld-violet hover:underline"
        >
          {podcast.name}
        </NextLink>
        <h1 className="font-author text-3xl sm:text-5xl font-bold mt-2">
          {episode.title}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-gray-500">
          {episode.date_published && (
            <span>{new Date(episode.date_published).toLocaleDateString()}</span>
          )}
          {episode.duration_seconds && (
            <span>{formatMs(episode.duration_seconds * 1000)}</span>
          )}
          {rating.count > 0 && (
            <span className="text-dld-gold2 font-semibold">
              ★ {rating.average} ({rating.count})
            </span>
          )}
        </div>
        {episode.description && (
          <p className="mt-4 text-gray-600 dark:text-gray-300 line-clamp-6">
            {episode.description}
          </p>
        )}
      </div>
    </section>
  );
}
```

Check `PodcastGradientBorder`'s actual props in `components/v3/V3Primitives.tsx` before use — if it doesn't accept `className`/children this way, wrap per its real API.

- [ ] **Step 2: SaveButtons**

```tsx
"use client";

import React from "react";
import { Bookmark, Heart } from "lucide-react";
import { useEpisodeSaves } from "@/hooks/useEpisodeSaves";

export function SaveButtons({ episodeId }: { episodeId: string }) {
  const { saves, mutate } = useEpisodeSaves(episodeId);

  const toggle = async (kind: "watchlist" | "favorite") => {
    const active = saves?.[kind] ?? false;
    // optimistic
    void mutate(
      (prev) => ({ watchlist: false, favorite: false, ...prev, [kind]: !active }),
      { revalidate: false }
    );
    await fetch(`/api/v2/episodes/${episodeId}/saves${active ? `?kind=${kind}` : ""}`, {
      method: active ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: active ? undefined : JSON.stringify({ kind }),
    });
    void mutate();
  };

  return (
    <div className="flex gap-2">
      <button
        onClick={() => toggle("watchlist")}
        className={`flex-1 flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
          saves?.watchlist
            ? "border-dld-violet text-dld-violet bg-dld-violet/10"
            : "border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-dld-violet/40"
        }`}
      >
        <Bookmark className="w-4 h-4" /> Listen later
      </button>
      <button
        onClick={() => toggle("favorite")}
        className={`flex-1 flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
          saves?.favorite
            ? "border-rose-400 text-rose-500 bg-rose-500/10"
            : "border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-rose-400/40"
        }`}
      >
        <Heart className={`w-4 h-4 ${saves?.favorite ? "fill-current" : ""}`} /> Favorite
      </button>
    </div>
  );
}
```

Wrap both `toggle` calls with the auth gate from Step 0 of this task (open shallow login when unauthenticated). Same applies to rating submission and comment posting below.

- [ ] **Step 3: RateThisEpisode (with post-rating share prompt)**

```tsx
"use client";

import React, { useState } from "react";
import { Star } from "lucide-react";
import { useEpisodeRatings } from "@/hooks/useEpisodeRatings";

interface Props {
  episodeId: string;
  episodeTitle: string;
  shareUrl: string; // absolute canonical episode URL
}

export function RateThisEpisode({ episodeId, episodeTitle, shareUrl }: Props) {
  const { mutate } = useEpisodeRatings(episodeId);
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [review, setReview] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (stars < 1 || busy) return;
    setBusy(true);
    const res = await fetch(`/api/v2/episodes/${episodeId}/rating`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stars, review: review || undefined }),
    });
    setBusy(false);
    if (res.ok) {
      setSubmitted(true);
      void mutate();
    }
  };

  if (submitted) {
    const text = `I rated "${episodeTitle}" ${"★".repeat(stars)}${"☆".repeat(5 - stars)} on dLogos`;
    const intent = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;
    return (
      <div className="space-y-3">
        <p className="text-sm font-semibold text-gray-900 dark:text-white">
          Thanks — your rating is in.
        </p>
        <a
          href={intent}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-center rounded-lg bg-dld-violet text-white text-sm py-2 hover:opacity-90"
        >
          Share your rating
        </a>
        <button
          onClick={() => void navigator.clipboard.writeText(shareUrl)}
          className="block w-full text-center rounded-lg border border-gray-200 dark:border-white/10 text-sm py-2"
        >
          Copy episode link
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">Rate this episode</p>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(0)}
            onClick={() => setStars(n)}
            aria-label={`${n} stars`}
          >
            <Star
              className={`w-6 h-6 ${
                (hover || stars) >= n ? "text-dld-gold2 fill-current" : "text-gray-300 dark:text-gray-600"
              }`}
            />
          </button>
        ))}
      </div>
      {stars > 0 && (
        <>
          <textarea
            value={review}
            onChange={(e) => setReview(e.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Add a short review (optional)"
            className="w-full rounded-lg border border-gray-200 dark:border-white/10 bg-transparent p-2 text-sm"
          />
          <button
            onClick={submit}
            disabled={busy}
            className="w-full rounded-lg bg-dld-violet text-white text-sm py-2 hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Saving…" : "Submit rating"}
          </button>
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Reviews + Comments sections**

`components/episode/EpisodeReviewsSection.tsx`:
```tsx
"use client";

import React from "react";
import { Star } from "lucide-react";
import { V3SectionHeader } from "@/components/v3";
import { GlassCard } from "@/components/v3";
import { useEpisodeRatings } from "@/hooks/useEpisodeRatings";

export function EpisodeReviewsSection({ episodeId }: { episodeId: string }) {
  const { ratings } = useEpisodeRatings(episodeId);
  const reviews = ratings?.reviews ?? [];
  return (
    <section id="reviews" className="border-t border-gray-200 dark:border-white/10 pt-12">
      <V3SectionHeader title="Ratings & reviews" subtitle={ratings ? `${ratings.count} ratings` : ""} />
      {reviews.length === 0 ? (
        <p className="text-sm text-gray-500 mt-4">No written reviews yet. Be the first.</p>
      ) : (
        <div className="mt-6 space-y-4">
          {reviews.map((r) => (
            <GlassCard key={r.id} className="p-4">
              <div className="flex items-center gap-2 text-sm">
                <span className="font-semibold">{r.author?.name || r.author?.username || "Fan"}</span>
                <span className="flex text-dld-gold2">
                  {Array.from({ length: r.stars }).map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 fill-current" />
                  ))}
                </span>
              </div>
              {r.review && (
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{r.review}</p>
              )}
            </GlassCard>
          ))}
        </div>
      )}
    </section>
  );
}
```

`components/episode/EpisodeCommentsSection.tsx`:
```tsx
"use client";

import React, { useState } from "react";
import { V3SectionHeader, GlassCard } from "@/components/v3";
import { useEpisodeComments } from "@/hooks/useEpisodeComments";
import { useEpisodePlayer } from "./playerContext";
import { formatMs } from "@/lib/episodes/time";

export function EpisodeCommentsSection({ episodeId }: { episodeId: string }) {
  const { comments: data, mutate } = useEpisodeComments(episodeId);
  const { seekTo, getCurrentSeconds } = useEpisodePlayer();
  const [content, setContent] = useState("");
  const [atTimestamp, setAtTimestamp] = useState(false);
  const [busy, setBusy] = useState(false);

  const post = async () => {
    if (!content.trim() || busy) return;
    setBusy(true);
    await fetch(`/api/v2/episodes/${episodeId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content,
        timestamp_ms: atTimestamp ? Math.floor(getCurrentSeconds() * 1000) : undefined,
      }),
    });
    setBusy(false);
    setContent("");
    void mutate();
  };

  const comments = data?.comments ?? [];
  return (
    <section id="discussion" className="border-t border-gray-200 dark:border-white/10 pt-12">
      <V3SectionHeader title="Discussion" subtitle="What fans are saying" />
      <div className="mt-6 space-y-3">
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={2}
          maxLength={4000}
          placeholder="Say something about this episode…"
          className="w-full rounded-lg border border-gray-200 dark:border-white/10 bg-transparent p-2 text-sm"
        />
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-xs text-gray-500">
            <input
              type="checkbox"
              checked={atTimestamp}
              onChange={(e) => setAtTimestamp(e.target.checked)}
            />
            Pin to current playback time
          </label>
          <button
            onClick={post}
            disabled={busy || !content.trim()}
            className="rounded-lg bg-dld-violet text-white text-sm px-4 py-1.5 disabled:opacity-50"
          >
            Post
          </button>
        </div>
        {comments.map((c) => (
          <GlassCard key={c.id} className="p-4">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-semibold">{c.author?.name || c.author?.username || "Fan"}</span>
              {c.timestamp_ms !== null && (
                <button
                  onClick={() => seekTo(c.timestamp_ms! / 1000)}
                  className="text-xs font-mono text-dld-violet hover:underline"
                >
                  @ {formatMs(c.timestamp_ms!)}
                </button>
              )}
            </div>
            <p className="mt-1.5 text-sm text-gray-600 dark:text-gray-300">{c.content}</p>
          </GlassCard>
        ))}
      </div>
    </section>
  );
}
```

- [ ] **Step 5: Right rail + page route**

`components/episode/EpisodeRightRail.tsx`:
```tsx
"use client";

import React from "react";
import { GlassCard } from "@/components/v3";
import { RateThisEpisode } from "./RateThisEpisode";
import { SaveButtons } from "./SaveButtons";

interface Props {
  episodeId: string;
  episodeTitle: string;
  shareUrl: string;
}

export function EpisodeRightRail({ episodeId, episodeTitle, shareUrl }: Props) {
  return (
    <aside className="space-y-6 lg:sticky lg:top-24">
      <GlassCard className="p-5">
        <RateThisEpisode episodeId={episodeId} episodeTitle={episodeTitle} shareUrl={shareUrl} />
      </GlassCard>
      <GlassCard className="p-5">
        <SaveButtons episodeId={episodeId} />
      </GlassCard>
    </aside>
  );
}
```

`pages/podcasts/[slug]/episodes/[episodeSlug].tsx`:
```tsx
import React from "react";
import Head from "next/head";
import type { GetServerSideProps } from "next";
import { loadEpisodePage, type EpisodePageData } from "@/lib/episodes/loadEpisodePage";
import { EpisodePlayerProvider } from "@/components/episode/playerContext";
import { EpisodeHero } from "@/components/episode/EpisodeHero";
import { EpisodeRightRail } from "@/components/episode/EpisodeRightRail";
import { EpisodeReviewsSection } from "@/components/episode/EpisodeReviewsSection";
import { EpisodeCommentsSection } from "@/components/episode/EpisodeCommentsSection";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";

interface Props {
  data: EpisodePageData;
  canonicalUrl: string;
}

export default function EpisodePage({ data, canonicalUrl }: Props) {
  const { episode, podcast, rating } = data;
  const ogImage = episode.image_url || podcast.image_url || undefined;

  const jsonLd: Record<string, unknown> = {
    "@type": "PodcastEpisode",
    name: episode.title,
    url: canonicalUrl,
    datePublished: episode.date_published ?? undefined,
    description: episode.description ?? undefined,
    associatedMedia: episode.audio_url
      ? { "@type": "MediaObject", contentUrl: episode.audio_url }
      : undefined,
    partOfSeries: { "@type": "PodcastSeries", name: podcast.name },
    ...(rating.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: rating.average,
            ratingCount: rating.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#090909] text-gray-900 dark:text-white">
      <Head>
        <title>{`${episode.title} — ${podcast.name} | dLogos`}</title>
        <meta name="description" content={episode.description?.slice(0, 160) ?? ""} />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:title" content={episode.title} />
        <meta property="og:description" content={episode.description?.slice(0, 200) ?? ""} />
        {ogImage && <meta property="og:image" content={ogImage} />}
        <meta property="og:url" content={canonicalUrl} />
        <meta name="twitter:card" content="summary_large_image" />
      </Head>
      <JsonLdScript graph={jsonLd} />
      <EpisodePlayerProvider>
        <EpisodeHero data={data} />
        <main className="mx-auto max-w-[1440px] px-6 md:px-10 py-12 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_356px] gap-10 lg:gap-20">
          <div className="space-y-14">
            <EpisodeReviewsSection episodeId={data.episode.id} />
            <EpisodeCommentsSection episodeId={data.episode.id} />
          </div>
          <EpisodeRightRail
            episodeId={data.episode.id}
            episodeTitle={data.episode.title}
            shareUrl={canonicalUrl}
          />
        </main>
      </EpisodePlayerProvider>
    </div>
  );
}

export const getServerSideProps: GetServerSideProps<Props> = async ({
  params,
  res,
}) => {
  const slug = Array.isArray(params?.slug) ? params!.slug[0] : params?.slug;
  const episodeSlug = Array.isArray(params?.episodeSlug)
    ? params!.episodeSlug[0]
    : params?.episodeSlug;
  if (!slug || !episodeSlug) return { notFound: true };

  const data = await loadEpisodePage(slug, episodeSlug);
  if (!data) return { notFound: true };

  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://dlogos.xyz";
  return {
    props: {
      data,
      canonicalUrl: `${baseUrl}/podcasts/${slug}/episodes/${episodeSlug}`,
    },
  };
};
```

Check whether `JsonLdScript`'s `graph` prop expects a `@graph` array or single node (read `lib/seo/JsonLdScript.tsx` and mirror how `pages/podcasts/[slug]/index.tsx` calls it) and whether the site wraps pages in a shared layout/navbar component — if podcast pages render inside `AppLayout`, wrap this page the same way.

- [ ] **Step 6: Verify in the browser (main checkout only)**

Preview MCP is bound to the main checkout and can't serve worktree changes. Verify statically instead from the worktree: run the full episode test suite + scoped eslint over `components/episode/ lib/episodes/`. Full visual verification happens after merge to develop or by running `npm run dev` against the worktree on a free port and loading `/podcasts/<a-podcast-with-feed>/episodes/<slug>` (the lazy sync will populate episodes on first hit).

- [ ] **Step 7: Commit**

```bash
git add components/episode/ "pages/podcasts/[slug]/episodes/[episodeSlug].tsx"
git commit -m "feat(episodes): canonical episode page with rating, saves, comments"
```

---

### Task 13: Fan profile sections

**Files:**
- Create: `pages/api/v2/profiles/[id]/episode-activity.ts`, `components/profile/EpisodeActivitySections.tsx`
- Modify: `components/profile/FanProfileView.tsx`

- [ ] **Step 1: Activity API (public read)**

`pages/api/v2/profiles/[id]/episode-activity.ts`:
```typescript
import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";

const QuerySchema = z.object({ id: z.string().uuid("Invalid profile ID") });

// Public: favorites + written reviews for a profile page. Watchlist is
// intentionally NOT exposed here (private to the owner).
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res.status(400).json(errorResponse("Invalid profile ID"));
  }
  const profileId = queryResult.data.id;
  const supabase = createBackendServiceRoleClient();

  const [{ data: favorites }, { data: ratings }] = await Promise.all([
    supabase
      .from("episode_saves")
      .select(
        "created_at, episode:episodes(id, slug, title, image_url, podcast:podcasts(slug, name, image_url))"
      )
      .eq("profile_id", profileId)
      .eq("kind", "favorite")
      .order("created_at", { ascending: false })
      .limit(12),
    supabase
      .from("episode_ratings")
      .select(
        "stars, review, created_at, episode:episodes(id, slug, title, podcast:podcasts(slug, name))"
      )
      .eq("profile_id", profileId)
      .order("created_at", { ascending: false })
      .limit(12),
  ]);

  return res
    .status(200)
    .json(successResponse({ favorites: favorites ?? [], ratings: ratings ?? [] }));
}
```

- [ ] **Step 2: Profile section component**

`components/profile/EpisodeActivitySections.tsx`:
```tsx
"use client";

import React from "react";
import NextLink from "next/link";
import useSWR from "swr";
import { Star } from "lucide-react";
import { V3SectionHeader, GlassCard } from "@/components/v3";

const fetcher = async (url: string) => {
  const res = await fetch(url);
  const json = await res.json();
  if (!json.success) throw new Error(json.error);
  return json.data;
};

export function EpisodeActivitySections({ profileId }: { profileId: string }) {
  const { data } = useSWR(
    profileId ? `/api/v2/profiles/${profileId}/episode-activity` : null,
    fetcher,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    }
  );

  const favorites = data?.favorites ?? [];
  const ratings = (data?.ratings ?? []).filter((r: any) => r.review);
  if (favorites.length === 0 && ratings.length === 0) return null;

  const episodeHref = (e: any) => `/podcasts/${e.podcast?.slug}/episodes/${e.slug}`;

  return (
    <>
      {favorites.length > 0 && (
        <section className="mt-12">
          <V3SectionHeader title="Favorite episodes" subtitle="" />
          <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-4">
            {favorites.map((f: any) => (
              <NextLink key={f.episode.id} href={episodeHref(f.episode)}>
                <GlassCard className="p-3 h-full hover:border-dld-violet/40 transition-colors">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={f.episode.image_url || f.episode.podcast?.image_url || ""}
                    alt={f.episode.title}
                    className="w-full aspect-square object-cover rounded-lg"
                  />
                  <p className="mt-2 text-sm font-semibold line-clamp-2">{f.episode.title}</p>
                  <p className="text-xs text-gray-500">{f.episode.podcast?.name}</p>
                </GlassCard>
              </NextLink>
            ))}
          </div>
        </section>
      )}
      {ratings.length > 0 && (
        <section className="mt-12">
          <V3SectionHeader title="Reviews" subtitle="" />
          <div className="mt-4 space-y-3">
            {ratings.map((r: any, i: number) => (
              <GlassCard key={i} className="p-4">
                <NextLink href={episodeHref(r.episode)} className="text-sm font-semibold hover:text-dld-violet">
                  {r.episode.title}
                </NextLink>
                <span className="ml-2 inline-flex text-dld-gold2 align-middle">
                  {Array.from({ length: r.stars }).map((_, j) => (
                    <Star key={j} className="w-3.5 h-3.5 fill-current" />
                  ))}
                </span>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{r.review}</p>
              </GlassCard>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
```

- [ ] **Step 3: Mount in FanProfileView**

Read `components/profile/FanProfileView.tsx`, find where its main sections render and what prop carries the profile's id (likely `profile.id`). Add:

```tsx
import { EpisodeActivitySections } from "./EpisodeActivitySections";
// ...inside the render, after the existing activity sections:
<EpisodeActivitySections profileId={profile.id} />
```

- [ ] **Step 4: Lint, commit**

```bash
npx eslint components/profile/EpisodeActivitySections.tsx "pages/api/v2/profiles/[id]/episode-activity.ts" --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to .
git add components/profile/ "pages/api/v2/profiles/[id]/episode-activity.ts"
git commit -m "feat(episodes): favorite episodes and reviews on fan profiles"
```

---

### Task 14: Sitemap

**Files:**
- Create: `pages/api/sitemap-episodes.xml.ts`
- Modify: `pages/api/sitemap.xml.ts` (add the new sitemap to the index), `next.config.js` (add the rewrite next to the existing sitemap rewrites, ~line 245)

- [ ] **Step 1: Implement the sitemap**

Mirror `pages/api/sitemap-guests.xml.ts`'s structure:

```typescript
import { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const supabase = createBackendSupabaseClient();
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";

    const { data: episodes, error } = await supabase
      .from("episodes")
      .select("slug, updated_at, podcast:podcasts(slug)")
      .order("date_published", { ascending: false })
      .limit(5000);
    if (error) throw error;

    const urls = (episodes ?? [])
      .filter((e: any) => e.podcast?.slug)
      .map(
        (e: any) => `  <url>
    <loc>${baseUrl}/podcasts/${e.podcast.slug}/episodes/${e.slug}</loc>
    <lastmod>${new Date(e.updated_at).toISOString()}</lastmod>
  </url>`
      )
      .join("\n");

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;

    res.setHeader("Content-Type", "application/xml");
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=600");
    return res.status(200).send(xml);
  } catch (e) {
    console.error("[sitemap-episodes] failed:", e);
    return res.status(500).send("");
  }
}
```

- [ ] **Step 2: Register it**

In `pages/api/sitemap.xml.ts`: add a `<sitemap><loc>${baseUrl}/sitemap-episodes.xml</loc></sitemap>` entry exactly like the existing podcast/guest entries. In `next.config.js`, next to the existing sitemap rewrites (~line 245): `{ source: "/sitemap-episodes.xml", destination: "/api/sitemap-episodes.xml" }`.

- [ ] **Step 3: Commit**

```bash
git add pages/api/sitemap-episodes.xml.ts pages/api/sitemap.xml.ts next.config.js
git commit -m "feat(episodes): episode sitemap"
```

---

### Task 15: episodes-rss reads from the table first

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/episodes-rss.ts`

Per the spec's migration path: same response shape, table becomes the primary source, live parse stays as fallback for podcasts that haven't synced.

- [ ] **Step 1: Modify the handler**

In the `try` block of the handler (after loading the podcast), before the existing live-parse path, add (note the filter column is `podcast_id`, not `id`):

```typescript
// Table-first: if this podcast's episodes have been synced, serve from the DB.
const { data: dbEpisodes, count, error: dbError } = await supabase
  .from("episodes")
  .select(
    "guid, title, description, date_published, duration_seconds, audio_url, episode_url, image_url, slug",
    { count: "exact" }
  )
  .eq("podcast_id", podcastId)
  .order("date_published", { ascending: false, nullsFirst: false })
  .range((page - 1) * limit, page * limit - 1);

if (!dbError && (count ?? 0) > 0) {
  const total_count = count ?? 0;
  const total_pages = Math.ceil(total_count / limit);
  res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=60");
  return res.status(200).json(
    successResponse({
      episodes: (dbEpisodes ?? []).map((e) => ({
        guid: e.guid,
        title: e.title,
        description: e.description ?? undefined,
        date_published: e.date_published ?? undefined,
        duration: e.duration_seconds ?? undefined,
        audio_url: e.audio_url ?? undefined,
        episode_url: e.episode_url ?? undefined,
        image_url: e.image_url ?? undefined,
        slug: e.slug, // additive — existing consumers ignore it; new UIs link to episode pages
      })),
      pagination: { page, limit, total_count, total_pages, has_more: page < total_pages },
    })
  );
}
// fall through to the existing live RSS parse for unsynced podcasts
```

- [ ] **Step 2: Run the full episode test suite + typecheck + lint**

```bash
npm test -- __tests__/lib/episodes/ __tests__/schemas/episode.test.ts
npx tsc --noEmit
npx eslint lib/episodes/ components/episode/ hooks/useEpisode*.ts --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to .
```
Expected: all pass. Fix anything tsc surfaces across the whole feature (this is the once-at-the-end typecheck).

- [ ] **Step 3: Commit**

```bash
git add "pages/api/v2/podcasts/[id]/episodes-rss.ts"
git commit -m "feat(episodes): serve episodes-rss from the table with live-parse fallback"
```

---

## Out of scope for this plan (Plan 2: AI pipeline)

Transcript pipeline + ASR, takeaways/chapters, entity extraction + hover cards, multi-model fact-checks, `episode_jobs` + the Railway worker, "Generate breakdown" button, admin seeding-tracker registration (depends on which AI sections exist), etched share-card images for ratings/takeaways (rides share-template work), Apple show-rating chip (iTunes Lookup caching). The spec's seeding-tracker CLAUDE.md requirement attaches to the AI sections, so it lands in Plan 2.

## Verification checklist (end of plan)

- [ ] `npm test -- __tests__/lib/episodes/ __tests__/schemas/episode.test.ts` — all green
- [ ] `npx tsc --noEmit` — clean
- [ ] Page renders for a synced podcast episode; `?t=90` seeks the player
- [ ] Rating → aggregate updates → share prompt appears
- [ ] Favorite → appears on own `/profiles/[username]` page
- [ ] Timestamped comment chip seeks the player
- [ ] `curl localhost:3000/sitemap-episodes.xml` returns episode URLs
