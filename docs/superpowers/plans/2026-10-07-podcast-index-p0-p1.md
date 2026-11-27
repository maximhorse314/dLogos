# Podcast Index P0 + P1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove the inputs for the podcast index (gold set, tracked shows, transcription vendor), then make ops-runner the single owner of feed ingestion with near-real-time detection of new episodes on the tracked shows.

**Architecture:** A new ops-runner process (`RUN_MODE=poll`) claims due feeds from a `podcast_tracking` table with FOR UPDATE SKIP LOCKED, fetches them with conditional GET at each host's cache interval, parses them with a port of the app's RSS parser, and diffs them into `episodes` (stamping `first_seen_at`). Hosts that offer WebSub push to an ops-runner callback. The Next app stops parsing feeds and asks ops-runner to sync instead.

**Tech Stack:** TypeScript, Express (ops-runner), node-html-parser, Supabase Postgres (pgTAP), Jest (ops-runner via ts-jest, app via next/jest), Next.js App Router + Pages API routes, PM2 on the DigitalOcean droplet.

**Spec:** `docs/superpowers/specs/2026-10-07-podcast-index-design.md` (rulings R1–R10; this plan implements §11 phases P0 and P1). Architecture doc: `docs/architecture/podcast-index.md`.

**Later phases:** P2 (transcription in ops-runner + worker cutover), P3 (speakers), P4 (backfill), P5 (surfaces + notifications), P6 (subjects + search) each get their own plan after the previous gate passes, because P0's results (vendor, gold-set thresholds) change their details.

## Deviations from the spec (decided while planning)

- **Slug helper stays in ops-runner** (`ops-runner/src/podcastIndex/feeds/slug.ts`), not a new shared `constants/episodeSlug.ts` (spec §5.3): after Task 15 the app mints no slugs, so a shared contract file would have one consumer. Move it to `constants/` if the app ever mints slugs again.
- **`select-tracked` lives in ops-runner** (`ops-runner/src/scripts/podcast-index/selectTracked.ts`), not root `scripts/` (spec §9): it reuses ops-runner's Supabase client, feed fetcher and parser, and its pure ranking is tested with the rest of the index.
- **Heartbeat at `GET /health/index`, not inside `GET /health`** (spec §7): releases and deploys gate on `/health`; it stays free of database reads.
- **WebSub subscribe and renew run in the index process** (at start, then every 6 h, renewing leases within 2 days of expiry), not as a `websub-subscribe` background job (spec §5.2). Same behaviour, no extra job type. The 15-minute safety poll applies only once a subscription is confirmed.
- **`podcast_tracking.websub_topic`** is added (spec §4.1 lists only `websub_hub`): the callback must check a hub's challenge against the exact topic we subscribed.
- **The episode list waits for a sync on a never-synced show** (`episodes-rss`, spec §5.3 says wait only for an unknown episode slug): without it, every never-synced show's first view would lose the list the old live parse showed. ops-runner caps concurrent syncs and remembers dead feeds, so this cannot flood the droplet.

## Global Constraints

- Work on branch `feature/podcast-index` off `origin/develop`, in a `.claude/worktrees/` worktree; PRs target `develop`.
- **No git commit or push without Ankit's go** (repo rule). Each task ends with a commit step listing its files; run it only when told to commit.
- Migrations: applied to a Supabase **preview branch** only; **@arnob reviews every migration before any shared database** (n13); run `npm run migrations:check-order` **after** committing (it reads committed trees, g103). Never run SQL against staging or production directly.
- Shared contract files (`schemas/**`, `constants/**` shared with ops-runner) import **only zod**, are re-exported in `ops-runner/src/shared.ts` and listed in `ops-runner/tsconfig.json` `include` (both build-enforced).
- ops-runner: TDD; before every commit run `cd ops-runner && npm test && npm run typecheck` (CI for ops-runner is manual-dispatch only, g94).
- App: `npx tsc --noEmit`, eslint on changed files, jest on affected suites; `next build` for page-level changes (g149).
- API responses use `{ success, data, message, error }`; `error` is a stable code, never a raw driver or exception message.
- Settings read from `app_configs.podcast_index_settings` **fail closed** (missing/invalid = everything off).
- Feed requests send exactly `User-Agent: dLogosIndexer/1.0 (+https://dlogos.xyz/bot)`.
- New tables read by app code need a demo-mode fixture or an `OUT_OF_DEMO_SCOPE` entry, with `.from("table_name")` written as a string literal (g247).
- Anything that touches production (droplet env, PM2, enabling settings) waits for Ankit's explicit go at that step.
- P0 one-time spend ceiling: $25 (bake-off).
- zsh: quote paths containing `[` (e.g. `'pages/api/v2/podcasts/[id]/episodes-rss.ts'`); never use a variable named `path`.

## Review Focus

1. **A feed with more than 1,000 episodes** (Rogan has ~2,500): reading existing episodes must page past PostgREST's 1,000-row cap, or every old episode looks new and is re-inserted. Test: Task 9 adapter paging test.
2. **A feed that answers 200 with an HTML page** (Cloudflare challenge, host error page): must record `parse_failed`, back off, and touch no episodes. Test: Task 11 checker test.
3. **A host migration that changes every guid** (Libsyn → Megaphone): one check inserts the whole catalog again. Must be flagged `bulk`, must not stamp `last_new_episode_at`, and must not count toward latency. Test: Task 9 planner `bulk` test + Task 18 latency script filter.
4. **The on-demand sync and the checker syncing one podcast at the same moment**: the second insert hits UNIQUE(podcast_id, guid); must be treated as already inserted, not an error. Test: Task 9 adapter 23505 test.
5. **A permanently redirected feed** (301 to a new host): host family and poll interval must follow the final URL. Test: Task 11 patch test.

---

## File Structure

**P0 (ops-runner)**
- `ops-runner/src/podcastIndex/speakers/gold.ts`: gold-set schema + `evaluateLinks` (precision/recall).
- `ops-runner/src/podcastIndex/__fixtures__/gold/*.json`: the 30 labelled episodes (3 per pinned show).
- `ops-runner/src/podcastIndex/tracking/pinned.ts`: the 10 pinned backfill shows (R5) with confirmed Apple ids.
- `ops-runner/src/podcastIndex/tracking/select.ts`: pure ranking of the tracked set + Apple chart parsing.
- `ops-runner/src/scripts/podcast-index/selectTracked.ts`: dry-run proposal (P0), `--execute` (Task 17).
- `ops-runner/src/podcastIndex/bakeoff/score.ts`: pure name-accuracy and speaker scoring.
- `ops-runner/src/podcastIndex/bakeoff/vendors.ts`: Deepgram / AssemblyAI / ElevenLabs adapters for the bake-off.
- `ops-runner/src/scripts/podcast-index/sttBakeoff.ts`: runs the bake-off.

**P1 shared**
- `schemas/podcast-index/settings.ts`, `schemas/podcast-index/index.ts`: settings schema + fail-closed parser.

**P1 database**
- `supabase/migrations/20261012130000_podcast_index_tracking.sql`
- `supabase/tests/database/podcast_index/tracking.test.sql`

**P1 ops-runner**
- `ops-runner/src/podcastIndex/feeds/schedule.ts`: host family, poll interval, backoff (pure).
- `ops-runner/src/podcastIndex/feeds/slug.ts`: episode slugs (moved from `lib/episodes/slug.ts`).
- `ops-runner/src/podcastIndex/feeds/parse.ts`: RSS/Atom parser (port, full descriptions, hub, persons).
- `ops-runner/src/podcastIndex/feeds/ingest.ts`: pure diff planner + `ingestFeed`.
- `ops-runner/src/podcastIndex/feeds/db.ts`: Supabase adapter for episodes (`FeedDb`).
- `ops-runner/src/podcastIndex/feeds/fetchFeed.ts`: conditional GET.
- `ops-runner/src/podcastIndex/feeds/tracking.ts`: `TrackingRepo` (claim + record) + `buildCheckPatch`.
- `ops-runner/src/podcastIndex/feeds/checker.ts`: claim loop.
- `ops-runner/src/podcastIndex/feeds/websub.ts`: secrets, signatures, subscribe, lease renewal.
- `ops-runner/src/podcastIndex/settings.ts`, `heartbeat.ts`, `process.ts`: index process.
- `ops-runner/src/http/routes/podcastIndex.ts`: `POST /podcasts/:id/sync`.
- `ops-runner/src/http/routes/websub.ts`: WebSub callback (GET verify, POST content).
- `ops-runner/src/http/routes/health.ts`: adds `GET /health/index`.
- Modified: `ops-runner/src/main.ts`, `config.ts`, `http/server.ts`, `shared.ts`, `tsconfig.json`, `package.json`, `ecosystem.config.cjs`, `deploy/deploy.sh`, `services/podchaser/resolveEpisodeVideos.ts`.

**P1 app**
- `services/opsRunner/client.ts`: `requestEpisodesSync`.
- `lib/episodes/syncPolicy.ts`: `isSyncStale`, `shouldBackgroundSyncEpisodes` (moved out of `feedSync.ts`).
- `lib/episodes/excerpt.ts`: `episodeExcerpt`.
- Modified: `pages/api/v2/podcasts/[id]/episodes-rss.ts`, `pages/api/v2/podcasts/[id]/episodes-sync.ts`, `pages/api/v2/partner/episodes/process.ts`, `pages/api/v2/partner/episodes/latest.ts`, `pages/api/v2/admin/episodes/sync-watched.ts`, `app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/loaders.ts`, `app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/metadata.ts`, `lib/episodes/loadEpisodePage.ts`, `scripts/episodes/seedVideoWatchlist.ts`, `mocks/demo/OUT_OF_DEMO_SCOPE.ts`.
- Deleted: `lib/episodes/feedSync.ts`, `lib/episodes/rssParser.ts`, `lib/episodes/slug.ts` and their tests.

---

# Phase 0: prove the inputs

### Task 1: Gold set format, evaluator, and the 30 labelled episodes

**Files:**
- Create: `ops-runner/src/podcastIndex/speakers/gold.ts`
- Create: `ops-runner/src/podcastIndex/__fixtures__/gold/` (10 JSON files, one per pinned show)
- Test: `ops-runner/src/__tests__/podcastIndexGold.test.ts`

**Interfaces:**
- Produces: `SPEAKER_ROLES`, `SpeakerRole`, `GoldEpisodeSchema`, `GoldFileSchema`, `GoldEpisode`, `PredictedEpisode`, `evaluateLinks(gold, predicted): LinkReport`, `loadGoldSet(dir): GoldEpisode[]`. P3 uses `evaluateLinks` as its precision gate; Task 3 reads `loadGoldSet`.

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexGold.test.ts
import path from "path";
import {
  GoldEpisodeSchema,
  evaluateLinks,
  loadGoldSet,
  type GoldEpisode,
  type PredictedEpisode,
} from "../podcastIndex/speakers/gold";

const ep = (guid: string, speakers: GoldEpisode["speakers"]): GoldEpisode => ({
  podcastSlug: "show",
  episodeGuid: guid,
  title: "T",
  audioUrl: "https://audio.example/a.mp3",
  publishedAt: "2026-10-01T10:00:00Z",
  format: "interview",
  speakers,
  labelledBy: "ankit",
  labelledAt: "2026-10-08",
});

describe("evaluateLinks", () => {
  const gold = [
    ep("g1", [
      { name: "Joe Rogan", role: "host", profileSlug: "joe-rogan" },
      { name: "Jane Doe", role: "guest", profileSlug: "jane-doe" },
      { name: "Jamie Vernon", role: "producer", profileSlug: null },
    ]),
  ];

  it("counts a correct link and a wrong link", () => {
    const predicted: PredictedEpisode[] = [
      {
        episodeGuid: "g1",
        speakers: [
          { name: "Joe Rogan", role: "host", profileSlug: "joe-rogan" },
          { name: "Jane Doe", role: "guest", profileSlug: "jane-doe-2" },
        ],
      },
    ];
    const r = evaluateLinks(gold, predicted);
    expect(r.predictedLinks).toBe(2);
    expect(r.correctLinks).toBe(1);
    expect(r.goldLinks).toBe(2);
    expect(r.precision).toBe(0.5);
    expect(r.recall).toBe(0.5);
    expect(r.falseLinks).toEqual([
      { episodeGuid: "g1", name: "Jane Doe", predicted: "jane-doe-2", expected: "jane-doe" },
    ]);
  });

  it("counts a profile linked twice in one episode once", () => {
    const predicted: PredictedEpisode[] = [
      {
        episodeGuid: "g1",
        speakers: [
          { name: "Joe Rogan", role: "host", profileSlug: "joe-rogan" },
          { name: "Joe", role: "unknown", profileSlug: "joe-rogan" },
        ],
      },
    ];
    expect(evaluateLinks(gold, predicted).predictedLinks).toBe(1);
  });

  it("reports episodes with no prediction and treats no links as perfect precision", () => {
    const r = evaluateLinks(gold, []);
    expect(r.missingEpisodes).toEqual(["g1"]);
    expect(r.precision).toBe(1);
    expect(r.recall).toBe(0);
  });
});

describe("GoldEpisodeSchema", () => {
  it("rejects an unknown role", () => {
    const bad = { ...ep("g", [{ name: "Joe Rogan", role: "host", profileSlug: null }]) };
    (bad.speakers[0] as { role: string }).role = "cohost";
    expect(GoldEpisodeSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects an episode with no speakers", () => {
    expect(GoldEpisodeSchema.safeParse(ep("g", [])).success).toBe(false);
  });
});

describe("the committed gold set", () => {
  const dir = path.join(__dirname, "../podcastIndex/__fixtures__/gold");

  it("has 30 valid episodes, 3 per pinned show, no duplicate guids", () => {
    const set = loadGoldSet(dir);
    expect(set).toHaveLength(30);
    const perShow = new Map<string, number>();
    for (const e of set) perShow.set(e.podcastSlug, (perShow.get(e.podcastSlug) ?? 0) + 1);
    expect([...perShow.values()].every((n) => n === 3)).toBe(true);
    expect(new Set(set.map((e) => e.episodeGuid)).size).toBe(30);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexGold.test.ts`
Expected: FAIL with "Cannot find module '../podcastIndex/speakers/gold'".

- [ ] **Step 3: Write the implementation**

```ts
// ops-runner/src/podcastIndex/speakers/gold.ts
// The hand-labelled gold set for speaker resolution (spec §11 P0/P3). P3's
// precision gate (>= 98%) is measured with evaluateLinks against these files.
import fs from "fs";
import path from "path";
import { z } from "zod";

export const SPEAKER_ROLES = [
  "host", "guest", "panelist", "correspondent", "moderator", "narrator",
  "announcer", "soundbite", "audience", "advertiser", "producer", "unknown",
] as const;
export type SpeakerRole = (typeof SPEAKER_ROLES)[number];

export const GoldSpeakerSchema = z.object({
  name: z.string().min(3),
  role: z.enum(SPEAKER_ROLES),
  /** Production profile slug, or null when the person has no dLogos profile. */
  profileSlug: z.string().min(1).nullable(),
});

export const GoldEpisodeSchema = z.object({
  podcastSlug: z.string().min(1),
  episodeGuid: z.string().min(1),
  title: z.string().min(1),
  audioUrl: z.string().url(),
  publishedAt: z.string().datetime({ offset: true }),
  format: z.enum(["interview", "panel", "cohost", "narrative"]),
  speakers: z.array(GoldSpeakerSchema).min(1),
  labelledBy: z.string().min(1),
  labelledAt: z.string().min(1),
});
export const GoldFileSchema = z.array(GoldEpisodeSchema).min(1);
export type GoldEpisode = z.infer<typeof GoldEpisodeSchema>;

export interface PredictedSpeaker {
  name: string;
  role: SpeakerRole;
  profileSlug: string | null;
}
export interface PredictedEpisode {
  episodeGuid: string;
  speakers: PredictedSpeaker[];
}
export interface FalseLink {
  episodeGuid: string;
  name: string;
  predicted: string;
  expected: string | null;
}
export interface LinkReport {
  predictedLinks: number;
  correctLinks: number;
  goldLinks: number;
  precision: number;
  recall: number;
  falseLinks: FalseLink[];
  missingEpisodes: string[];
}

const fold = (s: string) =>
  s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Link-level precision/recall: a link is (episode, profile). Names never count, only profiles. */
export function evaluateLinks(gold: GoldEpisode[], predicted: PredictedEpisode[]): LinkReport {
  const byGuid = new Map(predicted.map((p) => [p.episodeGuid, p]));
  let predictedLinks = 0;
  let correctLinks = 0;
  let goldLinks = 0;
  const falseLinks: FalseLink[] = [];
  const missingEpisodes: string[] = [];

  for (const g of gold) {
    const goldSlugs = new Set(g.speakers.map((s) => s.profileSlug).filter((s): s is string => !!s));
    goldLinks += goldSlugs.size;
    const p = byGuid.get(g.episodeGuid);
    if (!p) {
      missingEpisodes.push(g.episodeGuid);
      continue;
    }
    const seen = new Set<string>();
    for (const s of p.speakers) {
      if (!s.profileSlug || seen.has(s.profileSlug)) continue;
      seen.add(s.profileSlug);
      predictedLinks++;
      if (goldSlugs.has(s.profileSlug)) {
        correctLinks++;
      } else {
        const expected = g.speakers.find((gs) => fold(gs.name) === fold(s.name))?.profileSlug ?? null;
        falseLinks.push({ episodeGuid: g.episodeGuid, name: s.name, predicted: s.profileSlug, expected });
      }
    }
  }

  return {
    predictedLinks,
    correctLinks,
    goldLinks,
    precision: predictedLinks === 0 ? 1 : correctLinks / predictedLinks,
    recall: goldLinks === 0 ? 1 : correctLinks / goldLinks,
    falseLinks,
    missingEpisodes,
  };
}

/** Every *.json file in `dir`, each a GoldFileSchema array, flattened. Throws on an invalid file. */
export function loadGoldSet(dir: string): GoldEpisode[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .flatMap((f) => GoldFileSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))));
}
```

- [ ] **Step 4: Run the unit tests**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexGold.test.ts -t "evaluateLinks|GoldEpisodeSchema"`
Expected: PASS (5 tests). "the committed gold set" still fails until Step 5.

- [ ] **Step 5: Label the 30 episodes**

The set is the 3 most recent episodes, published before 2026-10-08, of each pinned show (Task 2's `pinned.ts`). For each show create `ops-runner/src/podcastIndex/__fixtures__/gold/<prod-podcast-slug>.json`:

```json
[
  {
    "podcastSlug": "the-joe-rogan-experience-684639a4",
    "episodeGuid": "<bare guid from the RSS item>",
    "title": "<episode title>",
    "audioUrl": "<enclosure url>",
    "publishedAt": "2026-10-03T17:00:00Z",
    "format": "interview",
    "speakers": [
      { "name": "Joe Rogan", "role": "host", "profileSlug": "<prod slug or null>" },
      { "name": "<guest full name>", "role": "guest", "profileSlug": "<prod slug or null>" }
    ],
    "labelledBy": "<who checked it>",
    "labelledAt": "2026-10-08"
  }
]
```

Rules for labellers:
- List everyone who speaks for more than 2 minutes, plus announcers and ad voices if they speak at all (`announcer`, `advertiser`).
- `profileSlug` is the **production** slug (dlogos.xyz/profiles/<slug>); look it up on the site. `null` when the person has no profile. Never guess a slug.
- `format`: `interview` (host + guest), `panel` (3+ regulars, e.g. All-In), `cohost` (two regular hosts), `narrative` (one narrator).
- Get the guid and enclosure URL from the show's RSS feed (bare guid, no CDATA).
- Verify names by listening to the intro or watching the episode's YouTube video.

An agent may draft the files from titles, descriptions and the RSS feed; a person verifies every speaker before `labelledBy` is set.

- [ ] **Step 6: Run the whole suite**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexGold.test.ts && npm run typecheck`
Expected: PASS (6 tests), typecheck clean.

- [ ] **Step 7: Commit (on Ankit's go)**

```bash
git add ops-runner/src/podcastIndex/speakers/gold.ts ops-runner/src/podcastIndex/__fixtures__/gold ops-runner/src/__tests__/podcastIndexGold.test.ts
git commit -m "feat(podcast-index): gold set for speaker resolution, with evaluator"
```

---

### Task 2: Tracked-show proposal (dry run)

**Files:**
- Create: `ops-runner/src/podcastIndex/tracking/pinned.ts`
- Create: `ops-runner/src/podcastIndex/tracking/select.ts`
- Create: `ops-runner/src/scripts/podcast-index/selectTracked.ts`
- Test: `ops-runner/src/__tests__/podcastIndexSelect.test.ts`

**Interfaces:**
- Produces: `PINNED_BACKFILL_SHOWS: ReadonlyArray<{ label: string; term: string; itunesId: number | null }>`, `parseAppleChart(json: unknown): number[]`, `bestChartPositions(charts: number[][]): Map<number, number>`, `proposeTrackedSet(input: ProposalInput): ProposalResult` with `TrackedProposal { podcastId, name, feedUrl, rank, reason: "manual" | "nominations" | "chart" }`. Task 17 adds `--execute` to the script.

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexSelect.test.ts
import { bestChartPositions, parseAppleChart, proposeTrackedSet, type ProposalPodcast } from "../podcastIndex/tracking/select";

const pod = (id: string, feed: string | null = `https://feeds.example/${id}`): ProposalPodcast => ({
  podcastId: id,
  name: `Show ${id}`,
  feedUrl: feed,
});

describe("parseAppleChart", () => {
  it("reads the iTunes RSS JSON entries in order", () => {
    const json = { feed: { entry: [{ id: { attributes: { "im:id": "360084272" } } }, { id: { attributes: { "im:id": "1434243584" } } }] } };
    expect(parseAppleChart(json)).toEqual([360084272, 1434243584]);
  });

  it("returns an empty list for a malformed payload", () => {
    expect(parseAppleChart({ nope: true })).toEqual([]);
    expect(parseAppleChart(null)).toEqual([]);
  });
});

describe("bestChartPositions", () => {
  it("keeps each show's best (lowest) position across charts", () => {
    const best = bestChartPositions([[1, 2, 3], [3, 1]]);
    expect(best.get(1)).toBe(1);
    expect(best.get(3)).toBe(1);
    expect(best.get(2)).toBe(2);
  });
});

describe("proposeTrackedSet", () => {
  it("puts pinned first, then nomination demand up to its slots, then chart fill to the total", () => {
    const r = proposeTrackedSet({
      pinned: [pod("p1"), pod("p2")],
      demand: [{ podcast: pod("d1"), voters: 5 }, { podcast: pod("d2"), voters: 50 }, { podcast: pod("p1"), voters: 99 }],
      chart: [{ podcast: pod("c2"), bestPosition: 9 }, { podcast: pod("c1"), bestPosition: 2 }, { podcast: pod("d2"), bestPosition: 1 }],
      demandSlots: 2,
      total: 5,
    });
    expect(r.tracked.map((t) => [t.podcastId, t.reason, t.rank])).toEqual([
      ["p1", "manual", 1],
      ["p2", "manual", 2],
      ["d2", "nominations", 3],
      ["d1", "nominations", 4],
      ["c1", "chart", 5],
    ]);
  });

  it("skips shows with no feed and reports them, without using a slot", () => {
    const r = proposeTrackedSet({
      pinned: [],
      demand: [{ podcast: pod("d1", null), voters: 9 }, { podcast: pod("d2"), voters: 1 }],
      chart: [],
      demandSlots: 1,
      total: 10,
    });
    expect(r.tracked.map((t) => t.podcastId)).toEqual(["d2"]);
    expect(r.skippedNoFeed).toEqual(["Show d1"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexSelect.test.ts`
Expected: FAIL with "Cannot find module '../podcastIndex/tracking/select'".

- [ ] **Step 3: Write `select.ts`**

```ts
// ops-runner/src/podcastIndex/tracking/select.ts
// Pure ranking of the tracked set (spec §9, ruling R1): the 10 pinned shows,
// then the shows fans vote on most, then chart-ranked interview shows.

export type TrackedReason = "manual" | "nominations" | "chart";

export interface ProposalPodcast {
  podcastId: string;
  name: string;
  feedUrl: string | null;
}

export interface ProposalInput {
  pinned: ProposalPodcast[];
  demand: Array<{ podcast: ProposalPodcast; voters: number }>;
  chart: Array<{ podcast: ProposalPodcast; bestPosition: number }>;
  demandSlots: number;
  total: number;
}

export interface TrackedProposal {
  podcastId: string;
  name: string;
  feedUrl: string;
  rank: number;
  reason: TrackedReason;
}

export interface ProposalResult {
  tracked: TrackedProposal[];
  skippedNoFeed: string[];
}

/** iTunes legacy RSS JSON (`/us/rss/toppodcasts/limit=200[/genre=N]/json`) → Apple ids in chart order. */
export function parseAppleChart(json: unknown): number[] {
  const entries = (json as { feed?: { entry?: unknown } } | null)?.feed?.entry;
  if (!Array.isArray(entries)) return [];
  return entries
    .map((e) => Number((e as { id?: { attributes?: Record<string, string> } })?.id?.attributes?.["im:id"]))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** Best (1-based) position of each Apple id across several charts. */
export function bestChartPositions(charts: number[][]): Map<number, number> {
  const best = new Map<number, number>();
  for (const chart of charts) {
    chart.forEach((id, i) => {
      const pos = i + 1;
      const prev = best.get(id);
      if (prev === undefined || pos < prev) best.set(id, pos);
    });
  }
  return best;
}

export function proposeTrackedSet(input: ProposalInput): ProposalResult {
  const tracked: TrackedProposal[] = [];
  const seen = new Set<string>();
  const skippedNoFeed: string[] = [];

  const add = (p: ProposalPodcast, reason: TrackedReason): boolean => {
    if (seen.has(p.podcastId)) return false;
    seen.add(p.podcastId);
    if (!p.feedUrl) {
      skippedNoFeed.push(p.name);
      return false;
    }
    tracked.push({ podcastId: p.podcastId, name: p.name, feedUrl: p.feedUrl, rank: tracked.length + 1, reason });
    return true;
  };

  for (const p of input.pinned) add(p, "manual");

  const demand = [...input.demand].sort(
    (a, b) => b.voters - a.voters || a.podcast.name.localeCompare(b.podcast.name),
  );
  let demandTaken = 0;
  for (const d of demand) {
    if (tracked.length >= input.total || demandTaken >= input.demandSlots) break;
    if (add(d.podcast, "nominations")) demandTaken++;
  }

  const chart = [...input.chart].sort(
    (a, b) => a.bestPosition - b.bestPosition || a.podcast.name.localeCompare(b.podcast.name),
  );
  for (const c of chart) {
    if (tracked.length >= input.total) break;
    add(c.podcast, "chart");
  }

  return { tracked, skippedNoFeed };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexSelect.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Write `pinned.ts` and resolve the Apple ids**

```ts
// ops-runner/src/podcastIndex/tracking/pinned.ts
// Ruling R5: the 10 shows backfilled at launch (last 30 days). They are always
// tracked in the realtime tier (reason 'manual'), whatever the ranking says.
// itunesId is filled in once from `selectTracked.ts --resolve-pinned` after a
// person confirms each match; a null id makes the script stop.
export const PINNED_BACKFILL_SHOWS: ReadonlyArray<{ label: string; term: string; itunesId: number | null }> = [
  { label: "The Joe Rogan Experience", term: "The Joe Rogan Experience", itunesId: null },
  { label: "Call Her Daddy", term: "Call Her Daddy Alex Cooper", itunesId: null },
  { label: "All-In", term: "All-In Chamath Jason Sacks Friedberg", itunesId: null },
  { label: "Lex Fridman Podcast", term: "Lex Fridman Podcast", itunesId: null },
  { label: "Dwarkesh Podcast", term: "Dwarkesh Podcast", itunesId: null },
  { label: "Relentless", term: "Relentless podcast", itunesId: null },
  { label: "Founders", term: "Founders David Senra", itunesId: null },
  { label: "The PBD Podcast", term: "PBD Podcast Patrick Bet-David", itunesId: null },
  { label: "Flagrant", term: "Flagrant Andrew Schulz", itunesId: null },
  { label: "The Shawn Ryan Show", term: "Shawn Ryan Show", itunesId: null },
];
```

"Relentless" is ambiguous on Apple; the resolve step prints candidates and Ankit picks.

- [ ] **Step 6: Write the script**

```ts
// ops-runner/src/scripts/podcast-index/selectTracked.ts
// Tracked-set proposal (spec §9). Reads only. Prints the proposal for review.
//
//   cd ops-runner
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx src/scripts/podcast-index/selectTracked.ts --resolve-pinned
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx src/scripts/podcast-index/selectTracked.ts
//
// Point it at PRODUCTION data only with credentials Ankit supplies for the run
// (read-only queries). Task 17 adds --execute.
import fs from "fs";
import path from "path";
import { getSupabase } from "../../services/supabase";
import { PINNED_BACKFILL_SHOWS } from "../../podcastIndex/tracking/pinned";
import {
  bestChartPositions,
  parseAppleChart,
  proposeTrackedSet,
  type ProposalPodcast,
} from "../../podcastIndex/tracking/select";

const UA = "dLogosIndexer/1.0 (+https://dlogos.xyz/bot)";
const TOTAL = 100;
const DEMAND_SLOTS = 50;
const DEMAND_DAYS = 365;
// US podcast genre charts the 250-show watchlist was built from (minus fiction, kids, true crime).
const GENRES = [1324, 1489, 1321, 1303, 1318, 1512, 1304, 1545, 1533, 1487, 1301, 1309, 1502, 1314, 1511];

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return res.json();
}

async function resolvePinnedCandidates(): Promise<void> {
  for (const show of PINNED_BACKFILL_SHOWS) {
    const json = (await getJson(
      `https://itunes.apple.com/search?media=podcast&entity=podcast&limit=3&term=${encodeURIComponent(show.term)}`,
    )) as { results?: Array<{ collectionId: number; collectionName: string; artistName: string; feedUrl?: string }> };
    console.log(`\n${show.label}`);
    for (const r of json.results ?? []) {
      console.log(`  ${r.collectionId}  ${r.collectionName}  (${r.artistName})  ${r.feedUrl ?? "no feed"}`);
    }
  }
}

async function podcastsByItunes(ids: number[]): Promise<Map<number, ProposalPodcast>> {
  const db = getSupabase();
  const out = new Map<number, ProposalPodcast>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db
      .from("podcasts")
      .select("id, name, feed_url, itunes_id")
      .in("itunes_id", ids.slice(i, i + 200));
    if (error) throw new Error(`podcasts by itunes_id: ${error.code}`);
    for (const r of data ?? []) {
      out.set(r.itunes_id as number, { podcastId: r.id as string, name: r.name as string, feedUrl: (r.feed_url as string) ?? null });
    }
  }
  return out;
}

async function demandRows(): Promise<Array<{ podcastId: string; voters: number }>> {
  const db = getSupabase();
  const since = new Date(Date.now() - DEMAND_DAYS * 86_400_000).toISOString();
  const voters = new Map<string, Set<string>>();
  let lastId: string | null = null;
  for (;;) {
    let q = db
      .from("nomination_signatures")
      .select("id, podcast_id, signer_id, email")
      .gte("created_at", since)
      .order("id", { ascending: true })
      .limit(1000);
    if (lastId) q = q.gt("id", lastId);
    const { data, error } = await q;
    if (error) throw new Error(`nomination_signatures: ${error.code}`);
    const rows = data ?? [];
    for (const r of rows) {
      const set = voters.get(r.podcast_id as string) ?? new Set<string>();
      // A voter is a profile, or (signed out) an email. Emails are read, never printed.
      set.add((r.signer_id as string | null) ?? `email:${String(r.email).trim().toLowerCase()}`);
      voters.set(r.podcast_id as string, set);
    }
    if (rows.length < 1000) break;
    lastId = rows[rows.length - 1].id as string;
  }
  return [...voters.entries()].map(([podcastId, s]) => ({ podcastId, voters: s.size }));
}

async function podcastsById(ids: string[]): Promise<Map<string, ProposalPodcast>> {
  const db = getSupabase();
  const out = new Map<string, ProposalPodcast>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from("podcasts").select("id, name, feed_url").in("id", ids.slice(i, i + 200));
    if (error) throw new Error(`podcasts by id: ${error.code}`);
    for (const r of data ?? []) {
      out.set(r.id as string, { podcastId: r.id as string, name: r.name as string, feedUrl: (r.feed_url as string) ?? null });
    }
  }
  return out;
}

async function main(): Promise<void> {
  if (process.argv.includes("--resolve-pinned")) {
    await resolvePinnedCandidates();
    return;
  }

  const missing = PINNED_BACKFILL_SHOWS.filter((s) => s.itunesId === null);
  if (missing.length) throw new Error(`Pinned shows without a confirmed itunesId: ${missing.map((s) => s.label).join(", ")}`);
  const pinnedIds = PINNED_BACKFILL_SHOWS.map((s) => s.itunesId as number);
  const pinnedMap = await podcastsByItunes(pinnedIds);
  const pinned = pinnedIds.map((id, i) => {
    const p = pinnedMap.get(id);
    if (!p?.feedUrl) throw new Error(`Pinned show ${PINNED_BACKFILL_SHOWS[i].label} (${id}) is not in podcasts or has no feed`);
    return p;
  });

  const demandRaw = await demandRows();
  const demandPods = await podcastsById(demandRaw.map((d) => d.podcastId));
  const demand = demandRaw
    .filter((d) => demandPods.has(d.podcastId))
    .map((d) => ({ podcast: demandPods.get(d.podcastId) as ProposalPodcast, voters: d.voters }));

  const charts = [parseAppleChart(await getJson("https://itunes.apple.com/us/rss/toppodcasts/limit=200/json"))];
  for (const g of GENRES) {
    charts.push(parseAppleChart(await getJson(`https://itunes.apple.com/us/rss/toppodcasts/limit=200/genre=${g}/json`)));
  }
  const best = bestChartPositions(charts);
  const watchlist = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../../../../scripts/episodes/video-watchlist.json"), "utf8"),
  ) as Array<{ apple_id: number | string }>;
  const watchIds = watchlist.map((w) => Number(w.apple_id)).filter((n) => Number.isInteger(n));
  const watchPods = await podcastsByItunes(watchIds);
  const chart = watchIds
    .filter((id) => watchPods.has(id))
    .map((id) => ({ podcast: watchPods.get(id) as ProposalPodcast, bestPosition: best.get(id) ?? Number.MAX_SAFE_INTEGER }));

  const result = proposeTrackedSet({ pinned, demand, chart, demandSlots: DEMAND_SLOTS, total: TOTAL });
  const voterById = new Map(demandRaw.map((d) => [d.podcastId, d.voters]));
  console.log("rank\treason\tvoters\tname\tfeed");
  for (const t of result.tracked) {
    console.log(`${t.rank}\t${t.reason}\t${voterById.get(t.podcastId) ?? 0}\t${t.name}\t${t.feedUrl}`);
  }
  if (result.skippedNoFeed.length) console.log(`\nSkipped (no feed): ${result.skippedNoFeed.join(", ")}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
```

- [ ] **Step 7: Resolve the pinned ids with Ankit**

Run (local credentials for the database Ankit names; never print key values): `cd ops-runner && npx tsx src/scripts/podcast-index/selectTracked.ts --resolve-pinned`
Show Ankit the three candidates per show. Write each confirmed `collectionId` into `itunesId` in `pinned.ts`. Ask Ankit which "Relentless" he means.

- [ ] **Step 8: Produce the proposal for sign-off**

Run: `cd ops-runner && npx tsx src/scripts/podcast-index/selectTracked.ts > ../.claude/podcast-index-proposal.tsv`
Expected: 100 rows, the 10 pinned shows first. Share the TSV with Ankit. **P0 gate item: Ankit approves the list.**

- [ ] **Step 9: Typecheck and commit (on Ankit's go)**

```bash
cd ops-runner && npm test -- podcastIndexSelect && npm run typecheck
git add ops-runner/src/podcastIndex/tracking ops-runner/src/scripts/podcast-index/selectTracked.ts ops-runner/src/__tests__/podcastIndexSelect.test.ts
git commit -m "feat(podcast-index): tracked-show proposal (pinned, nomination demand, chart fill)"
```

---

### Task 3: Transcription bake-off

**Files:**
- Create: `ops-runner/src/podcastIndex/bakeoff/score.ts`
- Create: `ops-runner/src/podcastIndex/bakeoff/vendors.ts`
- Create: `ops-runner/src/scripts/podcast-index/sttBakeoff.ts`
- Modify: `ops-runner/.gitignore` (create if absent): add `.bakeoff/`
- Test: `ops-runner/src/__tests__/podcastIndexBakeoffScore.test.ts`

**Interfaces:**
- Consumes: `loadGoldSet`, `GoldEpisode` (Task 1).
- Produces: `nameAccuracy(text, names): NameAccuracy`, `speakerShares(utterances): SpeakerSummary`, vendor functions `deepgram`, `assemblyai`, `elevenlabs` returning `VendorResult`. Used only by the bake-off script.

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexBakeoffScore.test.ts
import { levenshtein, nameAccuracy, speakerShares } from "../podcastIndex/bakeoff/score";

describe("levenshtein", () => {
  it("measures edit distance", () => {
    expect(levenshtein("fridman", "friedman")).toBe(1);
    expect(levenshtein("same", "same")).toBe(0);
  });
});

describe("nameAccuracy", () => {
  it("counts exact surname hits, near misses and full-name hits", () => {
    const text = "Lex Fridman here. Friedman asked. lex fridman again. Freedman too.";
    const r = nameAccuracy(text, ["Lex Fridman"]);
    expect(r.perName).toEqual([{ name: "Lex Fridman", exact: 2, near: 2, full: 2 }]);
    expect(r.accuracy).toBe(0.5);
  });

  it("is 1 when no name is mentioned at all", () => {
    expect(nameAccuracy("nothing here", ["Ada Lovelace"]).accuracy).toBe(1);
  });
});

describe("speakerShares", () => {
  it("returns speaker count and speaking-time shares, largest first", () => {
    const r = speakerShares([
      { speaker: "A", start: 0, end: 30, text: "x" },
      { speaker: "B", start: 30, end: 40, text: "y" },
      { speaker: "A", start: 40, end: 50, text: "z" },
    ]);
    expect(r.speakers).toBe(2);
    expect(r.shares).toEqual([0.8, 0.2]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexBakeoffScore.test.ts`
Expected: FAIL with "Cannot find module".

- [ ] **Step 3: Write `score.ts`**

```ts
// ops-runner/src/podcastIndex/bakeoff/score.ts
// Bake-off scoring (spec §10): names are what resolution depends on, so the
// headline metric is how often a vendor spells the known surnames right.

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
const tokens = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

export interface NameAccuracy {
  perName: Array<{ name: string; exact: number; near: number; full: number }>;
  /** exact / (exact + near) over all names; 1 when nothing was mentioned. */
  accuracy: number;
}

export function nameAccuracy(text: string, names: string[]): NameAccuracy {
  const words = tokens(text);
  const perName = names.map((name) => {
    const parts = tokens(name);
    const surname = parts[parts.length - 1];
    let exact = 0;
    let near = 0;
    let full = 0;
    words.forEach((w, i) => {
      if (w === surname) {
        exact++;
        if (parts.length > 1 && words[i - 1] === parts[parts.length - 2]) full++;
      } else if (surname.length >= 4 && w[0] === surname[0]) {
        const d = levenshtein(w, surname);
        if (d >= 1 && d <= 2) near++;
      }
    });
    return { name, exact, near, full };
  });
  const exact = perName.reduce((n, p) => n + p.exact, 0);
  const near = perName.reduce((n, p) => n + p.near, 0);
  return { perName, accuracy: exact + near === 0 ? 1 : exact / (exact + near) };
}

export interface Utterance {
  speaker: string;
  start: number;
  end: number;
  text: string;
}

export interface SpeakerSummary {
  speakers: number;
  shares: number[];
}

export function speakerShares(utterances: Utterance[]): SpeakerSummary {
  const time = new Map<string, number>();
  for (const u of utterances) time.set(u.speaker, (time.get(u.speaker) ?? 0) + Math.max(0, u.end - u.start));
  const total = [...time.values()].reduce((a, b) => a + b, 0);
  const shares = [...time.values()]
    .sort((a, b) => b - a)
    .map((t) => (total === 0 ? 0 : Math.round((t / total) * 100) / 100));
  return { speakers: time.size, shares };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexBakeoffScore.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Write `vendors.ts`**

```ts
// ops-runner/src/podcastIndex/bakeoff/vendors.ts
// Minimal vendor adapters for the P0 bake-off only (P2 builds the production
// client for whichever vendor wins). Model ids are flags because vendors rename
// them; Step 7 verifies every adapter on one short clip before the full run.
import type { Utterance } from "./score";

export interface VendorResult {
  vendor: string;
  text: string;
  utterances: Utterance[];
  elapsedMs: number;
}

export async function deepgram(audio: Buffer, opts: { apiKey: string; keyterms: string[] }): Promise<VendorResult> {
  const params = new URLSearchParams({ model: "nova-3", diarize: "true", smart_format: "true", paragraphs: "true", utterances: "true" });
  for (const k of opts.keyterms) params.append("keyterm", k);
  const t0 = Date.now();
  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: "POST",
    headers: { Authorization: `Token ${opts.apiKey}`, "Content-Type": "audio/mpeg" },
    body: audio,
  });
  if (!res.ok) throw new Error(`deepgram HTTP ${res.status}`);
  const json = (await res.json()) as {
    results?: { utterances?: Array<{ speaker: number; start: number; end: number; transcript: string }>; channels?: Array<{ alternatives?: Array<{ transcript?: string }> }> };
  };
  return {
    vendor: opts.keyterms.length ? "deepgram+keyterms" : "deepgram",
    text: json.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "",
    utterances: (json.results?.utterances ?? []).map((u) => ({ speaker: `S${u.speaker}`, start: u.start, end: u.end, text: u.transcript })),
    elapsedMs: Date.now() - t0,
  };
}

export async function assemblyai(audio: Buffer, opts: { apiKey: string; model: string; keyterms: string[] }): Promise<VendorResult> {
  const t0 = Date.now();
  const up = await fetch("https://api.assemblyai.com/v2/upload", { method: "POST", headers: { authorization: opts.apiKey }, body: audio });
  if (!up.ok) throw new Error(`assemblyai upload HTTP ${up.status}`);
  const { upload_url } = (await up.json()) as { upload_url: string };
  const create = await fetch("https://api.assemblyai.com/v2/transcript", {
    method: "POST",
    headers: { authorization: opts.apiKey, "content-type": "application/json" },
    body: JSON.stringify({ audio_url: upload_url, speaker_labels: true, speech_model: opts.model, keyterms_prompt: opts.keyterms }),
  });
  if (!create.ok) throw new Error(`assemblyai create HTTP ${create.status}: ${(await create.text()).slice(0, 200)}`);
  const { id } = (await create.json()) as { id: string };
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000));
    const poll = await fetch(`https://api.assemblyai.com/v2/transcript/${id}`, { headers: { authorization: opts.apiKey } });
    const json = (await poll.json()) as { status: string; text?: string; error?: string; utterances?: Array<{ speaker: string; start: number; end: number; text: string }> };
    if (json.status === "error") throw new Error(`assemblyai: ${json.error ?? "error"}`);
    if (json.status === "completed") {
      return {
        vendor: `assemblyai:${opts.model}`,
        text: json.text ?? "",
        utterances: (json.utterances ?? []).map((u) => ({ speaker: u.speaker, start: u.start / 1000, end: u.end / 1000, text: u.text })),
        elapsedMs: Date.now() - t0,
      };
    }
  }
}

export async function elevenlabs(audio: Buffer, opts: { apiKey: string; model: string }): Promise<VendorResult> {
  const t0 = Date.now();
  const form = new FormData();
  form.append("model_id", opts.model);
  form.append("diarize", "true");
  form.append("file", new Blob([audio], { type: "audio/mpeg" }), "audio.mp3");
  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": opts.apiKey }, body: form });
  if (!res.ok) throw new Error(`elevenlabs HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { text?: string; words?: Array<{ text: string; start: number; end: number; speaker_id?: string; type?: string }> };
  const utterances: Utterance[] = [];
  for (const w of json.words ?? []) {
    if (w.type && w.type !== "word") continue;
    const speaker = w.speaker_id ?? "unknown";
    const last = utterances[utterances.length - 1];
    if (last && last.speaker === speaker) {
      last.end = w.end;
      last.text += ` ${w.text}`;
    } else {
      utterances.push({ speaker, start: w.start, end: w.end, text: w.text });
    }
  }
  return { vendor: `elevenlabs:${opts.model}`, text: json.text ?? "", utterances, elapsedMs: Date.now() - t0 };
}
```

- [ ] **Step 6: Write the script**

```ts
// ops-runner/src/scripts/podcast-index/sttBakeoff.ts
// P0 transcription bake-off (spec §10). Transcribes the first 30 minutes of two
// gold episodes per pinned show (20 episodes) with each vendor whose key is set,
// scores name spelling and speaker counts, and prints a table. Costs money:
// prints the estimate and needs --yes.
//
//   cd ops-runner
//   DEEPGRAM_API_KEY=... [ASSEMBLYAI_API_KEY=... ASSEMBLYAI_MODEL=...] [ELEVENLABS_API_KEY=... ELEVENLABS_MODEL=...] \
//     npx tsx src/scripts/podcast-index/sttBakeoff.ts [--clip-seconds 120] [--yes]
import fs from "fs";
import path from "path";
import { loadGoldSet, type GoldEpisode } from "../../podcastIndex/speakers/gold";
import { nameAccuracy, speakerShares } from "../../podcastIndex/bakeoff/score";
import { assemblyai, deepgram, elevenlabs, type VendorResult } from "../../podcastIndex/bakeoff/vendors";

const UA = "dLogosIndexer/1.0 (+https://dlogos.xyz/bot)";
const BYTES_PER_SECOND = 16_000; // 128 kbps MP3
const OUT = path.join(__dirname, "../../../.bakeoff");

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(name);
  return i >= 0 ? Number(process.argv[i + 1]) : fallback;
}

async function downloadHead(url: string, seconds: number): Promise<Buffer> {
  const bytes = seconds * BYTES_PER_SECOND;
  const res = await fetch(url, { headers: { "User-Agent": UA, Range: `bytes=0-${bytes - 1}` }, redirect: "follow" });
  if (!res.ok) throw new Error(`audio HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.subarray(0, bytes); // hosts that ignore Range send the whole file
}

/** Keyterms a production run would also have: the hosts, and gold names that appear in the title. */
function keytermsFor(ep: GoldEpisode): string[] {
  const title = ep.title.toLowerCase();
  return ep.speakers
    .filter((s) => s.role === "host" || title.includes(s.name.split(" ").pop()!.toLowerCase()))
    .map((s) => s.name);
}

async function main(): Promise<void> {
  const clip = arg("--clip-seconds", 1800);
  const gold = loadGoldSet(path.join(__dirname, "../../podcastIndex/__fixtures__/gold"));
  // Two per show: the gold files hold the three most recent, newest first.
  const perShow = new Map<string, GoldEpisode[]>();
  for (const e of gold) perShow.set(e.podcastSlug, [...(perShow.get(e.podcastSlug) ?? []), e]);
  const sample = [...perShow.values()].flatMap((eps) => eps.slice(0, 2));
  const vendors: Array<{ name: string; perHour: number; run: (audio: Buffer, ep: GoldEpisode) => Promise<VendorResult> }> = [];
  const dg = process.env.DEEPGRAM_API_KEY;
  if (!dg) throw new Error("DEEPGRAM_API_KEY is required");
  vendors.push({ name: "deepgram", perHour: 0.258, run: (a) => deepgram(a, { apiKey: dg, keyterms: [] }) });
  vendors.push({ name: "deepgram+keyterms", perHour: 0.336, run: (a, ep) => deepgram(a, { apiKey: dg, keyterms: keytermsFor(ep) }) });
  if (process.env.ASSEMBLYAI_API_KEY && process.env.ASSEMBLYAI_MODEL) {
    const key = process.env.ASSEMBLYAI_API_KEY;
    const model = process.env.ASSEMBLYAI_MODEL;
    vendors.push({ name: `assemblyai:${model}`, perHour: 0.28, run: (a, ep) => assemblyai(a, { apiKey: key, model, keyterms: keytermsFor(ep) }) });
  }
  if (process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_MODEL) {
    const key = process.env.ELEVENLABS_API_KEY;
    const model = process.env.ELEVENLABS_MODEL;
    vendors.push({ name: `elevenlabs:${model}`, perHour: 0.27, run: (a) => elevenlabs(a, { apiKey: key, model }) });
  }

  const hours = (sample.length * clip) / 3600;
  const estimate = vendors.reduce((sum, v) => sum + v.perHour * hours, 0);
  console.log(`${sample.length} episodes x ${clip}s x ${vendors.length} vendors, estimated $${estimate.toFixed(2)}`);
  if (!process.argv.includes("--yes")) return;

  fs.mkdirSync(OUT, { recursive: true });
  const rows: string[] = ["vendor\tepisode\taccuracy\tnear\tspeakers\tgoldSpeakers\tseconds"];
  for (const ep of sample) {
    const audio = await downloadHead(ep.audioUrl, clip);
    const names = ep.speakers.map((s) => s.name);
    for (const v of vendors) {
      try {
        const r = await v.run(audio, ep);
        fs.writeFileSync(path.join(OUT, `${ep.podcastSlug}.${v.name.replace(/[^a-z0-9]+/gi, "_")}.json`), JSON.stringify(r, null, 2));
        const acc = nameAccuracy(r.text, names);
        const near = acc.perName.reduce((n, p) => n + p.near, 0);
        rows.push(`${v.name}\t${ep.podcastSlug}\t${acc.accuracy.toFixed(2)}\t${near}\t${speakerShares(r.utterances).speakers}\t${ep.speakers.length}\t${(r.elapsedMs / 1000).toFixed(1)}`);
      } catch (err) {
        rows.push(`${v.name}\t${ep.podcastSlug}\tERROR ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  console.log(rows.join("\n"));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
```

Add `.bakeoff/` to `ops-runner/.gitignore`.

- [ ] **Step 7: Verify every adapter on a 2-minute clip**

Run: `cd ops-runner && npx tsx src/scripts/podcast-index/sttBakeoff.ts --clip-seconds 120 --yes`
Expected: one row per vendor per episode (20 episodes), no `ERROR`. On an AssemblyAI or ElevenLabs field error, read the vendor's current API reference and fix the field name in `vendors.ts`. AssemblyAI and ElevenLabs keys are optional: ask Ankit whether he wants them created (he creates the accounts, Claude never does). Cost of this step: under $1.

- [ ] **Step 8: Full run and the vendor decision**

Run: `cd ops-runner && npx tsx src/scripts/podcast-index/sttBakeoff.ts` (read the estimate; must be under $25), then again with `--yes`.
Expected: the table (20 episodes x vendors; at 30 minutes each the estimate is about $12 for all four). Spot-check two transcripts per vendor by eye for speaker turns. **P0 gate item: Ankit picks the vendor**; record it in claudestate (decision) and in the spec's §10.

- [ ] **Step 9: Commit (on Ankit's go)**

```bash
cd ops-runner && npm test -- podcastIndexBakeoffScore && npm run typecheck
git add ops-runner/src/podcastIndex/bakeoff ops-runner/src/scripts/podcast-index/sttBakeoff.ts ops-runner/src/__tests__/podcastIndexBakeoffScore.test.ts ops-runner/.gitignore
git commit -m "feat(podcast-index): transcription bake-off harness"
```

---

### Task 4: Readiness checks (production-touching: each step needs Ankit's go)

**Files:** none in the repo; results go in claudestate.

- [ ] **Step 1: Droplet env presence (never print values, g35)**

```bash
ssh root@167.99.26.73 'for f in /home/deploy/ops-runner/env /home/deploy/ops-runner-staging/env; do echo "$f"; for k in DEEPGRAM_API_KEY ELASTICSEARCH_NODE OPS_RUNNER_PUBLIC_URL WEBSUB_MASTER_SECRET; do grep -q "^$k=." "$f" && echo "  $k set" || echo "  $k MISSING"; done; done'
```

Expected: a set/missing list. `ELASTICSEARCH_NODE` must point at `es.dlogos.xyz` before P6 (t161); check the host only with `grep -o '^ELASTICSEARCH_NODE=https://[^/]*' ... | cut -d/ -f3`.

Then ask Ankit to read the Deepgram project balance in the Deepgram console (Billing). P2 needs at least one month of the spec's estimate (~$370) available or auto-recharge on.

- [ ] **Step 2: Decide the public callback URL**

WebSub hubs must reach ops-runner. Ask Ankit for the URL Vercel uses as `OPS_RUNNER_URL` (it is the droplet's public address). That value becomes `OPS_RUNNER_PUBLIC_URL` in Task 14.

- [ ] **Step 3: Elasticsearch licence and RAM (for P6)**

```bash
ssh hetzner1 'curl -s -u "$(cat /home/dlogos/.es-admin)" https://localhost:9200/_license -k | head -c 400; free -g'
```

Expected: licence type (basic or other) and free memory. Record both.

- [ ] **Step 4: Record the P0 results in claudestate**

`journal_log` (SUCCESS) with: gold set committed (30 episodes), tracked list approved, vendor chosen, env gaps, ES licence. **P0 gate passes when all four are true.**

---

# Phase 1: detection

### Task 5: Settings contract (shared)

**Files:**
- Create: `schemas/podcast-index/settings.ts`
- Create: `schemas/podcast-index/index.ts`
- Modify: `ops-runner/src/shared.ts` (add the export)
- Modify: `ops-runner/tsconfig.json` (include + exclude)
- Test: `schemas/podcast-index/__tests__/settings.test.ts`

**Interfaces:**
- Produces: `PODCAST_INDEX_SETTINGS_KEY = "podcast_index_settings"`, `PodcastIndexSettingsSchema`, `PodcastIndexSettings`, `DISABLED_PODCAST_INDEX_SETTINGS`, `parsePodcastIndexSettings(raw: unknown): PodcastIndexSettings`, `detectionActive(s): boolean`, `websubActive(s): boolean`. Tasks 12 and 14 read them through `ops-runner/src/shared.ts`.

- [ ] **Step 1: Write the failing test**

```ts
// schemas/podcast-index/__tests__/settings.test.ts
import {
  DISABLED_PODCAST_INDEX_SETTINGS,
  detectionActive,
  parsePodcastIndexSettings,
  websubActive,
} from "../settings";

const valid = {
  enabled: true,
  detection: { enabled: true, maxChecksPerMinute: 120, batchSize: 10, websub: true },
};

describe("parsePodcastIndexSettings", () => {
  it("parses a JSON string (app_configs.value is TEXT)", () => {
    expect(parsePodcastIndexSettings(JSON.stringify(valid))).toEqual(valid);
  });

  it("ignores keys later phases add", () => {
    expect(parsePodcastIndexSettings({ ...valid, transcription: { enabled: true } })).toEqual(valid);
  });

  it.each([
    ["missing", undefined],
    ["unparseable", "{not json"],
    ["wrong type", { enabled: "yes" }],
    ["out of range", { ...valid, detection: { ...valid.detection, batchSize: 0 } }],
  ])("fails closed when %s", (_label, raw) => {
    expect(parsePodcastIndexSettings(raw)).toEqual(DISABLED_PODCAST_INDEX_SETTINGS);
  });
});

describe("activity switches", () => {
  it("needs both the master switch and the detection switch", () => {
    expect(detectionActive(valid)).toBe(true);
    expect(detectionActive({ ...valid, enabled: false })).toBe(false);
    expect(detectionActive({ ...valid, detection: { ...valid.detection, enabled: false } })).toBe(false);
  });

  it("websub also needs detection on", () => {
    expect(websubActive(valid)).toBe(true);
    expect(websubActive({ ...valid, detection: { ...valid.detection, enabled: false } })).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest schemas/podcast-index/__tests__/settings.test.ts`
Expected: FAIL with "Cannot find module '../settings'".

- [ ] **Step 3: Write the implementation**

```ts
// schemas/podcast-index/settings.ts
/**
 * SHARED CONTRACT FILE (app + ops-runner). Imports zod only.
 *
 * app_configs.podcast_index_settings (spec §4.10). Later phases add sections
 * (transcription, speakers, ...); this parser strips unknown keys so an older
 * build reads a newer row safely. FAILS CLOSED: anything unreadable means off.
 */
import { z } from "zod";

export const PODCAST_INDEX_SETTINGS_KEY = "podcast_index_settings";

export const PodcastIndexSettingsSchema = z.object({
  enabled: z.boolean(),
  detection: z.object({
    enabled: z.boolean(),
    maxChecksPerMinute: z.number().int().min(1).max(1200),
    batchSize: z.number().int().min(1).max(50),
    websub: z.boolean(),
  }),
});
export type PodcastIndexSettings = z.infer<typeof PodcastIndexSettingsSchema>;

export const DISABLED_PODCAST_INDEX_SETTINGS: PodcastIndexSettings = {
  enabled: false,
  detection: { enabled: false, maxChecksPerMinute: 120, batchSize: 10, websub: false },
};

export function parsePodcastIndexSettings(raw: unknown): PodcastIndexSettings {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return DISABLED_PODCAST_INDEX_SETTINGS;
    }
  }
  const parsed = PodcastIndexSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : DISABLED_PODCAST_INDEX_SETTINGS;
}

export function detectionActive(s: PodcastIndexSettings): boolean {
  return s.enabled && s.detection.enabled;
}

export function websubActive(s: PodcastIndexSettings): boolean {
  return detectionActive(s) && s.detection.websub;
}
```

```ts
// schemas/podcast-index/index.ts
export * from "./settings";
```

In `ops-runner/src/shared.ts` add after the `schemas/seeding` line:

```ts
export * from "../../schemas/podcast-index";
```

In `ops-runner/tsconfig.json` add `"../schemas/podcast-index/**/*.ts"` to `include` and `"../schemas/podcast-index/__tests__"` to `exclude`.

- [ ] **Step 4: Run tests and both typechecks**

Run: `npx jest schemas/podcast-index && npx tsc --noEmit && cd ops-runner && npm run typecheck`
Expected: PASS (8 tests), both typechecks clean.

- [ ] **Step 5: Commit (on Ankit's go)**

```bash
git add schemas/podcast-index ops-runner/src/shared.ts ops-runner/tsconfig.json
git commit -m "feat(podcast-index): fail-closed settings contract shared with ops-runner"
```

---

### Task 6: Tracking migration + pgTAP

**Files:**
- Create: `supabase/migrations/20261012130000_podcast_index_tracking.sql`
- Create: `supabase/tests/database/podcast_index/tracking.test.sql`

**Interfaces:**
- Produces: table `podcast_tracking` (columns per spec §4.1 plus `websub_topic`), RPC `claim_feed_checks(p_limit integer, p_lease_seconds integer) RETURNS SETOF podcast_tracking`, column `episodes.first_seen_at`, table `service_heartbeats (service text PK, beat_at timestamptz, info jsonb)`, settings row `podcast_index_settings` (all off).

- [ ] **Step 1: Write the pgTAP test**

```sql
-- supabase/tests/database/podcast_index/tracking.test.sql
BEGIN;
SELECT plan(11);

SELECT has_table('public', 'podcast_tracking', 'podcast_tracking exists');
SELECT has_table('public', 'service_heartbeats', 'service_heartbeats exists');
SELECT has_column('public', 'episodes', 'first_seen_at', 'episodes.first_seen_at exists');

SELECT id AS pod_a FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
SELECT id AS pod_b FROM public.podcasts ORDER BY created_at OFFSET 1 LIMIT 1 \gset

DELETE FROM public.podcast_tracking WHERE podcast_id IN (:'pod_a', :'pod_b');
INSERT INTO public.podcast_tracking (podcast_id, tier, reason, feed_url, poll_interval_s, next_check_at)
VALUES (:'pod_a', 'realtime', 'manual', 'https://feeds.example/a', 180, now() - interval '1 minute'),
       (:'pod_b', 'paused',   'manual', 'https://feeds.example/b', 180, now() - interval '1 minute');

SELECT is(
  (SELECT count(*)::int FROM public.claim_feed_checks(10, 60) WHERE podcast_id IN (:'pod_a', :'pod_b')),
  1, 'claims the due realtime row and never the paused one');

SELECT is(
  (SELECT count(*)::int FROM public.claim_feed_checks(10, 60) WHERE podcast_id = :'pod_a'),
  0, 'a leased row is not claimed again');

UPDATE public.podcast_tracking SET lease_until = now() - interval '1 second' WHERE podcast_id = :'pod_a';
SELECT is(
  (SELECT count(*)::int FROM public.claim_feed_checks(10, 60) WHERE podcast_id = :'pod_a'),
  1, 'an expired lease can be claimed again');

SELECT throws_ok(
  format($$INSERT INTO public.podcast_tracking (podcast_id, tier, reason, feed_url, poll_interval_s) VALUES (%L, 'bogus', 'manual', 'x', 60)$$, :'pod_b'),
  '23514', NULL, 'tier CHECK rejects unknown tiers');

SELECT is(
  (SELECT (value::jsonb ->> 'enabled') FROM public.app_configs WHERE key = 'podcast_index_settings'),
  'false', 'settings row ships disabled');

SELECT ok(NOT has_table_privilege('anon', 'public.podcast_tracking', 'SELECT'), 'anon cannot read podcast_tracking');
SELECT ok(NOT has_table_privilege('authenticated', 'public.podcast_tracking', 'SELECT'), 'authenticated cannot read podcast_tracking');
SELECT ok(NOT has_function_privilege('anon', 'public.claim_feed_checks(integer, integer)', 'EXECUTE'), 'anon cannot claim feeds');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Write the migration**

```sql
-- supabase/migrations/20261012130000_podcast_index_tracking.sql
-- ============================================================================
-- Podcast index P1 (spec docs/superpowers/specs/2026-10-07-podcast-index-design.md
-- §4.1, §4.2, §5): the tracked set, the claim function the feed checker uses,
-- first_seen_at on episodes, a heartbeat table for the index process, and the
-- settings row (shipped OFF; fail-closed reader in schemas/podcast-index).
--
-- podcast_tracking becomes the one watch list. Existing episode_watch = true
-- shows are copied in as tier 'standard', resolve_video = true, so the video
-- sweep can read this table (Task 16). episode_watch and episode_auto_process
-- are dropped in a later migration once nothing reads them (tech-debt).
-- ============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.podcast_tracking (
  podcast_id uuid PRIMARY KEY REFERENCES public.podcasts(id) ON DELETE CASCADE,
  tier text NOT NULL CHECK (tier IN ('realtime','standard','paused')),
  rank integer,
  reason text NOT NULL CHECK (reason IN ('nominations','chart','manual','video')),
  transcribe boolean NOT NULL DEFAULT false,
  resolve_video boolean NOT NULL DEFAULT false,
  feed_url text NOT NULL,
  host_family text NOT NULL DEFAULT 'other',
  poll_interval_s integer NOT NULL CHECK (poll_interval_s >= 30),
  next_check_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  etag text,
  last_modified text,
  last_status integer,
  last_checked_at timestamptz,
  last_changed_at timestamptz,
  last_new_episode_at timestamptz,
  consecutive_failures integer NOT NULL DEFAULT 0,
  last_error text,
  websub_hub text,
  websub_topic text,
  websub_lease_until timestamptz,
  diarize text NOT NULL DEFAULT 'auto' CHECK (diarize IN ('auto','always','never')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_podcast_tracking_due
  ON public.podcast_tracking (next_check_at)
  WHERE tier <> 'paused';

DROP TRIGGER IF EXISTS update_podcast_tracking_updated_at ON public.podcast_tracking;
CREATE TRIGGER update_podcast_tracking_updated_at
  BEFORE UPDATE ON public.podcast_tracking
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.podcast_tracking ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.podcast_tracking FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.podcast_tracking TO service_role;

COMMENT ON TABLE public.podcast_tracking IS
  'Podcast index: the one list of watched shows and their poll state. Service-role only. Spec §4.1.';

-- Claim due feeds for one checker pass. The lease stops a second process (or a
-- slow first one) from checking the same feed, and expires on its own if the
-- checker dies mid-flight.
CREATE OR REPLACE FUNCTION public.claim_feed_checks(p_limit integer, p_lease_seconds integer)
RETURNS SETOF public.podcast_tracking
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.podcast_tracking t
  SET lease_until = now() + make_interval(secs => p_lease_seconds)
  WHERE t.podcast_id IN (
    SELECT podcast_id FROM public.podcast_tracking
    WHERE tier <> 'paused'
      AND next_check_at <= now()
      AND (lease_until IS NULL OR lease_until < now())
    ORDER BY next_check_at
    FOR UPDATE SKIP LOCKED
    LIMIT p_limit
  )
  RETURNING t.*;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_feed_checks(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_feed_checks(integer, integer) TO service_role;

ALTER TABLE public.episodes ADD COLUMN IF NOT EXISTS first_seen_at timestamptz;
COMMENT ON COLUMN public.episodes.first_seen_at IS
  'When the podcast index first detected this episode (not the publish date). NULL for rows synced before 2026-10.';

CREATE TABLE IF NOT EXISTS public.service_heartbeats (
  service text PRIMARY KEY,
  beat_at timestamptz NOT NULL DEFAULT now(),
  info jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.service_heartbeats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_heartbeats FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.service_heartbeats TO service_role;

INSERT INTO public.app_configs (key, value)
VALUES (
  'podcast_index_settings',
  '{"enabled": false, "detection": {"enabled": false, "maxChecksPerMinute": 120, "batchSize": 10, "websub": false}}'
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.podcast_tracking (podcast_id, tier, reason, resolve_video, feed_url, poll_interval_s)
SELECT p.id, 'standard', 'video', true, p.feed_url, 21600
FROM public.podcasts p
WHERE p.episode_watch = true AND p.feed_url IS NOT NULL
ON CONFLICT (podcast_id) DO NOTHING;

ANALYZE public.podcast_tracking;

COMMIT;
```

- [ ] **Step 3: Run pgTAP on a preview branch**

Create (or reuse) the Supabase preview branch for `feature/podcast-index` and run the test with the repo's runner, which refuses staging/prod refs:

```bash
supabase branches get feature/podcast-index --project-ref nlwezarmekvpiyifvudk --experimental -o json > "$TMPDIR/branch.json"  # umask 077; never print it
PGTAP_DB_URL="$(python3 -c 'import json,os;print(json.load(open(os.environ["TMPDIR"]+"/branch.json"))["POSTGRES_URL"])')" scripts/run-pgtap.sh supabase/tests/database/podcast_index/tracking.test.sql
```

Expected: `ok 1` through `ok 11`.

- [ ] **Step 4: Commit, then check migration order (on Ankit's go)**

```bash
git add supabase/migrations/20261012130000_podcast_index_tracking.sql supabase/tests/database/podcast_index/tracking.test.sql
git commit -m "feat(podcast-index): podcast_tracking, claim_feed_checks, first_seen_at, heartbeats"
git fetch origin main develop && npm run migrations:check-order
```

Expected: check-order reports the new migration sorts after both heads. **Send the migration to @arnob for review (n13) before it touches any shared database.**

---

### Task 7: Host family, poll interval, backoff (pure)

**Files:**
- Create: `ops-runner/src/podcastIndex/feeds/schedule.ts`
- Test: `ops-runner/src/__tests__/podcastIndexSchedule.test.ts`

**Interfaces:**
- Produces: `HostFamily`, `TrackingTier`, `FeedCheckError`, `hostFamilyFor(url: string): HostFamily`, `pollIntervalFor(tier: TrackingTier, family: HostFamily, hasHub: boolean): number`, `nextCheckAt(input: { intervalS: number; consecutiveFailures: number; failed: boolean }, now: Date): Date`, `MAX_BACKOFF_SECONDS = 86400`.

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexSchedule.test.ts
import { hostFamilyFor, nextCheckAt, pollIntervalFor } from "../podcastIndex/feeds/schedule";

describe("hostFamilyFor", () => {
  it.each([
    ["https://feeds.megaphone.fm/GLT1412515089", "megaphone"],
    ["https://feeds.simplecast.com/54nAGcIl", "simplecast"],
    ["https://www.omnycontent.com/d/playlist/abc/def/ghi/podcast.rss", "omny"],
    ["https://rss.art19.com/the-show", "art19"],
    ["https://thedailyshow.libsyn.com/rss", "libsyn"],
    ["https://feeds.acast.com/public/shows/x", "acast"],
    ["https://feeds.npr.org/510289/podcast.xml", "npr"],
    ["https://feeds.flightcast.com/abc.xml", "flightcast"],
    ["https://feeds.buzzsprout.com/123.rss", "buzzsprout"],
    ["https://example.com/feed.xml", "other"],
    ["not a url", "other"],
  ])("%s -> %s", (url, family) => {
    expect(hostFamilyFor(url)).toBe(family);
  });

  it("does not match a lookalike domain", () => {
    expect(hostFamilyFor("https://notmegaphone.fm.evil.com/x")).toBe("other");
  });
});

describe("pollIntervalFor", () => {
  it("uses the host's cache time in the realtime tier", () => {
    expect(pollIntervalFor("realtime", "megaphone", false)).toBe(180);
    expect(pollIntervalFor("realtime", "omny", false)).toBe(60);
  });

  it("falls back to a 15-minute safety poll when the feed pushes", () => {
    expect(pollIntervalFor("realtime", "simplecast", true)).toBe(900);
  });

  it("polls the standard tier every 6 hours", () => {
    expect(pollIntervalFor("standard", "megaphone", false)).toBe(21600);
  });
});

describe("nextCheckAt", () => {
  const now = new Date("2026-10-12T00:00:00Z");

  it("waits one interval after a success", () => {
    expect(nextCheckAt({ intervalS: 180, consecutiveFailures: 0, failed: false }, now).toISOString()).toBe("2026-10-12T00:03:00.000Z");
  });

  it("doubles per consecutive failure", () => {
    expect(nextCheckAt({ intervalS: 180, consecutiveFailures: 3, failed: true }, now).toISOString()).toBe("2026-10-12T00:24:00.000Z");
  });

  it("caps the backoff at 24 hours", () => {
    expect(nextCheckAt({ intervalS: 21600, consecutiveFailures: 10, failed: true }, now).toISOString()).toBe("2026-10-13T00:00:00.000Z");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexSchedule.test.ts`
Expected: FAIL with "Cannot find module".

- [ ] **Step 3: Write the implementation**

```ts
// ops-runner/src/podcastIndex/feeds/schedule.ts
// How often each tracked feed is checked (spec §4.1, §5.1). Realtime intervals
// are the hosts' own measured cache times: polling faster only re-reads a
// cached copy. Push-covered feeds keep a 15-minute safety poll.

export type HostFamily =
  | "megaphone" | "simplecast" | "omny" | "art19" | "libsyn" | "acast"
  | "npr" | "amperwave" | "podbean" | "flightcast" | "buzzsprout" | "other";

export type TrackingTier = "realtime" | "standard" | "paused";

export type FeedCheckError = "timeout" | "network" | "http_4xx" | "http_5xx" | "gone" | "parse_failed";

const HOST_SUFFIXES: Array<[HostFamily, string[]]> = [
  ["megaphone", ["megaphone.fm"]],
  ["simplecast", ["simplecast.com"]],
  ["omny", ["omnycontent.com", "omny.fm"]],
  ["art19", ["art19.com"]],
  ["libsyn", ["libsyn.com"]],
  ["acast", ["acast.com"]],
  ["npr", ["npr.org"]],
  ["amperwave", ["amperwave.net"]],
  ["podbean", ["podbean.com"]],
  ["flightcast", ["flightcast.com"]],
  ["buzzsprout", ["buzzsprout.com"]],
];

export function hostFamilyFor(url: string): HostFamily {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "other";
  }
  for (const [family, suffixes] of HOST_SUFFIXES) {
    if (suffixes.some((s) => host === s || host.endsWith(`.${s}`))) return family;
  }
  return "other";
}

const REALTIME_SECONDS: Record<HostFamily, number> = {
  omny: 60,
  art19: 60,
  libsyn: 120,
  npr: 120,
  amperwave: 120,
  megaphone: 180,
  podbean: 180,
  flightcast: 300,
  acast: 360,
  simplecast: 900, // must push; its CDN serves hour-old copies anyway
  buzzsprout: 900, // pushes through Google's hub
  other: 300,
};
export const PUSH_SAFETY_SECONDS = 900;
export const STANDARD_SECONDS = 21_600;
export const MAX_BACKOFF_SECONDS = 86_400;

export function pollIntervalFor(tier: TrackingTier, family: HostFamily, hasHub: boolean): number {
  if (tier !== "realtime") return STANDARD_SECONDS;
  return hasHub ? PUSH_SAFETY_SECONDS : REALTIME_SECONDS[family];
}

export function nextCheckAt(
  input: { intervalS: number; consecutiveFailures: number; failed: boolean },
  now: Date,
): Date {
  const seconds = input.failed
    ? Math.min(input.intervalS * 2 ** input.consecutiveFailures, MAX_BACKOFF_SECONDS)
    : input.intervalS;
  return new Date(now.getTime() + seconds * 1000);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexSchedule.test.ts`
Expected: PASS (every case, including the lookalike-domain test).

- [ ] **Step 5: Commit (on Ankit's go)**

```bash
git add ops-runner/src/podcastIndex/feeds/schedule.ts ops-runner/src/__tests__/podcastIndexSchedule.test.ts
git commit -m "feat(podcast-index): host families, poll intervals and backoff"
```

---

### Task 8: Feed parser port + slugs

**Files:**
- Create: `ops-runner/src/podcastIndex/feeds/parse.ts`
- Create: `ops-runner/src/podcastIndex/feeds/slug.ts` (moved verbatim from `lib/episodes/slug.ts`)
- Modify: `ops-runner/package.json` (add `"node-html-parser": "^7.0.1"` to dependencies; run `npm install` in `ops-runner/`)
- Test: `ops-runner/src/__tests__/podcastIndexParse.test.ts`, `ops-runner/src/__tests__/podcastIndexSlug.test.ts`

**Interfaces:**
- Consumes: `normalizeEpisodeGuid` from `../../shared`.
- Produces: `ParsedEpisode { guid; rawGuid; title; description?; datePublished?; durationSeconds?; audioUrl?; episodeUrl?; imageUrl?; transcriptUrl?; transcriptMime?; persons: Array<{ name; role?; href? }> }`, `ParsedFeed { hubUrl: string | null; selfUrl: string | null; episodes: ParsedEpisode[] }`, `FeedParseError`, `parseFeed(xml: string): ParsedFeed`, `DESCRIPTION_MAX = 20000`, `slugifyEpisodeTitle`, `generateEpisodeSlug(title, existingSlugs)`.

- [ ] **Step 1: Copy the slug helper and its test into ops-runner**

Copy, not move: the app's `lib/episodes/feedSync.ts` still imports `./slug` until Task 15 deletes both, and the app must compile at every commit.

```bash
cp lib/episodes/slug.ts ops-runner/src/podcastIndex/feeds/slug.ts
cp __tests__/lib/episodes/slug.test.ts ops-runner/src/__tests__/podcastIndexSlug.test.ts
```

In `ops-runner/src/__tests__/podcastIndexSlug.test.ts` change the import line to:

```ts
import { slugifyEpisodeTitle, generateEpisodeSlug } from "../podcastIndex/feeds/slug";
```

- [ ] **Step 2: Write the failing parser test**

```ts
// ops-runner/src/__tests__/podcastIndexParse.test.ts
import { DESCRIPTION_MAX, FeedParseError, parseFeed } from "../podcastIndex/feeds/parse";

const RSS = `<?xml version="1.0"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
     xmlns:podcast="https://podcastindex.org/namespace/1.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>Test Pod</title>
  <atom:link rel="self" href="https://feeds.example/pod.xml"/>
  <atom:link rel="hub" href="https://hub.example/"/>
  <itunes:image href="https://img.example/channel.jpg"/>
  <item>
    <guid isPermaLink="false"><![CDATA[7c0a5244-a0db-11f1-bbe3-13e22537d5bb]]></guid>
    <title><![CDATA[#2401 - Jane Doe]]></title>
    <description><![CDATA[<p>Jane Doe is a <b>physicist</b>.</p>]]></description>
    <pubDate>Tue, 06 Oct 2026 17:00:00 GMT</pubDate>
    <itunes:duration>2:58:03</itunes:duration>
    <enclosure url="https://traffic.megaphone.fm/ABC.mp3" type="audio/mpeg"/>
    <link>https://show.example/2401</link>
    <podcast:person role="guest" href="https://x.com/janedoe">Jane Doe</podcast:person>
    <podcast:person role="host">Joe Rogan</podcast:person>
    <podcast:transcript url="https://t.example/2401.html" type="text/html"/>
    <podcast:transcript url="https://t.example/2401.vtt" type="text/vtt"/>
  </item>
  <item>
    <title>No guid here</title>
    <pubDate>Mon, 05 Oct 2026 17:00:00 GMT</pubDate>
  </item>
  <item>
    <guid>plain-guid</guid>
    <title>Older</title>
    <pubDate>Sun, 04 Oct 2026 17:00:00 GMT</pubDate>
    <itunes:duration>1800</itunes:duration>
  </item>
</channel>
</rss>`;

describe("parseFeed", () => {
  const feed = parseFeed(RSS);

  it("reads the hub and self links", () => {
    expect(feed.hubUrl).toBe("https://hub.example/");
    expect(feed.selfUrl).toBe("https://feeds.example/pod.xml");
  });

  it("drops items with no guid and sorts newest first", () => {
    expect(feed.episodes.map((e) => e.guid)).toEqual(["7c0a5244-a0db-11f1-bbe3-13e22537d5bb", "plain-guid"]);
  });

  it("unwraps a CDATA guid and keeps the raw one", () => {
    expect(feed.episodes[0].rawGuid).toContain("CDATA");
  });

  it("cleans title and description and keeps the full description", () => {
    expect(feed.episodes[0].title).toBe("#2401 - Jane Doe");
    expect(feed.episodes[0].description).toBe("Jane Doe is a physicist.");
  });

  it("parses duration, enclosure, date and the preferred transcript", () => {
    const e = feed.episodes[0];
    expect(e.durationSeconds).toBe(10683);
    expect(e.audioUrl).toBe("https://traffic.megaphone.fm/ABC.mp3");
    expect(e.datePublished).toBe("2026-10-06T17:00:00.000Z");
    expect(e.transcriptUrl).toBe("https://t.example/2401.vtt");
    expect(e.imageUrl).toBe("https://img.example/channel.jpg");
  });

  it("reads podcast:person credits", () => {
    expect(feed.episodes[0].persons).toEqual([
      { name: "Jane Doe", role: "guest", href: "https://x.com/janedoe" },
      { name: "Joe Rogan", role: "host" },
    ]);
  });

  it("caps a huge description", () => {
    const big = RSS.replace("Jane Doe is a <b>physicist</b>.", "x".repeat(DESCRIPTION_MAX + 500));
    expect(parseFeed(big).episodes[0].description).toHaveLength(DESCRIPTION_MAX);
  });

  it("throws FeedParseError on an HTML page", () => {
    expect(() => parseFeed("<html><body>Just a moment...</body></html>")).toThrow(FeedParseError);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd ops-runner && npm install && npx jest src/__tests__/podcastIndexParse.test.ts`
Expected: FAIL with "Cannot find module '../podcastIndex/feeds/parse'".

- [ ] **Step 4: Write the parser**

```ts
// ops-runner/src/podcastIndex/feeds/parse.ts
// RSS/Atom parser: the ONE feed parser (spec §5.3). Ported from the app's
// lib/episodes/rssParser.ts with three changes: the description is kept whole
// (capped at 20,000 characters; display surfaces clamp), the channel's WebSub
// hub and self links are read, and <podcast:person> credits are read.
//
// node-html-parser stores tag names uppercased but lowercases selectors, so
// namespaced tags must be queried all-lowercase with an escaped colon
// ("podcast\\:transcript"); a mixed-case selector like "pubDate" never matches.
import { parse, type HTMLElement } from "node-html-parser";
import { normalizeEpisodeGuid } from "../../shared";

export const DESCRIPTION_MAX = 20_000;

export class FeedParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FeedParseError";
  }
}

export interface ParsedPerson {
  name: string;
  role?: string;
  href?: string;
}

export interface ParsedEpisode {
  guid: string;
  rawGuid: string;
  title: string;
  description?: string;
  datePublished?: string;
  durationSeconds?: number;
  audioUrl?: string;
  episodeUrl?: string;
  imageUrl?: string;
  transcriptUrl?: string;
  transcriptMime?: string;
  persons: ParsedPerson[];
}

export interface ParsedFeed {
  hubUrl: string | null;
  selfUrl: string | null;
  episodes: ParsedEpisode[];
}

function stripCdata(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)]]>/g, "$1")
    .replace(/&lt;!\[CDATA\[([\s\S]*?)]]&gt;/g, "$1");
}

function cleanText(text: string): string {
  if (!text) return "";
  return stripCdata(text)
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

function parseDuration(str?: string): number | undefined {
  if (!str) return undefined;
  const trimmed = str.trim();
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  const parts = trimmed.split(":").map(Number);
  if (parts.some(isNaN)) return undefined;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return undefined;
}

function firstGuid(item: HTMLElement): { guid: string; raw: string } {
  const candidates = [
    item.querySelector("guid")?.text,
    item.querySelector("id")?.text,
    item.querySelector("link")?.text,
    item.querySelector("link")?.getAttribute("href"),
  ];
  for (const raw of candidates) {
    const guid = normalizeEpisodeGuid(raw);
    if (guid) return { guid, raw: (raw ?? "").trim() };
  }
  return { guid: "", raw: "" };
}

function parseItem(item: HTMLElement, channelImageUrl: string): ParsedEpisode | null {
  const { guid, raw } = firstGuid(item);
  if (!guid) return null;

  const rawTitle = item.querySelector("title")?.rawText?.trim() || item.querySelector("title")?.text?.trim() || "Untitled";
  const rawDesc =
    item.querySelector("itunes\\:summary")?.rawText?.trim() ||
    item.querySelector("description")?.rawText?.trim() ||
    item.querySelector("summary")?.rawText?.trim() ||
    item.querySelector("content")?.rawText?.trim() ||
    "";
  const description = cleanText(rawDesc).slice(0, DESCRIPTION_MAX);

  const pubDateStr =
    item.querySelector("pubdate")?.text?.trim() ||
    item.querySelector("published")?.text?.trim() ||
    item.querySelector("updated")?.text?.trim() ||
    "";
  let datePublished: string | undefined;
  if (pubDateStr) {
    const d = new Date(pubDateStr);
    if (!isNaN(d.getTime())) datePublished = d.toISOString();
  }

  const linkEl = item.querySelector("link");
  const transcriptTags = item.querySelectorAll("podcast\\:transcript");
  const preferred =
    transcriptTags.find((t) => ["srt", "vtt", "json"].some((p) => (t.getAttribute("type") ?? "").toLowerCase().includes(p))) ??
    transcriptTags[0];

  const persons: ParsedPerson[] = item
    .querySelectorAll("podcast\\:person")
    .map((p) => {
      const person: ParsedPerson = { name: cleanText(p.rawText) };
      const role = p.getAttribute("role");
      const href = p.getAttribute("href");
      if (role) person.role = role.toLowerCase();
      if (href) person.href = href;
      return person;
    })
    .filter((p) => p.name.length > 0);

  return {
    guid,
    rawGuid: raw,
    title: cleanText(rawTitle),
    description: description || undefined,
    datePublished,
    durationSeconds: parseDuration(item.querySelector("itunes\\:duration")?.text),
    audioUrl: item.querySelector("enclosure")?.getAttribute("url") || undefined,
    episodeUrl: linkEl?.getAttribute("href") || linkEl?.text?.trim() || undefined,
    imageUrl:
      item.querySelector("itunes\\:image")?.getAttribute("href") ||
      item.querySelector("media\\:thumbnail")?.getAttribute("url") ||
      channelImageUrl ||
      undefined,
    transcriptUrl: preferred?.getAttribute("url") ?? undefined,
    transcriptMime: preferred?.getAttribute("type") ?? undefined,
    persons,
  };
}

function channelLink(channel: HTMLElement, rel: string): string | null {
  const links = [...channel.querySelectorAll("atom\\:link"), ...channel.querySelectorAll("link")];
  const hit = links.find((l) => (l.getAttribute("rel") ?? "").toLowerCase() === rel && l.getAttribute("href"));
  return hit?.getAttribute("href") ?? null;
}

export function parseFeed(xml: string): ParsedFeed {
  const root = parse(xml, { lowerCaseTagName: false, parseNoneClosedTags: true });
  let channel = root.querySelector("channel");
  const isAtom = !channel;
  if (isAtom) channel = root.querySelector("feed");
  if (!channel) throw new FeedParseError("not an RSS or Atom feed");

  const channelImageUrl =
    channel.querySelector("itunes\\:image")?.getAttribute("href") ||
    channel.querySelector("image")?.querySelector("url")?.text?.trim() ||
    "";

  const episodes: ParsedEpisode[] = [];
  for (const item of channel.querySelectorAll(isAtom ? "entry" : "item")) {
    const ep = parseItem(item, channelImageUrl);
    if (ep) episodes.push(ep);
  }
  episodes.sort((a, b) => {
    if (!a.datePublished && !b.datePublished) return 0;
    if (!a.datePublished) return 1;
    if (!b.datePublished) return -1;
    return b.datePublished.localeCompare(a.datePublished);
  });

  return { hubUrl: channelLink(channel, "hub"), selfUrl: channelLink(channel, "self"), episodes };
}
```

- [ ] **Step 5: Port the app parser's existing cases**

The app's `__tests__/lib/episodes/rssParser.test.ts` pins behaviour this port must keep (Atom entries, escaped CDATA, duration formats, image fallbacks, the lowercase-selector trap). Copy every `it(...)` case from it into a `describe("ported from the app parser", ...)` block in `podcastIndexParse.test.ts`, calling `parseFeed(xml).episodes` where the old test called `parseRssFeed(xml)`, and mapping old field names to the new ones (`date_published` → `datePublished`, `duration` → `durationSeconds`, `audio_url` → `audioUrl`, `episode_url` → `episodeUrl`, `image_url` → `imageUrl`, `transcript_url` → `transcriptUrl`, `transcript_mime` → `transcriptMime`). Change exactly one expectation on purpose: a description longer than 300 characters is now kept whole (up to `DESCRIPTION_MAX`), so an assertion of a 300-character cut becomes an assertion of the full text.

- [ ] **Step 6: Run the tests**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexParse.test.ts src/__tests__/podcastIndexSlug.test.ts && npm run typecheck`
Expected: PASS. A failing ported case is a real difference between the parsers: fix `parse.ts`, never the ported expectation (except the description cut above).

- [ ] **Step 7: Commit (on Ankit's go)**

```bash
git add ops-runner/package.json ops-runner/package-lock.json ops-runner/src/podcastIndex/feeds/parse.ts ops-runner/src/podcastIndex/feeds/slug.ts ops-runner/src/__tests__/podcastIndexParse.test.ts ops-runner/src/__tests__/podcastIndexSlug.test.ts
git commit -m "feat(podcast-index): the one feed parser, in ops-runner (full descriptions, hub, persons)"
```

---

### Task 9: Ingest planner + database adapter

**Files:**
- Create: `ops-runner/src/podcastIndex/feeds/ingest.ts`
- Create: `ops-runner/src/podcastIndex/feeds/db.ts`
- Test: `ops-runner/src/__tests__/podcastIndexIngest.test.ts`, `ops-runner/src/__tests__/podcastIndexFeedDb.test.ts`

**Interfaces:**
- Consumes: `parseFeed`, `ParsedEpisode` (Task 8), `generateEpisodeSlug` (Task 8), `normalizeEpisodeGuid`.
- Produces:
  - `ExistingEpisode { id; guid; slug; title; description; date_published; duration_seconds; audio_url; transcript_url }`
  - `IngestPlan { heals: Array<{ id: string; to: string }>; inserts: EpisodeInsert[]; updates: Array<{ id: string; patch: EpisodePatch }>; firstSync: boolean; bulk: boolean }`, `BULK_INSERT_THRESHOLD = 50`
  - `planIngest(podcastId, existing, parsed, now): IngestPlan`
  - `FeedDb { loadExisting(podcastId): Promise<ExistingEpisode[]>; applyPlan(podcastId, plan, now): Promise<{ insertedIds: string[] }>; getPodcastFeed(podcastId): Promise<{ id: string; feed_url: string | null } | null> }`, `createFeedDb(client: SupabaseClient): FeedDb`
  - `IngestResult { parsed; inserted; updated; healed; firstSync; bulk; hubUrl; selfUrl; insertedIds }`, `ingestFeed(db: FeedDb, podcastId, xml, now): Promise<IngestResult>`

- [ ] **Step 1: Write the failing planner test**

```ts
// ops-runner/src/__tests__/podcastIndexIngest.test.ts
import { BULK_INSERT_THRESHOLD, ingestFeed, planIngest, type ExistingEpisode, type FeedDb, type IngestPlan } from "../podcastIndex/feeds/ingest";
import type { ParsedEpisode } from "../podcastIndex/feeds/parse";

const now = new Date("2026-10-12T00:00:00Z");
const parsed = (guid: string, extra: Partial<ParsedEpisode> = {}): ParsedEpisode => ({
  guid, rawGuid: guid, title: `Ep ${guid}`, persons: [], ...extra,
});
const existing = (guid: string, extra: Partial<ExistingEpisode> = {}): ExistingEpisode => ({
  id: `id-${guid}`, guid, slug: `ep-${guid}`, title: `Ep ${guid}`, description: null,
  date_published: null, duration_seconds: null, audio_url: null, transcript_url: null, ...extra,
});

describe("planIngest", () => {
  it("inserts new guids with a unique slug and first_seen_at", () => {
    const plan = planIngest("pod", [existing("a", { slug: "same-title" })], [parsed("a"), parsed("b", { title: "Same Title" })], now);
    expect(plan.inserts).toHaveLength(1);
    expect(plan.inserts[0]).toMatchObject({ podcast_id: "pod", guid: "b", slug: "same-title-2", first_seen_at: now.toISOString() });
  });

  it("updates only fields that changed, and never nulls a field the feed omits", () => {
    const plan = planIngest(
      "pod",
      [existing("a", { title: "Old", description: "kept" })],
      [parsed("a", { title: "New" })],
      now,
    );
    expect(plan.updates).toEqual([{ id: "id-a", patch: { title: "New" } }]);
  });

  it("does nothing for an unchanged episode", () => {
    const plan = planIngest("pod", [existing("a")], [parsed("a")], now);
    expect(plan.inserts).toEqual([]);
    expect(plan.updates).toEqual([]);
  });

  it("heals a CDATA-wrapped stored guid instead of inserting a duplicate", () => {
    const plan = planIngest("pod", [existing("<![CDATA[x1]]>")], [parsed("x1")], now);
    expect(plan.heals).toEqual([{ id: "id-<![CDATA[x1]]>", to: "x1" }]);
    expect(plan.inserts).toEqual([]);
  });

  it("keeps the first of two items sharing a guid", () => {
    const plan = planIngest("pod", [], [parsed("a", { title: "First" }), parsed("a", { title: "Second" })], now);
    expect(plan.inserts.map((i) => i.title)).toEqual(["First"]);
  });

  it("flags a first sync and a bulk insert on a known show", () => {
    expect(planIngest("pod", [], [parsed("a")], now).firstSync).toBe(true);
    const many = Array.from({ length: BULK_INSERT_THRESHOLD + 1 }, (_, i) => parsed(`n${i}`));
    const plan = planIngest("pod", [existing("old")], many, now);
    expect(plan.firstSync).toBe(false);
    expect(plan.bulk).toBe(true);
  });
});

describe("ingestFeed", () => {
  it("parses, plans and applies through the FeedDb port", async () => {
    const applied: IngestPlan[] = [];
    const db: FeedDb = {
      loadExisting: async () => [existing("plain-guid")],
      applyPlan: async (_id, plan) => {
        applied.push(plan);
        return { insertedIds: plan.inserts.map((_, i) => `new-${i}`) };
      },
      getPodcastFeed: async () => null,
    };
    const xml = `<rss><channel><atom:link rel="hub" href="https://hub.example/"/>
      <item><guid>new-guid</guid><title>New</title></item>
      <item><guid>plain-guid</guid><title>Ep plain-guid</title></item></channel></rss>`;
    const r = await ingestFeed(db, "pod", xml, now);
    expect(r).toMatchObject({ parsed: 2, inserted: 1, updated: 0, hubUrl: "https://hub.example/", insertedIds: ["new-0"] });
    expect(applied[0].inserts[0].guid).toBe("new-guid");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexIngest.test.ts`
Expected: FAIL with "Cannot find module '../podcastIndex/feeds/ingest'".

- [ ] **Step 3: Write `ingest.ts`**

```ts
// ops-runner/src/podcastIndex/feeds/ingest.ts
// Diff a parsed feed against stored episodes (spec §5.3). Pure planning here;
// db.ts applies the plan. Unlike the app's old feedSync, an unchanged episode
// costs no write, which matters when a 2,500-episode feed is checked every 3 min.
import { normalizeEpisodeGuid } from "../../shared";
import { parseFeed, type ParsedEpisode } from "./parse";
import { generateEpisodeSlug } from "./slug";

export const BULK_INSERT_THRESHOLD = 50;

export interface ExistingEpisode {
  id: string;
  guid: string;
  slug: string;
  title: string;
  description: string | null;
  date_published: string | null;
  duration_seconds: number | null;
  audio_url: string | null;
  transcript_url: string | null;
}

export interface EpisodeInsert {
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
  transcript_url: string | null;
  transcript_mime: string | null;
  first_seen_at: string;
}

export type EpisodePatch = Partial<
  Pick<EpisodeInsert, "title" | "description" | "date_published" | "duration_seconds" | "audio_url" | "transcript_url">
>;

export interface IngestPlan {
  heals: Array<{ id: string; to: string }>;
  inserts: EpisodeInsert[];
  updates: Array<{ id: string; patch: EpisodePatch }>;
  /** The show had no stored episodes: every insert is catalog, not news. */
  firstSync: boolean;
  /** Many inserts on a known show (a host migration that changed every guid): not news either. */
  bulk: boolean;
}

export interface FeedDb {
  loadExisting(podcastId: string): Promise<ExistingEpisode[]>;
  applyPlan(podcastId: string, plan: IngestPlan, now: Date): Promise<{ insertedIds: string[] }>;
  getPodcastFeed(podcastId: string): Promise<{ id: string; feed_url: string | null } | null>;
}

export interface IngestResult {
  parsed: number;
  inserted: number;
  updated: number;
  healed: number;
  firstSync: boolean;
  bulk: boolean;
  hubUrl: string | null;
  selfUrl: string | null;
  insertedIds: string[];
}

export function planIngest(podcastId: string, existing: ExistingEpisode[], parsed: ParsedEpisode[], now: Date): IngestPlan {
  const heals: IngestPlan["heals"] = [];
  const byGuid = new Map<string, ExistingEpisode>();
  const storedGuids = new Set(existing.map((e) => e.guid));
  for (const e of existing) {
    const bare = normalizeEpisodeGuid(e.guid);
    if (bare && bare !== e.guid && !storedGuids.has(bare)) {
      heals.push({ id: e.id, to: bare });
      byGuid.set(bare, e);
    } else {
      byGuid.set(e.guid, e);
    }
  }

  const usedSlugs = new Set(existing.map((e) => e.slug));
  const inserts: EpisodeInsert[] = [];
  const updates: IngestPlan["updates"] = [];
  const seen = new Set<string>();

  for (const p of parsed) {
    if (seen.has(p.guid)) continue;
    seen.add(p.guid);
    const match = byGuid.get(p.guid);
    if (!match) {
      const slug = generateEpisodeSlug(p.title, usedSlugs);
      usedSlugs.add(slug);
      inserts.push({
        podcast_id: podcastId,
        guid: p.guid,
        slug,
        title: p.title,
        description: p.description ?? null,
        date_published: p.datePublished ?? null,
        duration_seconds: p.durationSeconds ?? null,
        audio_url: p.audioUrl ?? null,
        episode_url: p.episodeUrl ?? null,
        image_url: p.imageUrl ?? null,
        transcript_url: p.transcriptUrl ?? null,
        transcript_mime: p.transcriptMime ?? null,
        first_seen_at: now.toISOString(),
      });
      continue;
    }
    const patch: EpisodePatch = {};
    if (p.title && p.title !== match.title) patch.title = p.title;
    if (p.description !== undefined && p.description !== match.description) patch.description = p.description;
    if (p.datePublished !== undefined && p.datePublished !== match.date_published) patch.date_published = p.datePublished;
    if (p.durationSeconds !== undefined && p.durationSeconds !== match.duration_seconds) patch.duration_seconds = p.durationSeconds;
    if (p.audioUrl !== undefined && p.audioUrl !== match.audio_url) patch.audio_url = p.audioUrl;
    if (p.transcriptUrl !== undefined && p.transcriptUrl !== match.transcript_url) patch.transcript_url = p.transcriptUrl;
    if (Object.keys(patch).length > 0) updates.push({ id: match.id, patch });
  }

  const firstSync = existing.length === 0;
  return { heals, inserts, updates, firstSync, bulk: !firstSync && inserts.length > BULK_INSERT_THRESHOLD };
}

export async function ingestFeed(db: FeedDb, podcastId: string, xml: string, now: Date): Promise<IngestResult> {
  const feed = parseFeed(xml);
  const existing = await db.loadExisting(podcastId);
  const plan = planIngest(podcastId, existing, feed.episodes, now);
  const { insertedIds } = await db.applyPlan(podcastId, plan, now);
  return {
    parsed: feed.episodes.length,
    inserted: insertedIds.length,
    updated: plan.updates.length,
    healed: plan.heals.length,
    firstSync: plan.firstSync,
    bulk: plan.bulk,
    hubUrl: feed.hubUrl,
    selfUrl: feed.selfUrl,
    insertedIds,
  };
}
```

- [ ] **Step 4: Run the planner test**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexIngest.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Write the failing adapter test (paging + concurrent insert)**

```ts
// ops-runner/src/__tests__/podcastIndexFeedDb.test.ts
import { createFeedDb } from "../podcastIndex/feeds/db";
import type { IngestPlan } from "../podcastIndex/feeds/ingest";

function fakeClient(opts: { rows: number; insertError?: { code: string } }) {
  const ranges: Array<[number, number]> = [];
  const inserted: unknown[] = [];
  const all = Array.from({ length: opts.rows }, (_, i) => ({
    id: `id${i}`, guid: `g${i}`, slug: `s${i}`, title: "t", description: null,
    date_published: null, duration_seconds: null, audio_url: null, transcript_url: null,
  }));
  const client = {
    from: (table: string) => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        range: (a: number, b: number) => {
          ranges.push([a, b]);
          return Promise.resolve({ data: all.slice(a, b + 1), error: null });
        },
        insert: (rows: Array<{ guid: string }>) => ({
          select: () => {
            if (opts.insertError && rows.length > 1) return Promise.resolve({ data: null, error: opts.insertError });
            if (opts.insertError && rows[0].guid === "dup") return Promise.resolve({ data: null, error: opts.insertError });
            inserted.push(...rows);
            return Promise.resolve({ data: rows.map((r) => ({ id: `new-${r.guid}`, guid: r.guid })), error: null });
          },
        }),
        update: () => ({ eq: () => Promise.resolve({ error: null }) }),
      };
      void table;
      return chain;
    },
  };
  return { client: client as any, ranges, inserted };
}

const plan = (guids: string[]): IngestPlan => ({
  heals: [],
  updates: [],
  firstSync: false,
  bulk: false,
  inserts: guids.map((g) => ({
    podcast_id: "pod", guid: g, slug: g, title: g, description: null, date_published: null, duration_seconds: null,
    audio_url: null, episode_url: null, image_url: null, transcript_url: null, transcript_mime: null, first_seen_at: "x",
  })),
});

describe("createFeedDb.loadExisting", () => {
  it("pages past PostgREST's 1,000-row cap", async () => {
    const { client, ranges } = fakeClient({ rows: 2500 });
    const rows = await createFeedDb(client).loadExisting("pod");
    expect(rows).toHaveLength(2500);
    expect(ranges).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
});

describe("createFeedDb.applyPlan", () => {
  it("treats a concurrent insert (23505) as already there and keeps the rest", async () => {
    const { client, inserted } = fakeClient({ rows: 0, insertError: { code: "23505" } });
    const out = await createFeedDb(client).applyPlan("pod", plan(["ok1", "dup", "ok2"]), new Date());
    expect(out.insertedIds).toEqual(["new-ok1", "new-ok2"]);
    expect((inserted as Array<{ guid: string }>).map((r) => r.guid)).toEqual(["ok1", "ok2"]);
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexFeedDb.test.ts`
Expected: FAIL with "Cannot find module '../podcastIndex/feeds/db'".

- [ ] **Step 7: Write `db.ts`**

```ts
// ops-runner/src/podcastIndex/feeds/db.ts
// Supabase adapter for feed ingest. Two traps it exists to handle:
//  - PostgREST returns at most 1,000 rows per request (g13): a 2,500-episode
//    feed read in one call would make 1,500 old episodes look new.
//  - The checker and an on-demand sync can ingest one show at the same moment:
//    the loser's insert hits UNIQUE(podcast_id, guid), which means "already
//    there", not failure.
import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "../../log";
import type { EpisodeInsert, ExistingEpisode, FeedDb, IngestPlan } from "./ingest";

const PAGE = 1000;
const INSERT_CHUNK = 200;
const UPDATE_CONCURRENCY = 10;
const EXISTING_COLUMNS = "id, guid, slug, title, description, date_published, duration_seconds, audio_url, transcript_url";

export function createFeedDb(client: SupabaseClient): FeedDb {
  async function insertRows(rows: EpisodeInsert[]): Promise<string[]> {
    const { data, error } = await client.from("episodes").insert(rows).select("id, guid");
    if (!error) return (data ?? []).map((r) => r.id as string);
    if (error.code !== "23505") throw new Error(`episodes insert failed: ${error.code}`);
    if (rows.length === 1) {
      log.info("podcast-index: episode already inserted by a concurrent sync", { guid: rows[0].guid });
      return [];
    }
    const ids: string[] = [];
    for (const row of rows) ids.push(...(await insertRows([row])));
    return ids;
  }

  return {
    async loadExisting(podcastId) {
      const out: ExistingEpisode[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await client
          .from("episodes")
          .select(EXISTING_COLUMNS)
          .eq("podcast_id", podcastId)
          .order("id", { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) throw new Error(`episodes read failed: ${error.code}`);
        const rows = (data ?? []) as ExistingEpisode[];
        out.push(...rows);
        if (rows.length < PAGE) return out;
      }
    },

    async applyPlan(podcastId: string, plan: IngestPlan, now: Date) {
      for (const heal of plan.heals) {
        const { error } = await client.from("episodes").update({ guid: heal.to }).eq("id", heal.id);
        if (error) log.warn("podcast-index: guid heal failed", { id: heal.id, code: error.code });
      }

      const insertedIds: string[] = [];
      for (let i = 0; i < plan.inserts.length; i += INSERT_CHUNK) {
        insertedIds.push(...(await insertRows(plan.inserts.slice(i, i + INSERT_CHUNK))));
      }

      for (let i = 0; i < plan.updates.length; i += UPDATE_CONCURRENCY) {
        await Promise.all(
          plan.updates.slice(i, i + UPDATE_CONCURRENCY).map(async (u) => {
            const { error } = await client.from("episodes").update(u.patch).eq("id", u.id);
            if (error) log.warn("podcast-index: episode update failed", { id: u.id, code: error.code });
          }),
        );
      }

      await client.from("podcasts").update({ last_episodes_synced_at: now.toISOString() }).eq("id", podcastId);
      return { insertedIds };
    },

    async getPodcastFeed(podcastId) {
      const { data, error } = await client.from("podcasts").select("id, feed_url").eq("id", podcastId).maybeSingle();
      if (error) throw new Error(`podcast read failed: ${error.code}`);
      return (data as { id: string; feed_url: string | null } | null) ?? null;
    },
  };
}
```

The fake client in the test needs `maybeSingle` only for `getPodcastFeed`, which these tests do not call.

- [ ] **Step 8: Run both tests**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexIngest.test.ts src/__tests__/podcastIndexFeedDb.test.ts && npm run typecheck`
Expected: PASS (9 tests).

- [ ] **Step 9: Commit (on Ankit's go)**

```bash
git add ops-runner/src/podcastIndex/feeds/ingest.ts ops-runner/src/podcastIndex/feeds/db.ts ops-runner/src/__tests__/podcastIndexIngest.test.ts ops-runner/src/__tests__/podcastIndexFeedDb.test.ts
git commit -m "feat(podcast-index): feed ingest planner and episodes adapter"
```

---

### Task 10: Conditional fetch

**Files:**
- Create: `ops-runner/src/podcastIndex/feeds/fetchFeed.ts`
- Test: `ops-runner/src/__tests__/podcastIndexFetchFeed.test.ts`

**Interfaces:**
- Consumes: `FeedCheckError` (Task 7).
- Produces: `FEED_USER_AGENT`, `FetchFeedResult = { kind: "not_modified"; status: 304 } | { kind: "ok"; status: number; body: string; etag: string | null; lastModified: string | null; finalUrl: string } | { kind: "failed"; code: FeedCheckError; status: number | null }`, `fetchFeed(url, opts?: { etag?: string | null; lastModified?: string | null; timeoutMs?: number }, fetchImpl?: typeof fetch): Promise<FetchFeedResult>`.

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexFetchFeed.test.ts
import { FEED_USER_AGENT, fetchFeed } from "../podcastIndex/feeds/fetchFeed";

const response = (status: number, body = "", headers: Record<string, string> = {}, url = "https://feeds.example/a") =>
  ({ status, ok: status >= 200 && status < 300, url, headers: new Headers(headers), text: async () => body }) as unknown as Response;

describe("fetchFeed", () => {
  it("sends the conditional headers and our user agent", async () => {
    const f = jest.fn(async () => response(304));
    const r = await fetchFeed("https://feeds.example/a", { etag: '"e1"', lastModified: "Mon, 12 Oct 2026 00:00:00 GMT" }, f as any);
    expect(r).toEqual({ kind: "not_modified", status: 304 });
    const headers = (f.mock.calls[0] as any)[1].headers as Record<string, string>;
    expect(headers["If-None-Match"]).toBe('"e1"');
    expect(headers["If-Modified-Since"]).toBe("Mon, 12 Oct 2026 00:00:00 GMT");
    expect(headers["User-Agent"]).toBe(FEED_USER_AGENT);
  });

  it("returns the body, validators and the final URL after redirects", async () => {
    const f = jest.fn(async () => response(200, "<rss/>", { etag: '"e2"', "last-modified": "x" }, "https://feeds.megaphone.fm/new"));
    expect(await fetchFeed("https://old.example/a", {}, f as any)).toEqual({
      kind: "ok", status: 200, body: "<rss/>", etag: '"e2"', lastModified: "x", finalUrl: "https://feeds.megaphone.fm/new",
    });
  });

  it.each([
    [404, "http_4xx"],
    [410, "gone"],
    [503, "http_5xx"],
  ])("maps HTTP %i to %s", async (status, code) => {
    const f = jest.fn(async () => response(status));
    expect(await fetchFeed("https://feeds.example/a", {}, f as any)).toEqual({ kind: "failed", code, status });
  });

  it("maps an abort to timeout and other throws to network", async () => {
    const abort = jest.fn(async () => { const e = new Error("aborted"); e.name = "AbortError"; throw e; });
    expect(await fetchFeed("https://feeds.example/a", {}, abort as any)).toEqual({ kind: "failed", code: "timeout", status: null });
    const boom = jest.fn(async () => { throw new Error("ECONNRESET"); });
    expect(await fetchFeed("https://feeds.example/a", {}, boom as any)).toEqual({ kind: "failed", code: "network", status: null });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexFetchFeed.test.ts`
Expected: FAIL with "Cannot find module".

- [ ] **Step 3: Write the implementation**

```ts
// ops-runner/src/podcastIndex/feeds/fetchFeed.ts
// One conditional GET (spec §5.1). An honest bot User-Agent lets hosts drop our
// fetches from their download statistics (IAB / OPAWG filters).
import type { FeedCheckError } from "./schedule";

export const FEED_USER_AGENT = "dLogosIndexer/1.0 (+https://dlogos.xyz/bot)";
const DEFAULT_TIMEOUT_MS = 15_000;

export type FetchFeedResult =
  | { kind: "not_modified"; status: 304 }
  | { kind: "ok"; status: number; body: string; etag: string | null; lastModified: string | null; finalUrl: string }
  | { kind: "failed"; code: FeedCheckError; status: number | null };

export async function fetchFeed(
  url: string,
  opts: { etag?: string | null; lastModified?: string | null; timeoutMs?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<FetchFeedResult> {
  const headers: Record<string, string> = {
    "User-Agent": FEED_USER_AGENT,
    Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1",
  };
  if (opts.etag) headers["If-None-Match"] = opts.etag;
  if (opts.lastModified) headers["If-Modified-Since"] = opts.lastModified;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { headers, redirect: "follow", signal: controller.signal });
    if (res.status === 304) return { kind: "not_modified", status: 304 };
    if (res.status === 410) return { kind: "failed", code: "gone", status: 410 };
    if (res.status >= 500) return { kind: "failed", code: "http_5xx", status: res.status };
    if (!res.ok) return { kind: "failed", code: "http_4xx", status: res.status };
    return {
      kind: "ok",
      status: res.status,
      body: await res.text(),
      etag: res.headers.get("etag"),
      lastModified: res.headers.get("last-modified"),
      finalUrl: res.url || url,
    };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    return { kind: "failed", code: aborted ? "timeout" : "network", status: null };
  } finally {
    clearTimeout(timer);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexFetchFeed.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit (on Ankit's go)**

```bash
git add ops-runner/src/podcastIndex/feeds/fetchFeed.ts ops-runner/src/__tests__/podcastIndexFetchFeed.test.ts
git commit -m "feat(podcast-index): conditional feed fetch"
```

---

### Task 11: Tracking repo + the feed checker

**Files:**
- Create: `ops-runner/src/podcastIndex/feeds/tracking.ts`
- Create: `ops-runner/src/podcastIndex/feeds/checker.ts`
- Test: `ops-runner/src/__tests__/podcastIndexChecker.test.ts`

**Interfaces:**
- Consumes: `fetchFeed`, `FetchFeedResult` (Task 10); `ingestFeed`, `FeedDb`, `IngestResult` (Task 9); `hostFamilyFor`, `pollIntervalFor`, `nextCheckAt`, `TrackingTier` (Task 7); `FeedParseError` (Task 8).
- Produces:
  - `TrackingRow { podcast_id; tier: TrackingTier; feed_url; host_family; poll_interval_s; etag; last_modified; consecutive_failures; websub_hub; websub_topic; websub_lease_until }`
  - `TrackingRepo { claimDue(limit: number, leaseSeconds: number): Promise<TrackingRow[]>; record(podcastId: string, patch: Record<string, unknown>): Promise<void> }`, `createTrackingRepo(client): TrackingRepo`
  - `buildCheckPatch(row, outcome: CheckOutcome, now): Record<string, unknown>` with `CheckOutcome = { kind: "unchanged" } | { kind: "changed"; finalUrl: string; etag: string | null; lastModified: string | null; status: number; ingest: IngestResult } | { kind: "failed"; code: FeedCheckError; status: number | null }`
  - `CheckerDeps { repo: TrackingRepo; feedDb: FeedDb; fetchFeed(url, opts): Promise<FetchFeedResult>; now: () => Date; ingest: (db: FeedDb, podcastId: string, xml: string, now: Date) => Promise<IngestResult> }`, `realCheckerDeps(repo, feedDb): CheckerDeps`, `checkFeed(deps, row): Promise<CheckOutcome>`, `runFeedCheckOnce(deps, batchSize): Promise<CheckStats>` with `CheckStats { claimed; unchanged; changed; failed; inserted }`, `startFeedChecker(deps, getSettings, opts?: { tickMs?: number }): { stop(): Promise<void> }`, `LEASE_SECONDS = 120`.

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexChecker.test.ts
import { buildCheckPatch, checkFeed, runFeedCheckOnce, type CheckerDeps } from "../podcastIndex/feeds/checker";
import { FeedParseError } from "../podcastIndex/feeds/parse";
import type { TrackingRow } from "../podcastIndex/feeds/tracking";
import { ingestFeed, type IngestResult } from "../podcastIndex/feeds/ingest";

const now = new Date("2026-10-12T00:00:00Z");
const row = (extra: Partial<TrackingRow> = {}): TrackingRow => ({
  podcast_id: "pod", tier: "realtime", feed_url: "https://feeds.megaphone.fm/x", host_family: "megaphone",
  poll_interval_s: 180, etag: null, last_modified: null, consecutive_failures: 0, websub_hub: null, websub_topic: null,
  websub_lease_until: null, ...extra,
});
const ingest = (extra: Partial<IngestResult> = {}): IngestResult => ({
  parsed: 3, inserted: 1, updated: 0, healed: 0, firstSync: false, bulk: false, hubUrl: null, selfUrl: null, insertedIds: ["e1"], ...extra,
});

describe("buildCheckPatch", () => {
  it("stamps a real new episode and schedules the next poll", () => {
    const p = buildCheckPatch(row(), { kind: "changed", finalUrl: "https://feeds.megaphone.fm/x", etag: '"e"', lastModified: null, status: 200, ingest: ingest() }, now);
    expect(p).toMatchObject({
      last_new_episode_at: now.toISOString(), last_changed_at: now.toISOString(), etag: '"e"', last_status: 200,
      consecutive_failures: 0, last_error: null, lease_until: null, next_check_at: "2026-10-12T00:03:00.000Z",
    });
  });

  it("does not stamp a bulk or first-sync insert as news", () => {
    for (const flags of [{ bulk: true }, { firstSync: true }]) {
      const p = buildCheckPatch(row(), { kind: "changed", finalUrl: row().feed_url, etag: null, lastModified: null, status: 200, ingest: ingest(flags) }, now);
      expect(p.last_new_episode_at).toBeUndefined();
    }
  });

  it("follows a redirect to a new host", () => {
    const p = buildCheckPatch(
      row({ feed_url: "https://old.example/x", host_family: "other", poll_interval_s: 300 }),
      { kind: "changed", finalUrl: "https://rss.art19.com/x", etag: null, lastModified: null, status: 200, ingest: ingest({ inserted: 0, insertedIds: [] }) },
      now,
    );
    expect(p).toMatchObject({ host_family: "art19", poll_interval_s: 60 });
  });

  it("records an advertised hub but keeps the host interval until a subscription is confirmed", () => {
    const changed = { kind: "changed" as const, finalUrl: row().feed_url, etag: null, lastModified: null, status: 200, ingest: ingest({ hubUrl: "https://hub.example/", selfUrl: "https://self.example/x" }) };
    expect(buildCheckPatch(row(), changed, now)).toMatchObject({
      websub_hub: "https://hub.example/", websub_topic: "https://self.example/x", poll_interval_s: 180,
    });
    const leased = row({ websub_lease_until: "2026-10-20T00:00:00Z" });
    expect(buildCheckPatch(leased, changed, now)).toMatchObject({ poll_interval_s: 900 });
  });

  it("backs off on failure and records a fixed code", () => {
    const p = buildCheckPatch(row({ consecutive_failures: 2 }), { kind: "failed", code: "parse_failed", status: 200 }, now);
    expect(p).toMatchObject({ consecutive_failures: 3, last_error: "parse_failed", next_check_at: "2026-10-12T00:24:00.000Z" });
  });
});

describe("checkFeed", () => {
  const deps = (fetchResult: any, ingestImpl?: () => Promise<IngestResult>): CheckerDeps => ({
    repo: { claimDue: jest.fn(), record: jest.fn() },
    feedDb: { loadExisting: jest.fn(async () => []), applyPlan: jest.fn(async () => ({ insertedIds: [] })), getPodcastFeed: jest.fn() },
    fetchFeed: jest.fn(async () => fetchResult),
    now: () => now,
    ingest: ingestImpl ?? (async () => ingest()),
  });

  it("treats an HTML page as parse_failed and writes no episodes", async () => {
    const d = deps({ kind: "ok", status: 200, body: "<html>Just a moment...</html>", etag: null, lastModified: null, finalUrl: row().feed_url });
    // The REAL ingest, so the guarantee is end to end: the parse fails before
    // anything is read or written.
    d.ingest = ingestFeed;
    expect(await checkFeed(d, row())).toEqual({ kind: "failed", code: "parse_failed", status: 200 });
    expect(d.feedDb.loadExisting).not.toHaveBeenCalled();
    expect(d.feedDb.applyPlan).not.toHaveBeenCalled();
  });

  it("lets a non-parse error escape (runFeedCheckOnce records it as network)", async () => {
    const d = deps({ kind: "ok", status: 200, body: "<rss/>", etag: null, lastModified: null, finalUrl: row().feed_url });
    d.ingest = jest.fn(async () => {
      throw new Error("episodes read failed: 57014");
    });
    await expect(checkFeed(d, row())).rejects.toThrow("57014");
    d.ingest = jest.fn(async () => {
      throw new FeedParseError("not a feed");
    });
    expect(await checkFeed(d, row())).toEqual({ kind: "failed", code: "parse_failed", status: 200 });
  });

  it("returns unchanged on 304 without ingesting", async () => {
    const d = deps({ kind: "not_modified", status: 304 });
    expect(await checkFeed(d, row())).toEqual({ kind: "unchanged" });
  });
});

describe("runFeedCheckOnce", () => {
  it("claims, checks and records every row", async () => {
    const record = jest.fn(async () => undefined);
    const d: CheckerDeps = {
      repo: { claimDue: jest.fn(async () => [row({ podcast_id: "a" }), row({ podcast_id: "b" })]), record },
      feedDb: { loadExisting: jest.fn(), applyPlan: jest.fn(), getPodcastFeed: jest.fn() },
      fetchFeed: jest.fn(async () => ({ kind: "not_modified", status: 304 })) as any,
      now: () => now,
      ingest: jest.fn(),
    };
    const stats = await runFeedCheckOnce(d, 10);
    expect(stats).toMatchObject({ claimed: 2, unchanged: 2, changed: 0, failed: 0 });
    expect(record).toHaveBeenCalledTimes(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexChecker.test.ts`
Expected: FAIL with "Cannot find module".

- [ ] **Step 3: Write `tracking.ts`**

```ts
// ops-runner/src/podcastIndex/feeds/tracking.ts
// podcast_tracking access for the checker: claim due feeds (lease + SKIP
// LOCKED inside claim_feed_checks), then write each check's outcome.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TrackingTier } from "./schedule";

export interface TrackingRow {
  podcast_id: string;
  tier: TrackingTier;
  feed_url: string;
  host_family: string;
  poll_interval_s: number;
  etag: string | null;
  last_modified: string | null;
  consecutive_failures: number;
  websub_hub: string | null;
  websub_topic: string | null;
  websub_lease_until: string | null;
}

export interface TrackingRepo {
  claimDue(limit: number, leaseSeconds: number): Promise<TrackingRow[]>;
  record(podcastId: string, patch: Record<string, unknown>): Promise<void>;
}

export function createTrackingRepo(client: SupabaseClient): TrackingRepo {
  return {
    async claimDue(limit, leaseSeconds) {
      const { data, error } = await client.rpc("claim_feed_checks", { p_limit: limit, p_lease_seconds: leaseSeconds });
      if (error) throw new Error(`claim_feed_checks failed: ${error.code}`);
      return (data ?? []) as TrackingRow[];
    },
    async record(podcastId, patch) {
      const { error } = await client.from("podcast_tracking").update(patch).eq("podcast_id", podcastId);
      if (error) throw new Error(`podcast_tracking update failed: ${error.code}`);
    },
  };
}
```

- [ ] **Step 4: Write `checker.ts`**

```ts
// ops-runner/src/podcastIndex/feeds/checker.ts
// The feed checker loop (spec §5.1): claim due feeds, conditional GET, ingest,
// record the outcome and the next check time. One bad feed never stops a pass.
import type { PodcastIndexSettings } from "../../shared";
import { detectionActive } from "../../shared";
import { log } from "../../log";
import { fetchFeed, type FetchFeedResult } from "./fetchFeed";
import { ingestFeed, type FeedDb, type IngestResult } from "./ingest";
import { FeedParseError } from "./parse";
import { hostFamilyFor, nextCheckAt, pollIntervalFor, type FeedCheckError } from "./schedule";
import type { TrackingRepo, TrackingRow } from "./tracking";

export const LEASE_SECONDS = 120;
const CHECK_CONCURRENCY = 4;
const TICK_MS = 5_000;

export type CheckOutcome =
  | { kind: "unchanged" }
  | { kind: "changed"; finalUrl: string; etag: string | null; lastModified: string | null; status: number; ingest: IngestResult }
  | { kind: "failed"; code: FeedCheckError; status: number | null };

export interface CheckerDeps {
  repo: TrackingRepo;
  feedDb: FeedDb;
  fetchFeed: (url: string, opts: { etag?: string | null; lastModified?: string | null }) => Promise<FetchFeedResult>;
  now: () => Date;
  ingest: (db: FeedDb, podcastId: string, xml: string, now: Date) => Promise<IngestResult>;
}

export interface CheckStats {
  claimed: number;
  unchanged: number;
  changed: number;
  failed: number;
  inserted: number;
}

export function buildCheckPatch(row: TrackingRow, outcome: CheckOutcome, now: Date): Record<string, unknown> {
  const base = { last_checked_at: now.toISOString(), lease_until: null };

  if (outcome.kind === "failed") {
    const failures = row.consecutive_failures + 1;
    return {
      ...base,
      last_status: outcome.status,
      last_error: outcome.code,
      consecutive_failures: failures,
      next_check_at: nextCheckAt({ intervalS: row.poll_interval_s, consecutiveFailures: failures, failed: true }, now).toISOString(),
    };
  }

  if (outcome.kind === "unchanged") {
    return {
      ...base,
      last_status: 304,
      last_error: null,
      consecutive_failures: 0,
      next_check_at: nextCheckAt({ intervalS: row.poll_interval_s, consecutiveFailures: 0, failed: false }, now).toISOString(),
    };
  }

  const family = hostFamilyFor(outcome.finalUrl);
  const hub = outcome.ingest.hubUrl;
  // Only a CONFIRMED subscription earns the 15-minute safety poll. A hub the
  // feed merely advertises (or push switched off in settings) keeps the host's
  // own interval, or detection would get slower, not faster.
  const pushed = !!row.websub_lease_until && Date.parse(row.websub_lease_until) > now.getTime();
  const interval = pollIntervalFor(row.tier, family, pushed);
  const patch: Record<string, unknown> = {
    ...base,
    last_status: outcome.status,
    last_error: null,
    consecutive_failures: 0,
    etag: outcome.etag,
    last_modified: outcome.lastModified,
    last_changed_at: now.toISOString(),
    host_family: family,
    poll_interval_s: interval,
    websub_hub: hub,
    websub_topic: hub ? outcome.ingest.selfUrl ?? outcome.finalUrl : null,
    next_check_at: nextCheckAt({ intervalS: interval, consecutiveFailures: 0, failed: false }, now).toISOString(),
  };
  if (outcome.ingest.inserted > 0 && !outcome.ingest.bulk && !outcome.ingest.firstSync) {
    patch.last_new_episode_at = now.toISOString();
  }
  return patch;
}

export async function checkFeed(deps: CheckerDeps, row: TrackingRow): Promise<CheckOutcome> {
  const fetched = await deps.fetchFeed(row.feed_url, { etag: row.etag, lastModified: row.last_modified });
  if (fetched.kind === "not_modified") return { kind: "unchanged" };
  if (fetched.kind === "failed") return { kind: "failed", code: fetched.code, status: fetched.status };
  try {
    const ingest = await deps.ingest(deps.feedDb, row.podcast_id, fetched.body, deps.now());
    return { kind: "changed", finalUrl: fetched.finalUrl, etag: fetched.etag, lastModified: fetched.lastModified, status: fetched.status, ingest };
  } catch (err) {
    if (err instanceof FeedParseError) return { kind: "failed", code: "parse_failed", status: fetched.status };
    throw err;
  }
}

export async function runFeedCheckOnce(deps: CheckerDeps, batchSize: number): Promise<CheckStats> {
  const rows = await deps.repo.claimDue(batchSize, LEASE_SECONDS);
  const stats: CheckStats = { claimed: rows.length, unchanged: 0, changed: 0, failed: 0, inserted: 0 };
  for (let i = 0; i < rows.length; i += CHECK_CONCURRENCY) {
    await Promise.all(
      rows.slice(i, i + CHECK_CONCURRENCY).map(async (row) => {
        let outcome: CheckOutcome;
        try {
          outcome = await checkFeed(deps, row);
        } catch (err) {
          log.error("podcast-index: feed check threw", { podcastId: row.podcast_id, message: err instanceof Error ? err.message : String(err) });
          outcome = { kind: "failed", code: "network", status: null };
        }
        stats[outcome.kind]++;
        if (outcome.kind === "changed") {
          stats.inserted += outcome.ingest.inserted;
          if (outcome.ingest.bulk) log.warn("podcast-index: bulk insert, not counted as new", { podcastId: row.podcast_id, inserted: outcome.ingest.inserted });
        }
        await deps.repo.record(row.podcast_id, buildCheckPatch(row, outcome, deps.now()));
      }),
    );
  }
  return stats;
}

export function startFeedChecker(
  deps: CheckerDeps,
  getSettings: () => Promise<PodcastIndexSettings>,
  opts: { tickMs?: number } = {},
): { stop(): Promise<void> } {
  let stopped = false;
  const loop = (async () => {
    while (!stopped) {
      try {
        const settings = await getSettings();
        if (detectionActive(settings)) {
          const perTick = Math.max(1, Math.ceil(settings.detection.maxChecksPerMinute / (60_000 / (opts.tickMs ?? TICK_MS))));
          const stats = await runFeedCheckOnce(deps, Math.min(settings.detection.batchSize, perTick));
          if (stats.claimed > 0) log.info("podcast-index: feed pass", { ...stats });
        }
      } catch (err) {
        log.error("podcast-index: feed pass failed", { message: err instanceof Error ? err.message : String(err) });
      }
      await new Promise((r) => setTimeout(r, opts.tickMs ?? TICK_MS));
    }
  })();
  return {
    async stop() {
      stopped = true;
      await loop;
    },
  };
}

/** Production wiring for CheckerDeps. */
export function realCheckerDeps(repo: TrackingRepo, feedDb: FeedDb): CheckerDeps {
  return { repo, feedDb, fetchFeed: (url, o) => fetchFeed(url, o), now: () => new Date(), ingest: ingestFeed };
}
```

- [ ] **Step 5: Run the tests**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexChecker.test.ts && npm run typecheck`
Expected: PASS (9 tests).

- [ ] **Step 6: Commit (on Ankit's go)**

```bash
git add ops-runner/src/podcastIndex/feeds/tracking.ts ops-runner/src/podcastIndex/feeds/checker.ts ops-runner/src/__tests__/podcastIndexChecker.test.ts
git commit -m "feat(podcast-index): feed checker loop over podcast_tracking"
```

---

### Task 12: Settings, heartbeat, the index process, PM2 and deploy

**Files:**
- Create: `ops-runner/src/podcastIndex/settings.ts`
- Create: `ops-runner/src/podcastIndex/heartbeat.ts`
- Create: `ops-runner/src/podcastIndex/process.ts`
- Modify: `ops-runner/src/main.ts`
- Modify: `ops-runner/src/http/routes/health.ts`
- Modify: `ops-runner/ecosystem.config.cjs`
- Modify: `ops-runner/deploy/deploy.sh:50-56`
- Test: `ops-runner/src/__tests__/podcastIndexProcess.test.ts`

**Interfaces:**
- Consumes: `parsePodcastIndexSettings`, `PODCAST_INDEX_SETTINGS_KEY`, `DISABLED_PODCAST_INDEX_SETTINGS` (Task 5); `startFeedChecker`, `realCheckerDeps` (Task 11); `createTrackingRepo` (Task 11); `createFeedDb` (Task 9).
- Produces: `createSettingsReader(client, ttlMs?): () => Promise<PodcastIndexSettings>`, `INDEX_SERVICE = "podcast-index"`, `beat(client, info): Promise<void>`, `IndexProcessDeps { getSettings; startChecker; beat; renewWebsub? }`, `startIndexProcess(deps): { stop(): Promise<void> }`, route `GET /health/index` → `{ lastBeatAt: string | null; ageSeconds: number | null }`. Task 14 adds `renewWebsub` to the deps.

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexProcess.test.ts
import { createSettingsReader } from "../podcastIndex/settings";
import { startIndexProcess } from "../podcastIndex/process";

function settingsClient(value: string | null, error: { code: string } | null = null) {
  const maybeSingle = jest.fn(async () => ({ data: value === null ? null : { value }, error }));
  return { client: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) } as any, maybeSingle };
}

describe("createSettingsReader", () => {
  it("parses the row and caches it for the TTL", async () => {
    const { client, maybeSingle } = settingsClient(JSON.stringify({ enabled: true, detection: { enabled: true, maxChecksPerMinute: 60, batchSize: 5, websub: false } }));
    let t = 0;
    const read = createSettingsReader(client, 30_000, () => t);
    expect((await read()).enabled).toBe(true);
    t = 10_000;
    await read();
    expect(maybeSingle).toHaveBeenCalledTimes(1);
    t = 31_000;
    await read();
    expect(maybeSingle).toHaveBeenCalledTimes(2);
  });

  it("fails closed on a read error", async () => {
    const { client } = settingsClient(null, { code: "57014" });
    expect((await createSettingsReader(client)()).enabled).toBe(false);
  });
});

describe("startIndexProcess", () => {
  it("starts the checker and beats, and stops both", async () => {
    const stopChecker = jest.fn(async () => undefined);
    const beat = jest.fn(async () => undefined);
    const proc = startIndexProcess({
      getSettings: async () => ({ enabled: false, detection: { enabled: false, maxChecksPerMinute: 1, batchSize: 1, websub: false } }),
      startChecker: () => ({ stop: stopChecker }),
      beat,
      beatEveryMs: 10,
    });
    await new Promise((r) => setTimeout(r, 35));
    await proc.stop();
    expect(beat.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(stopChecker).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexProcess.test.ts`
Expected: FAIL with "Cannot find module".

- [ ] **Step 3: Write `settings.ts`, `heartbeat.ts`, `process.ts`**

```ts
// ops-runner/src/podcastIndex/settings.ts
// Reads app_configs.podcast_index_settings through the shared fail-closed
// parser, cached briefly so the 5-second checker loop is not a DB read per tick.
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DISABLED_PODCAST_INDEX_SETTINGS,
  PODCAST_INDEX_SETTINGS_KEY,
  parsePodcastIndexSettings,
  type PodcastIndexSettings,
} from "../shared";

export function createSettingsReader(
  client: SupabaseClient,
  ttlMs = 30_000,
  clock: () => number = Date.now,
): () => Promise<PodcastIndexSettings> {
  let cached: { at: number; value: PodcastIndexSettings } | null = null;
  return async () => {
    if (cached && clock() - cached.at < ttlMs) return cached.value;
    let value = DISABLED_PODCAST_INDEX_SETTINGS;
    try {
      const { data, error } = await client.from("app_configs").select("value").eq("key", PODCAST_INDEX_SETTINGS_KEY).maybeSingle();
      if (!error) value = parsePodcastIndexSettings((data as { value?: string } | null)?.value);
    } catch {
      value = DISABLED_PODCAST_INDEX_SETTINGS;
    }
    cached = { at: clock(), value };
    return value;
  };
}
```

```ts
// ops-runner/src/podcastIndex/heartbeat.ts
// The index process proves it is alive (spec §7): GET /health/index reads it.
import type { SupabaseClient } from "@supabase/supabase-js";

export const INDEX_SERVICE = "podcast-index";

export async function beat(client: SupabaseClient, info: Record<string, unknown> = {}): Promise<void> {
  const { error } = await client
    .from("service_heartbeats")
    .upsert({ service: INDEX_SERVICE, beat_at: new Date().toISOString(), info }, { onConflict: "service" });
  if (error) throw new Error(`heartbeat failed: ${error.code}`);
}
```

```ts
// ops-runner/src/podcastIndex/process.ts
// The index process (RUN_MODE=poll, its own PM2 app): the feed checker plus a
// heartbeat. No HTTP server here; the HTTP app serves the WebSub callback and
// on-demand syncs.
import type { PodcastIndexSettings } from "../shared";
import { log } from "../log";

export interface IndexProcessDeps {
  getSettings: () => Promise<PodcastIndexSettings>;
  startChecker: () => { stop(): Promise<void> };
  beat: () => Promise<void>;
  /** Task 14. */
  renewWebsub?: () => Promise<void>;
  beatEveryMs?: number;
  renewEveryMs?: number;
}

export function startIndexProcess(deps: IndexProcessDeps): { stop(): Promise<void> } {
  const checker = deps.startChecker();
  const beatTimer = setInterval(() => {
    deps.beat().catch((err) => log.warn("podcast-index: heartbeat failed", { message: err instanceof Error ? err.message : String(err) }));
  }, deps.beatEveryMs ?? 30_000);
  // Renewal also subscribes feeds whose hub was just detected (no lease yet),
  // so it runs once at start and then every few hours.
  const renew = deps.renewWebsub
    ? () => {
        deps.renewWebsub!().catch((err) => log.warn("podcast-index: websub renewal failed", { message: err instanceof Error ? err.message : String(err) }));
      }
    : null;
  if (renew) renew();
  const renewTimer = renew ? setInterval(renew, deps.renewEveryMs ?? 6 * 3_600_000) : null;
  log.info("podcast-index process started", {});
  return {
    async stop() {
      clearInterval(beatTimer);
      if (renewTimer) clearInterval(renewTimer);
      await checker.stop();
    },
  };
}
```

- [ ] **Step 4: Wire `main.ts`**

Replace the `if (config.runMode !== "http") { ... }` block at the top of `main()` (the one logging "RUN_MODE not implemented yet") with the block below. It returns before the `WORKER_API_KEY` check and the boot reapers: the index process serves no HTTP and must not reap the HTTP app's in-memory jobs.

```ts
  if (config.runMode === "poll") {
    const db = getSupabase();
    const getSettings = createSettingsReader(db);
    const proc = startIndexProcess({
      getSettings,
      startChecker: () => startFeedChecker(realCheckerDeps(createTrackingRepo(db), createFeedDb(db)), getSettings),
      beat: () => beat(db),
    });
    const shutdown = () => {
      void proc.stop().then(() => process.exit(0));
    };
    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);
    return;
  }
  if (config.runMode !== "http") {
    log.warn("unknown RUN_MODE, falling back to http", { runMode: config.runMode });
  }
```

and add the imports:

```ts
import { getSupabase } from "./services/supabase";
import { createSettingsReader } from "./podcastIndex/settings";
import { beat } from "./podcastIndex/heartbeat";
import { startIndexProcess } from "./podcastIndex/process";
import { realCheckerDeps, startFeedChecker } from "./podcastIndex/feeds/checker";
import { createTrackingRepo } from "./podcastIndex/feeds/tracking";
import { createFeedDb } from "./podcastIndex/feeds/db";
```

- [ ] **Step 5: Add `GET /health/index`**

Replace `ops-runner/src/http/routes/health.ts` with:

```ts
import { Router } from "express";
import { successResponse } from "../respond";
import { getSupabase } from "../../services/supabase";
import { INDEX_SERVICE } from "../../podcastIndex/heartbeat";

const router = Router();

router.get("/health", (_req, res) => {
  res.json(successResponse({ status: "ok" }));
});

/** The index process's last heartbeat. Informational: never fails the HTTP app's health. */
router.get("/health/index", async (_req, res) => {
  try {
    const { data } = await getSupabase().from("service_heartbeats").select("beat_at").eq("service", INDEX_SERVICE).maybeSingle();
    const lastBeatAt = (data as { beat_at?: string } | null)?.beat_at ?? null;
    res.json(successResponse({ lastBeatAt, ageSeconds: lastBeatAt ? Math.round((Date.now() - Date.parse(lastBeatAt)) / 1000) : null }));
  } catch {
    res.json(successResponse({ lastBeatAt: null, ageSeconds: null }));
  }
});

export default router;
```

- [ ] **Step 6: PM2 app and deploy script**

In `ops-runner/ecosystem.config.cjs`, replace the `apps: [ ... ]` array with two apps (the HTTP app unchanged, plus the index app):

```js
const baseName = process.env.OPS_RUNNER_APP_NAME || "ops-runner";
const common = {
  cwd: repoRoot,
  script: "ops-runner/src/main.ts",
  interpreter: path.join(__dirname, "node_modules/.bin/tsx"),
  instances: 1,
  exec_mode: "fork",
  autorestart: true,
  max_restarts: 10,
};

module.exports = {
  apps: [
    { ...common, name: baseName, restart_delay: 2000, env: { NODE_ENV: "production" } },
    // The podcast index process (spec §7): feed checker + heartbeat, no HTTP.
    // Idles while app_configs.podcast_index_settings is off.
    // kill_timeout: PM2's default 1.6 s would SIGKILL a checker mid-pass; leases
    // (120 s) make that harmless, but a clean stop keeps the logs readable.
    { ...common, name: `${baseName}-index`, restart_delay: 5000, kill_timeout: 30000, env: { NODE_ENV: "production", RUN_MODE: "poll" } },
  ],
};
```

In `ops-runner/deploy/deploy.sh` replace lines 50–56 (the `APP_NAME=...` through `fi`) with:

```bash
APP_NAME="${OPS_RUNNER_APP_NAME:-ops-runner}"
for NAME in "$APP_NAME" "$APP_NAME-index"; do
  echo "==> PM2 app: $NAME"
  if pm2 describe "$NAME" > /dev/null 2>&1; then
    pm2 restart "$NAME" --update-env   # refreshes env (reload would not)
  else
    pm2 start ops-runner/ecosystem.config.cjs --only "$NAME" --update-env
  fi
done
```

`RUN_MODE` must come only from the ecosystem file. Before the first deploy, confirm neither droplet env file sets it (count only, never print values): `ssh root@167.99.26.73 'grep -c "^RUN_MODE=" /home/deploy/ops-runner/env /home/deploy/ops-runner-staging/env'` should print 0 for both (Ankit's go, read-only).

- [ ] **Step 7: Run tests and typecheck**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexProcess.test.ts && npm test && npm run typecheck`
Expected: PASS; the full suite has no new failures (compare failing names with a run on `origin/develop` if any appear, g92/g125).

- [ ] **Step 8: Commit (on Ankit's go)**

```bash
git add ops-runner/src/podcastIndex/settings.ts ops-runner/src/podcastIndex/heartbeat.ts ops-runner/src/podcastIndex/process.ts ops-runner/src/main.ts ops-runner/src/http/routes/health.ts ops-runner/ecosystem.config.cjs ops-runner/deploy/deploy.sh ops-runner/src/__tests__/podcastIndexProcess.test.ts
git commit -m "feat(podcast-index): index process (RUN_MODE=poll), heartbeat, PM2 app"
```

---

### Task 13: On-demand sync endpoint

**Files:**
- Create: `ops-runner/src/http/routes/podcastIndex.ts`
- Modify: `ops-runner/src/http/server.ts` (mount after `apiKeyAuth`, before `episodeVideoRoutes`)
- Test: `ops-runner/src/__tests__/podcastIndexSyncRoute.test.ts`

**Interfaces:**
- Consumes: `fetchFeed` (Task 10), `ingestFeed` (Task 9), `createFeedDb` (Task 9), `FeedParseError` (Task 8).
- Produces: `POST /podcasts/:id/sync` body `{ wait?: boolean }`. `wait: true` → 200 `{ inserted, updated, total }`; otherwise 202 `{ accepted: true }`. Errors (both modes): 400 `invalid_podcast_id`, 404 `podcast_not_found`, 422 `no_feed`, 502 `feed_unavailable` / `feed_unreadable`, 503 `sync_busy`, 500 `sync_failed`. `MAX_CONCURRENT_SYNCS = 6`, `FAILURE_TTL_MS = 600000`. Task 15's app client calls it.

**Why the two limits:** the App Router podcast page reads `episodes-rss` during server render, so crawlers walking never-synced podcast pages reach this route (Task 15 makes the route ask for a sync when the table is empty). One droplet must not start an unbounded number of multi-megabyte feed syncs, and a dead feed must not be refetched on every view.

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexSyncRoute.test.ts
jest.mock("../services/supabase", () => ({ getSupabase: jest.fn(() => ({})) }));
jest.mock("../podcastIndex/feeds/db", () => ({ createFeedDb: jest.fn() }));
jest.mock("../podcastIndex/feeds/fetchFeed", () => ({ fetchFeed: jest.fn() }));
jest.mock("../podcastIndex/feeds/ingest", () => ({ ingestFeed: jest.fn() }));

import express from "express";
import request from "supertest";
import routes, { MAX_CONCURRENT_SYNCS } from "../http/routes/podcastIndex";
import { createFeedDb } from "../podcastIndex/feeds/db";
import { fetchFeed } from "../podcastIndex/feeds/fetchFeed";
import { ingestFeed } from "../podcastIndex/feeds/ingest";

// Module state (in-flight syncs, remembered failures) outlives a test, so every
// test uses its own podcast ids.
let next = 0;
const freshId = () => `11111111-1111-4111-8111-${String(++next).padStart(12, "0")}`;
const app = () => express().use(express.json()).use(routes);
const tick = () => new Promise((r) => setTimeout(r, 20));

beforeEach(() => {
  jest.clearAllMocks();
  (createFeedDb as jest.Mock).mockReturnValue({ getPodcastFeed: jest.fn(async (id: string) => ({ id, feed_url: "https://f" })) });
  (fetchFeed as jest.Mock).mockResolvedValue({ kind: "ok", status: 200, body: "<rss/>", etag: null, lastModified: null, finalUrl: "https://f" });
  (ingestFeed as jest.Mock).mockResolvedValue({ parsed: 5, inserted: 2, updated: 1, insertedIds: ["a", "b"] });
});

describe("POST /podcasts/:id/sync", () => {
  it("waits and returns counts", async () => {
    const res = await request(app()).post(`/podcasts/${freshId()}/sync`).send({ wait: true });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ inserted: 2, updated: 1, total: 5 });
  });

  it("acknowledges without waiting", async () => {
    const res = await request(app()).post(`/podcasts/${freshId()}/sync`).send({});
    expect(res.status).toBe(202);
    expect(res.body.data).toEqual({ accepted: true });
  });

  it("rejects a non-uuid id", async () => {
    expect((await request(app()).post(`/podcasts/nope/sync`).send({})).status).toBe(400);
  });

  it("404s an unknown podcast and 422s one with no feed", async () => {
    (createFeedDb as jest.Mock).mockReturnValue({ getPodcastFeed: jest.fn(async () => null) });
    expect((await request(app()).post(`/podcasts/${freshId()}/sync`).send({ wait: true })).status).toBe(404);
    (createFeedDb as jest.Mock).mockReturnValue({ getPodcastFeed: jest.fn(async (id: string) => ({ id, feed_url: null })) });
    expect((await request(app()).post(`/podcasts/${freshId()}/sync`).send({ wait: true })).status).toBe(422);
  });

  it("502s when the feed cannot be fetched, and remembers it instead of refetching", async () => {
    (fetchFeed as jest.Mock).mockResolvedValue({ kind: "failed", code: "timeout", status: null });
    const id = freshId();
    const first = await request(app()).post(`/podcasts/${id}/sync`).send({ wait: true });
    expect(first.status).toBe(502);
    expect(first.body.error).toBe("feed_unavailable");
    const second = await request(app()).post(`/podcasts/${id}/sync`).send({ wait: true });
    expect(second.status).toBe(502);
    expect(fetchFeed).toHaveBeenCalledTimes(1);
  });

  it("joins a sync already running for the same podcast", async () => {
    let release!: () => void;
    (ingestFeed as jest.Mock).mockImplementation(
      () => new Promise((r) => { release = () => r({ parsed: 1, inserted: 0, updated: 0, insertedIds: [] }); }),
    );
    const id = freshId();
    const a = request(app()).post(`/podcasts/${id}/sync`).send({ wait: true }).then((r) => r);
    const b = request(app()).post(`/podcasts/${id}/sync`).send({ wait: true }).then((r) => r);
    await tick();
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect([ra.status, rb.status]).toEqual([200, 200]);
    expect(ingestFeed).toHaveBeenCalledTimes(1);
  });

  it("refuses a new podcast when the concurrency cap is reached", async () => {
    const releases: Array<() => void> = [];
    (ingestFeed as jest.Mock).mockImplementation(
      () => new Promise((r) => releases.push(() => r({ parsed: 0, inserted: 0, updated: 0, insertedIds: [] }))),
    );
    for (let i = 0; i < MAX_CONCURRENT_SYNCS; i++) {
      expect((await request(app()).post(`/podcasts/${freshId()}/sync`).send({})).status).toBe(202);
    }
    await tick();
    const busy = await request(app()).post(`/podcasts/${freshId()}/sync`).send({ wait: true });
    expect(busy.status).toBe(503);
    expect(busy.body.error).toBe("sync_busy");
    releases.forEach((r) => r());
    await tick();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexSyncRoute.test.ts`
Expected: FAIL with "Cannot find module '../http/routes/podcastIndex'".

- [ ] **Step 3: Write the route**

```ts
// ops-runner/src/http/routes/podcastIndex.ts
// On-demand catalog sync (spec §5.3). The Next app no longer parses feeds; it
// asks here. Requests for one podcast share one sync; at most
// MAX_CONCURRENT_SYNCS podcasts sync at once; a feed that just failed is not
// fetched again for FAILURE_TTL_MS (podcast pages ask during server render, so
// crawlers would otherwise refetch dead feeds on every view).
import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { getSupabase } from "../../services/supabase";
import { createFeedDb } from "../../podcastIndex/feeds/db";
import { fetchFeed } from "../../podcastIndex/feeds/fetchFeed";
import { ingestFeed } from "../../podcastIndex/feeds/ingest";
import { FeedParseError } from "../../podcastIndex/feeds/parse";
import { log } from "../../log";

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_CONCURRENT_SYNCS = 6;
export const FAILURE_TTL_MS = 10 * 60_000;

type SyncOutcome =
  | { ok: true; inserted: number; updated: number; total: number }
  | { ok: false; status: number; code: string; message: string };

const inFlight = new Map<string, Promise<SyncOutcome>>();
const recentFailures = new Map<string, { at: number; outcome: SyncOutcome }>();

async function syncPodcast(podcastId: string): Promise<SyncOutcome> {
  const db = createFeedDb(getSupabase());
  const podcast = await db.getPodcastFeed(podcastId);
  if (!podcast) return { ok: false, status: 404, code: "podcast_not_found", message: "That podcast doesn't exist." };
  if (!podcast.feed_url) return { ok: false, status: 422, code: "no_feed", message: "That podcast has no feed to sync." };
  const fetched = await fetchFeed(podcast.feed_url);
  if (fetched.kind !== "ok") {
    return { ok: false, status: 502, code: "feed_unavailable", message: "The podcast's feed couldn't be reached." };
  }
  try {
    const r = await ingestFeed(db, podcastId, fetched.body, new Date());
    return { ok: true, inserted: r.inserted, updated: r.updated, total: r.parsed };
  } catch (err) {
    if (err instanceof FeedParseError) {
      return { ok: false, status: 502, code: "feed_unreadable", message: "The podcast's feed couldn't be read." };
    }
    throw err;
  }
}

function sharedSync(podcastId: string): Promise<SyncOutcome> {
  const running = inFlight.get(podcastId);
  if (running) return running;

  const failed = recentFailures.get(podcastId);
  if (failed && Date.now() - failed.at < FAILURE_TTL_MS) return Promise.resolve(failed.outcome);
  recentFailures.forEach((f, key) => {
    if (Date.now() - f.at >= FAILURE_TTL_MS) recentFailures.delete(key);
  });

  if (inFlight.size >= MAX_CONCURRENT_SYNCS) {
    return Promise.resolve({ ok: false, status: 503, code: "sync_busy", message: "Episode sync is busy. Try again in a minute." });
  }

  const p = syncPodcast(podcastId)
    .catch((err): SyncOutcome => {
      log.error("podcast-index: on-demand sync failed", { podcastId, message: err instanceof Error ? err.message : String(err) });
      return { ok: false, status: 500, code: "sync_failed", message: "Couldn't sync this podcast's episodes." };
    })
    .then((out) => {
      if (!out.ok && out.status === 502) recentFailures.set(podcastId, { at: Date.now(), outcome: out });
      return out;
    })
    .finally(() => inFlight.delete(podcastId));
  inFlight.set(podcastId, p);
  return p;
}

router.post("/podcasts/:id/sync", async (req, res) => {
  const podcastId = req.params.id;
  if (!UUID.test(podcastId)) {
    res.status(400).json(errorResponse("invalid_podcast_id", "That podcast id isn't valid."));
    return;
  }
  const wait = (req.body ?? {}).wait === true;
  const p = sharedSync(podcastId);
  // inFlight holds the podcast only if a sync is really running (new or joined).
  if (!wait && inFlight.has(podcastId)) {
    res.status(202).json(successResponse({ accepted: true }));
    return;
  }
  const out = await p;
  if (out.ok) {
    res.json(successResponse({ inserted: out.inserted, updated: out.updated, total: out.total }));
  } else {
    res.status(out.status).json(errorResponse(out.code, out.message));
  }
});

export default router;
```

A no-wait request answers 202 only when a sync is actually running for that podcast; a refusal (busy, a remembered failure) answers with its real status, so the caller's log says what happened.

In `ops-runner/src/http/server.ts` add `import podcastIndexRoutes from "./routes/podcastIndex";` and mount it directly after `app.use(apiKeyAuth);` and before `app.use(episodeVideoRoutes);`:

```ts
  app.use(podcastIndexRoutes);
```

- [ ] **Step 4: Run tests**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexSyncRoute.test.ts && npm run typecheck`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit (on Ankit's go)**

```bash
git add ops-runner/src/http/routes/podcastIndex.ts ops-runner/src/http/server.ts ops-runner/src/__tests__/podcastIndexSyncRoute.test.ts
git commit -m "feat(podcast-index): on-demand podcast sync endpoint"
```

---

### Task 14: WebSub push

**Files:**
- Create: `ops-runner/src/podcastIndex/feeds/websub.ts`
- Create: `ops-runner/src/http/routes/websub.ts`
- Modify: `ops-runner/src/config.ts` (add `opsRunnerPublicUrl`, `websubMasterSecret`)
- Modify: `ops-runner/src/http/server.ts` (mount `websubRoutes` before `apiKeyAuth`, next to `linearWebhookRoutes`)
- Modify: `ops-runner/src/main.ts` (pass `renewWebsub` to `startIndexProcess`)
- Modify: `ops-runner/deploy/env.example`, `env.staging.example` (document the two vars)
- Test: `ops-runner/src/__tests__/podcastIndexWebsub.test.ts` (pure helpers), `ops-runner/src/__tests__/podcastIndexWebsubRoute.test.ts` (callback routes)

**Interfaces:**
- Consumes: `ingestFeed`, `createFeedDb` (Task 9), `createSettingsReader` (Task 12), `websubActive` (Task 5).
- Produces: `websubSecretFor(master, podcastId): string`, `verifyHubSignature(raw: Buffer, header: string | undefined, secret: string): boolean`, `subscribe(fetchImpl, { hub, topic, callback, secret, leaseSeconds }): Promise<{ ok: boolean; status: number }>`, `renewWebsubLeases(deps): Promise<number>`; routes `GET /webhooks/websub/:podcastId` and `POST /webhooks/websub/:podcastId`.

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexWebsub.test.ts
import crypto from "crypto";
import { renewWebsubLeases, subscribe, verifyHubSignature, websubSecretFor } from "../podcastIndex/feeds/websub";

describe("websubSecretFor", () => {
  it("is deterministic per podcast and differs between podcasts", () => {
    expect(websubSecretFor("m", "a")).toBe(websubSecretFor("m", "a"));
    expect(websubSecretFor("m", "a")).not.toBe(websubSecretFor("m", "b"));
  });
});

describe("verifyHubSignature", () => {
  const secret = "s3cret";
  const body = Buffer.from("<rss/>");
  const sig = (algo: string) => `${algo}=${crypto.createHmac(algo, secret).update(body).digest("hex")}`;

  it("accepts sha1 and sha256 signatures", () => {
    expect(verifyHubSignature(body, sig("sha1"), secret)).toBe(true);
    expect(verifyHubSignature(body, sig("sha256"), secret)).toBe(true);
  });

  it("rejects a wrong, missing, malformed or wrong-length signature without throwing", () => {
    expect(verifyHubSignature(body, "sha1=00", secret)).toBe(false);
    expect(verifyHubSignature(body, undefined, secret)).toBe(false);
    expect(verifyHubSignature(body, "nonsense", secret)).toBe(false);
    expect(verifyHubSignature(body, "md5=abc", secret)).toBe(false);
  });
});

describe("subscribe", () => {
  it("posts a form-encoded subscription", async () => {
    const f = jest.fn(async () => ({ status: 202 }) as Response);
    const r = await subscribe(f as any, { hub: "https://hub.example/", topic: "https://feed", callback: "https://cb/x", secret: "s", leaseSeconds: 864000 });
    expect(r).toEqual({ ok: true, status: 202 });
    const body = new URLSearchParams((f.mock.calls[0] as any)[1].body);
    expect(body.get("hub.mode")).toBe("subscribe");
    expect(body.get("hub.topic")).toBe("https://feed");
    expect(body.get("hub.callback")).toBe("https://cb/x");
    expect(body.get("hub.secret")).toBe("s");
  });
});

describe("renewWebsubLeases", () => {
  it("subscribes rows whose lease is missing or ends within two days", async () => {
    const f = jest.fn(async () => ({ status: 202 }) as Response);
    const n = await renewWebsubLeases({
      rows: async () => [
        { podcast_id: "a", websub_hub: "https://hub/", websub_topic: "https://feed/a", websub_lease_until: null },
        { podcast_id: "b", websub_hub: "https://hub/", websub_topic: "https://feed/b", websub_lease_until: new Date(Date.now() + 10 * 86_400_000).toISOString() },
      ],
      fetchImpl: f as any,
      publicUrl: "https://ops.example",
      masterSecret: "m",
    });
    expect(n).toBe(1);
    expect(new URLSearchParams((f.mock.calls[0] as any)[1].body).get("hub.callback")).toBe("https://ops.example/webhooks/websub/a");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexWebsub.test.ts`
Expected: FAIL with "Cannot find module".

- [ ] **Step 3: Write `websub.ts`**

```ts
// ops-runner/src/podcastIndex/feeds/websub.ts
// WebSub (PubSubHubbub) push for feeds that advertise a hub (spec §5.2).
// Secrets are derived, not stored: HMAC(WEBSUB_MASTER_SECRET, podcast_id).
import crypto from "crypto";

export const LEASE_SECONDS = 864_000; // 10 days
const RENEW_WITHIN_MS = 2 * 86_400_000;

export function websubSecretFor(master: string, podcastId: string): string {
  return crypto.createHmac("sha256", master).update(podcastId).digest("hex");
}

/** X-Hub-Signature: "sha1=<hex>" or "sha256=<hex>". Length-checked before timingSafeEqual (g16). */
export function verifyHubSignature(raw: Buffer, header: string | undefined, secret: string): boolean {
  if (!header) return false;
  const [algo, given] = header.split("=", 2);
  if (!given || (algo !== "sha1" && algo !== "sha256")) return false;
  const expected = crypto.createHmac(algo, secret).update(raw).digest("hex");
  const a = Buffer.from(given, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function subscribe(
  fetchImpl: typeof fetch,
  s: { hub: string; topic: string; callback: string; secret: string; leaseSeconds: number },
): Promise<{ ok: boolean; status: number }> {
  const body = new URLSearchParams({
    "hub.mode": "subscribe",
    "hub.topic": s.topic,
    "hub.callback": s.callback,
    "hub.secret": s.secret,
    "hub.lease_seconds": String(s.leaseSeconds),
  });
  const res = await fetchImpl(s.hub, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() });
  return { ok: res.status === 202 || res.status === 204, status: res.status };
}

export interface WebsubRow {
  podcast_id: string;
  websub_hub: string | null;
  websub_topic: string | null;
  websub_lease_until: string | null;
}

export async function renewWebsubLeases(deps: {
  rows: () => Promise<WebsubRow[]>;
  fetchImpl: typeof fetch;
  publicUrl: string;
  masterSecret: string;
}): Promise<number> {
  const cutoff = Date.now() + RENEW_WITHIN_MS;
  let sent = 0;
  for (const r of await deps.rows()) {
    if (!r.websub_hub || !r.websub_topic) continue;
    if (r.websub_lease_until && Date.parse(r.websub_lease_until) > cutoff) continue;
    const out = await subscribe(deps.fetchImpl, {
      hub: r.websub_hub,
      topic: r.websub_topic,
      callback: `${deps.publicUrl.replace(/\/$/, "")}/webhooks/websub/${r.podcast_id}`,
      secret: websubSecretFor(deps.masterSecret, r.podcast_id),
      leaseSeconds: LEASE_SECONDS,
    });
    if (out.ok) sent++;
  }
  return sent;
}
```

- [ ] **Step 4: Write the callback route**

```ts
// ops-runner/src/http/routes/websub.ts
// WebSub callback. Mounted UNAUTHENTICATED (hubs never send our API key); it
// verifies subscriptions by matching the stored topic and content by HMAC.
// Bodies are RSS/Atom, so this route reads the raw bytes itself (the global
// JSON parser leaves non-JSON bodies alone).
import express, { Router } from "express";
import { config } from "../../config";
import { getSupabase } from "../../services/supabase";
import { websubActive } from "../../shared";
import { createSettingsReader } from "../../podcastIndex/settings";
import { createFeedDb } from "../../podcastIndex/feeds/db";
import { ingestFeed } from "../../podcastIndex/feeds/ingest";
import { verifyHubSignature, websubSecretFor } from "../../podcastIndex/feeds/websub";
import { log } from "../../log";

const router = Router();
let readSettings: ReturnType<typeof createSettingsReader> | null = null;
const settings = () => (readSettings ??= createSettingsReader(getSupabase()))();

router.get("/webhooks/websub/:podcastId", async (req, res) => {
  const mode = String(req.query["hub.mode"] ?? "");
  const topic = String(req.query["hub.topic"] ?? "");
  const challenge = String(req.query["hub.challenge"] ?? "");
  const lease = Number(req.query["hub.lease_seconds"] ?? 0);
  if (!(await settings()).enabled || mode !== "subscribe" || !challenge) {
    res.status(404).end();
    return;
  }
  const { data } = await getSupabase()
    .from("podcast_tracking")
    .select("websub_topic")
    .eq("podcast_id", req.params.podcastId)
    .maybeSingle();
  if (!data || (data as { websub_topic: string | null }).websub_topic !== topic) {
    res.status(404).end();
    return;
  }
  if (lease > 0) {
    await getSupabase()
      .from("podcast_tracking")
      .update({ websub_lease_until: new Date(Date.now() + lease * 1000).toISOString() })
      .eq("podcast_id", req.params.podcastId);
  }
  res.status(200).type("text/plain").send(challenge);
});

router.post(
  "/webhooks/websub/:podcastId",
  express.raw({ type: () => true, limit: "25mb" }),
  async (req, res) => {
    // Always 2xx: a hub must not learn which signatures we accept.
    res.status(202).end();
    const raw = req.body as Buffer;
    const s = await settings();
    if (!websubActive(s) || !config.websubMasterSecret || !Buffer.isBuffer(raw)) return;
    const secret = websubSecretFor(config.websubMasterSecret, req.params.podcastId);
    if (!verifyHubSignature(raw, req.header("x-hub-signature") ?? undefined, secret)) {
      log.warn("podcast-index: websub signature rejected", { podcastId: req.params.podcastId });
      return;
    }
    try {
      const r = await ingestFeed(createFeedDb(getSupabase()), req.params.podcastId, raw.toString("utf8"), new Date());
      log.info("podcast-index: websub ingest", { podcastId: req.params.podcastId, inserted: r.inserted, bulk: r.bulk });
    } catch (err) {
      log.error("podcast-index: websub ingest failed", { podcastId: req.params.podcastId, message: err instanceof Error ? err.message : String(err) });
    }
  },
);

export default router;
```

In `config.ts` add to the `config` object:

```ts
  opsRunnerPublicUrl: optional("OPS_RUNNER_PUBLIC_URL"),
  websubMasterSecret: optional("WEBSUB_MASTER_SECRET"),
```

In `server.ts`: `import websubRoutes from "./routes/websub";` and `app.use(websubRoutes);` directly after `app.use(linearWebhookRoutes);`.

In `main.ts`, inside the `poll` branch, add `renewWebsub` to the `startIndexProcess` call (it reuses the branch's `getSettings` reader):

```ts
      renewWebsub: async () => {
        const s = await getSettings();
        if (!websubActive(s) || !config.opsRunnerPublicUrl || !config.websubMasterSecret) return;
        const sent = await renewWebsubLeases({
          rows: async () => {
            const { data, error } = await db
              .from("podcast_tracking")
              .select("podcast_id, websub_hub, websub_topic, websub_lease_until")
              .not("websub_hub", "is", null)
              .neq("tier", "paused");
            if (error) throw new Error(`websub rows: ${error.code}`);
            return (data ?? []) as WebsubRow[];
          },
          fetchImpl: fetch,
          publicUrl: config.opsRunnerPublicUrl,
          masterSecret: config.websubMasterSecret,
        });
        if (sent) log.info("podcast-index: websub subscriptions sent", { sent });
      },
```

with imports `websubActive` from `./shared` and `renewWebsubLeases, type WebsubRow` from `./podcastIndex/feeds/websub`.

Document in both `deploy/env*.example` files:

```
# Podcast index WebSub (P1). Public base URL hubs can reach, and a random secret
# (openssl rand -hex 32). Both optional: without them push is off and polling covers everything.
OPS_RUNNER_PUBLIC_URL=
WEBSUB_MASTER_SECRET=
```

- [ ] **Step 5: Test the callback routes in their own file**

The route test mocks Supabase, config and ingest; keeping it out of the pure test file stops those mocks leaking into the helper tests.

```ts
// ops-runner/src/__tests__/podcastIndexWebsubRoute.test.ts
const SETTINGS = JSON.stringify({ enabled: true, detection: { enabled: true, maxChecksPerMinute: 60, batchSize: 5, websub: true } });
jest.mock("../services/supabase", () => {
  // One row shape answers both reads the route makes: the settings row (value)
  // and the tracking row (websub_topic).
  const maybeSingle = jest.fn(async () => ({ data: { websub_topic: "https://feed/a", value: SETTINGS }, error: null }));
  const chain: any = { select: () => chain, eq: () => chain, maybeSingle, update: () => ({ eq: async () => ({ error: null }) }) };
  return { getSupabase: () => ({ from: () => chain }) };
});
jest.mock("../podcastIndex/feeds/db", () => ({ createFeedDb: jest.fn(() => ({})) }));
jest.mock("../podcastIndex/feeds/ingest", () => ({ ingestFeed: jest.fn(async () => ({ inserted: 1, bulk: false })) }));
jest.mock("../config", () => ({ config: { websubMasterSecret: "m" } }));

import crypto from "crypto";
import express from "express";
import request from "supertest";
import websubRoutes from "../http/routes/websub";
import { ingestFeed } from "../podcastIndex/feeds/ingest";
import { websubSecretFor } from "../podcastIndex/feeds/websub";

const app = () => express().use(express.json()).use(websubRoutes);

describe("websub callback routes", () => {
  it("echoes the challenge for our own topic only", async () => {
    const ok = await request(app())
      .get("/webhooks/websub/a")
      .query({ "hub.mode": "subscribe", "hub.topic": "https://feed/a", "hub.challenge": "xyz", "hub.lease_seconds": "100" });
    expect(ok.status).toBe(200);
    expect(ok.text).toBe("xyz");
    const bad = await request(app())
      .get("/webhooks/websub/a")
      .query({ "hub.mode": "subscribe", "hub.topic": "https://other", "hub.challenge": "xyz" });
    expect(bad.status).toBe(404);
  });

  it("ingests a correctly signed push and ignores a bad one, answering 202 both times", async () => {
    const body = "<rss><channel></channel></rss>";
    const secret = websubSecretFor("m", "a");
    const good = `sha1=${crypto.createHmac("sha1", secret).update(body).digest("hex")}`;
    const r1 = await request(app()).post("/webhooks/websub/a").set("Content-Type", "application/rss+xml").set("X-Hub-Signature", good).send(body);
    const r2 = await request(app()).post("/webhooks/websub/a").set("Content-Type", "application/rss+xml").set("X-Hub-Signature", "sha1=00").send(body);
    await new Promise((r) => setTimeout(r, 20));
    expect([r1.status, r2.status]).toEqual([202, 202]);
    expect(ingestFeed).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 6: Run tests**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexWebsub.test.ts src/__tests__/podcastIndexWebsubRoute.test.ts && npm test && npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit (on Ankit's go)**

```bash
git add ops-runner/src/podcastIndex/feeds/websub.ts ops-runner/src/http/routes/websub.ts ops-runner/src/config.ts ops-runner/src/http/server.ts ops-runner/src/main.ts ops-runner/deploy/env.example ops-runner/deploy/env.staging.example ops-runner/src/__tests__/podcastIndexWebsub.test.ts ops-runner/src/__tests__/podcastIndexWebsubRoute.test.ts
git commit -m "feat(podcast-index): WebSub push for feeds that advertise a hub"
```

---

### Task 15: The Next app stops parsing feeds

**Files:**
- Modify: `services/opsRunner/client.ts` (add `requestEpisodesSync`)
- Create: `lib/episodes/syncPolicy.ts` (moved `isSyncStale`, `shouldBackgroundSyncEpisodes`)
- Create: `lib/episodes/excerpt.ts`
- Modify: `pages/api/v2/podcasts/[id]/episodes-rss.ts`
- Modify: `pages/api/v2/podcasts/[id]/episodes-sync.ts`
- Modify: `pages/api/v2/partner/episodes/process.ts:11,160-168`
- Modify: `app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/loaders.ts`
- Modify: `app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/metadata.ts:47`
- Modify: `app/(app)/podcasts/[slug]/_lib/loaders/episodes.ts:6-13` (docblock only)
- Modify: `lib/episodes/loadEpisodePage.ts:2,6,96,111-122`
- Modify: `lib/load-podcast-detail.ts:198`
- Modify: `components/admin/sections/registry/podcast/episodeTaxonomySection.ts` (comment only)
- Delete: `lib/episodes/feedSync.ts`, `lib/episodes/rssParser.ts`, `lib/episodes/slug.ts`, `__tests__/lib/episodes/feedSync.test.ts`, `__tests__/lib/episodes/rssParser.test.ts`, `__tests__/lib/episodes/slug.test.ts`
- Modify tests: `lib/__tests__/episode-sync-trigger.test.ts`, `__tests__/pages/api/v2/partner/episodes/process.test.ts`
- Test: `lib/__tests__/episodeExcerpt.test.ts`, `services/opsRunner/__tests__/requestEpisodesSync.test.ts`, `__tests__/pages/api/v2/podcasts/episodesRssSync.test.ts`

**Interfaces:**
- Consumes: ops-runner `POST /podcasts/:id/sync` (Task 13).
- Produces: `requestEpisodesSync(podcastId: string, opts?: { wait?: boolean }): Promise<EpisodesSyncResult | { accepted: true }>` with `EpisodesSyncResult { inserted: number; updated: number; total: number }` (exported from `@/services/opsRunner`); `episodeExcerpt(text: string | null | undefined, max: number): string | undefined`; `isSyncStale`, `shouldBackgroundSyncEpisodes` with unchanged signatures in `lib/episodes/syncPolicy.ts`.

**Behaviour changes to know:** (1) a never-synced show's first episode read now waits for ops-runner's sync (the client's 20 s ceiling) instead of parsing the feed inside the Vercel function; if the sync fails the read returns an empty list, uncached. (2) The feed sync no longer enqueues `episode_auto_process` jobs; P2's pipeline replaces that. Production had zero podcasts with `episode_auto_process = true` (measured 2026-08-27); Step 1 re-checks staging and production before anything else.

- [ ] **Step 1: Confirm nothing relies on auto-process enqueue**

Ask Ankit to run, read-only, in each environment's SQL editor (Claude does not run SQL against staging or production): `select count(*) from podcasts where episode_auto_process = true;`
Expected: 0 in both. If either is non-zero, stop and raise it: those shows would stop getting automatic transcripts between this task and P2.

- [ ] **Step 2: Write the failing tests**

```ts
// lib/__tests__/episodeExcerpt.test.ts
import { episodeExcerpt } from "@/lib/episodes/excerpt";

describe("episodeExcerpt", () => {
  it("returns short text unchanged and undefined for empty input", () => {
    expect(episodeExcerpt("Short.", 300)).toBe("Short.");
    expect(episodeExcerpt(null, 300)).toBeUndefined();
    expect(episodeExcerpt("", 300)).toBeUndefined();
  });

  it("cuts at a word boundary and adds an ellipsis", () => {
    expect(episodeExcerpt("alpha beta gamma delta", 12)).toBe("alpha beta…");
  });

  it("hard-cuts a single long word", () => {
    expect(episodeExcerpt("x".repeat(20), 10)).toBe(`${"x".repeat(10)}…`);
  });
});
```

```ts
// services/opsRunner/__tests__/requestEpisodesSync.test.ts
import { requestEpisodesSync } from "@/services/opsRunner";

describe("requestEpisodesSync", () => {
  const env = process.env;
  beforeEach(() => {
    process.env = { ...env, OPS_RUNNER_URL: "https://ops.example/", WORKER_API_KEY: "k" };
  });
  afterEach(() => {
    process.env = env;
    jest.restoreAllMocks();
  });

  it("posts to the sync route with wait and returns the data", async () => {
    const f = jest.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, error: null, data: { inserted: 1, updated: 0, total: 9 } }),
    } as Response);
    await expect(requestEpisodesSync("11111111-1111-4111-8111-111111111111", { wait: true })).resolves.toEqual({
      inserted: 1,
      updated: 0,
      total: 9,
    });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://ops.example/podcasts/11111111-1111-4111-8111-111111111111/sync");
    expect((init as RequestInit).method).toBe("POST");
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ wait: true });
  });

  it("sends wait:false by default", async () => {
    const f = jest.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ success: true, error: null, data: { accepted: true } }),
    } as Response);
    await requestEpisodesSync("11111111-1111-4111-8111-111111111111");
    expect(JSON.parse(String((f.mock.calls[0][1] as RequestInit).body))).toEqual({ wait: false });
  });
});
```

The route test pins the never-synced path: empty table → one waiting sync → second read.

```ts
// __tests__/pages/api/v2/podcasts/episodesRssSync.test.ts
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
}));
jest.mock("@/services/opsRunner", () => ({ requestEpisodesSync: jest.fn() }));
jest.mock("@/services/opsRunner/runInBackground", () => ({ runInBackground: jest.fn() }));

import handler from "@/pages/api/v2/podcasts/[id]/episodes-rss";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { requestEpisodesSync } from "@/services/opsRunner";

const ID = "11111111-1111-4111-8111-111111111111";
const EP = {
  id: "e1", guid: "g1", title: "T", description: "d".repeat(500), date_published: "2026-10-01T00:00:00Z",
  duration_seconds: 60, audio_url: null, episode_url: null, image_url: null, slug: "t", categories: [], tags: [], youtube_url: null,
};

function client(pages: Array<{ data: unknown[]; count: number }>) {
  let call = 0;
  return {
    from(table: string) {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        in: () => Promise.resolve({ data: [], error: null }),
        order: () => chain,
        single: () => Promise.resolve({ data: { feed_url: "https://f", last_episodes_synced_at: null }, error: null }),
        range: () => {
          const p = pages[Math.min(call++, pages.length - 1)];
          return Promise.resolve({ data: p.data, count: p.count, error: null });
        },
      };
      void table;
      return chain;
    },
  };
}

describe("episodes-rss for a never-synced show", () => {
  it("waits for one ops-runner sync, re-reads, and excerpts descriptions", async () => {
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(client([{ data: [], count: 0 }, { data: [EP], count: 1 }]));
    (requestEpisodesSync as jest.Mock).mockResolvedValue({ inserted: 1, updated: 0, total: 1 });
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET", query: { id: ID } });
    await handler(req, res);
    expect(requestEpisodesSync).toHaveBeenCalledWith(ID, { wait: true });
    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.episodes).toHaveLength(1);
    expect(body.data.episodes[0].description.length).toBeLessThanOrEqual(301);
  });

  it("returns an uncached empty list when the sync fails", async () => {
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(client([{ data: [], count: 0 }]));
    (requestEpisodesSync as jest.Mock).mockRejectedValue(new Error("ops-runner request timed out after 20s"));
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET", query: { id: ID } });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.episodes).toEqual([]);
    expect(res.getHeader("Cache-Control")).toBe("no-store");
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx jest lib/__tests__/episodeExcerpt.test.ts services/opsRunner/__tests__/requestEpisodesSync.test.ts __tests__/pages/api/v2/podcasts/episodesRssSync.test.ts`
Expected: FAIL (`@/lib/episodes/excerpt` missing, `requestEpisodesSync` not exported, the route still live-parses).

- [ ] **Step 4: Write `excerpt.ts`, `syncPolicy.ts` and the client function**

```ts
// lib/episodes/excerpt.ts
/**
 * A short version of an episode description. Since 2026-10 the episodes table
 * keeps the full show notes (podcast index, spec §4.2); surfaces that want a
 * blurb cut here instead of at parse time.
 */
export function episodeExcerpt(text: string | null | undefined, max: number): string | undefined {
  if (!text) return undefined;
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
```

```ts
// lib/episodes/syncPolicy.ts
// When a read path should ask ops-runner (the one feed owner) to refresh a
// podcast's catalog. Moved here from the retired lib/episodes/feedSync.ts.
const SYNC_STALE_MS = 6 * 3600_000;

export function isSyncStale(lastSyncedAt: string | null): boolean {
  if (!lastSyncedAt) return true;
  return Date.now() - new Date(lastSyncedAt).getTime() > SYNC_STALE_MS;
}

export function shouldBackgroundSyncEpisodes(
  podcast: { feed_url: string | null; last_episodes_synced_at: string | null },
  dbEpisodeCount: number,
): boolean {
  if (!podcast.feed_url) return false;
  if (dbEpisodeCount === 0) return true;
  return isSyncStale(podcast.last_episodes_synced_at);
}
```

Before deleting `feedSync.ts`, diff these two functions against its copies (lines ~20-33) and keep any difference in favour of the old behaviour.

Append to `services/opsRunner/client.ts` (after `submitCatalystResearch`):

```ts
export interface EpisodesSyncResult {
  inserted: number;
  updated: number;
  total: number;
}

/**
 * Ask ops-runner, the one owner of feed parsing, to sync a podcast's episode
 * catalog. With `wait` the call holds until the sync finishes (bounded by this
 * client's 20 s ceiling) and returns the counts; without it ops-runner answers
 * at once and syncs in the background. Concurrent requests for one podcast
 * share a single sync; ops-runner refuses with `sync_busy` past its cap and
 * remembers a dead feed for ten minutes, both surfaced here as OpsRunnerError.
 *
 * SERVER-SIDE ONLY, like every method here.
 */
export function requestEpisodesSync(
  podcastId: string,
  opts: { wait?: boolean } = {},
): Promise<EpisodesSyncResult | { accepted: true }> {
  return request<EpisodesSyncResult | { accepted: true }>(`/podcasts/${encodeURIComponent(podcastId)}/sync`, {
    method: "POST",
    body: { wait: opts.wait === true },
  });
}
```

- [ ] **Step 5: Rewrite the episodes-rss route's sync and fallback**

In `pages/api/v2/podcasts/[id]/episodes-rss.ts`:

1. Replace lines 8-14 (the `parseRssFeed`, `feedSync` and `RssEpisode` imports; keep line 13's `runInBackground` import) with:

```ts
import { shouldBackgroundSyncEpisodes } from "@/lib/episodes/syncPolicy";
import { episodeExcerpt } from "@/lib/episodes/excerpt";
import { requestEpisodesSync } from "@/services/opsRunner";
import { runInBackground } from "@/services/opsRunner/runInBackground";
```

2. Delete lines 16-21 (`episodeCache`, `CACHE_TTL_MS`) and lines 59-99 (`fetchAndParseEpisodes`). Remove `createBackendServiceRoleClient` from the line 3-6 import if nothing else in the file uses it.
3. Line 127: the select becomes `"feed_url, last_episodes_synced_at"`.
4. Lines 200-206: the background call becomes `runInBackground(requestEpisodesSync(podcastId));`.
5. Lines 165 and 258: `description: e.description ?? undefined,` becomes `description: episodeExcerpt(e.description, 300),`.
6. Lines 209-218: wrap the table read so it can run twice:

```ts
    const EPISODE_LIST_COLUMNS =
      "id, guid, title, description, date_published, duration_seconds, audio_url, episode_url, image_url, slug, categories, tags, youtube_url";
    const readPage = () =>
      supabase
        .from("episodes")
        .select(EPISODE_LIST_COLUMNS, { count: "exact" })
        .eq("podcast_id", podcastId)
        .order("date_published", { ascending: false, nullsFirst: false })
        .range((page - 1) * limit, page * limit - 1);

    let { data: dbEpisodes, count, error: dbError } = await readPage();

    // A show nobody has synced yet: ask ops-runner (the one feed owner) to sync
    // now, then read again. This replaces the old live RSS parse.
    if (!dbError && (count ?? 0) === 0 && podcast.feed_url) {
      try {
        await requestEpisodesSync(podcastId, { wait: true });
      } catch (err) {
        console.error("[episodes-rss] on-demand sync failed", podcastId, err instanceof Error ? err.message : err);
      }
      ({ data: dbEpisodes, count, error: dbError } = await readPage());
    }
```

7. Replace lines 277-315 (from `// fall through to the existing live RSS parse` to the end of the live-parse `return`) with:

```ts
    // Nothing synced, and the waiting sync above found nothing or failed. Not
    // cached: the next view asks again (ops-runner remembers a dead feed for ten
    // minutes, so repeated views do not refetch it).
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(
      successResponse({
        episodes: [],
        pagination: { page, limit, total_count: 0, total_pages: 0, has_more: false },
      })
    );
```

8. In the `catch` (lines 316-329) delete the `AbortError` branch; keep the 500, now as `errorResponse("episodes_read_failed", "Couldn't load episodes. Please try again.")`.

- [ ] **Step 6: Point the remaining callers at ops-runner**

`pages/api/v2/podcasts/[id]/episodes-sync.ts`: replace line 10's import with `import { requestEpisodesSync } from "@/services/opsRunner";`, line 43's select with `"id, feed_url"`, and lines 53-59 with:

```ts
  try {
    const result = await requestEpisodesSync(podcast.id, { wait: true });
    return res.status(200).json(successResponse(result, "Episodes synced."));
  } catch (e) {
    console.error("[episodes-sync] failed for podcast", queryResult.data.id, e);
    return res
      .status(502)
      .json(errorResponse("episodes_sync_failed", "Couldn't sync this podcast's episodes. Try again in a minute."));
  }
```

Also drop the `export const config = { maxDuration: 60 }` comment's reason ("upserted rows"): the work now happens in ops-runner; keep `maxDuration: 60`.

`pages/api/v2/partner/episodes/process.ts`: line 11 becomes `import { requestEpisodesSync } from "@/services/opsRunner";` and line 164 becomes `await requestEpisodesSync(podcast.id, { wait: true });`.

`__tests__/pages/api/v2/partner/episodes/process.test.ts`: replace lines 18-20 with

```ts
jest.mock("@/services/opsRunner", () => ({ requestEpisodesSync: jest.fn() }));
```

line 28 with `import { requestEpisodesSync } from "@/services/opsRunner";`, line 34 with `const mockSync = requestEpisodesSync as jest.Mock;`, and lines 255-258 with

```ts
    expect(mockSync).toHaveBeenCalledWith(PODCAST.id, { wait: true });
```

If `process.ts` imports anything else from `@/services/opsRunner`, add it to that mock with `jest.requireActual` spread.

`app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/loaders.ts`:

```ts
// line 2-3
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { isSyncStale } from "@/lib/episodes/syncPolicy";
import { requestEpisodesSync } from "@/services/opsRunner";
```

```ts
// line 33
const PODCAST_COLUMNS = "id, slug, name, image_url, feed_url, last_episodes_synced_at";
```

```ts
// lines 45-49
export interface CatalogSyncTarget {
  id: string;
}
```

```ts
// line 56
type PodcastRow = GatePodcast & { feed_url: string | null; last_episodes_synced_at: string | null };
```

```ts
// lines 86-88
    const target: CatalogSyncTarget | null = podcast.feed_url ? { id: podcast.id } : null;
```

```ts
// line 93
        await timedQuery("gate:sync", requestEpisodesSync(target.id, { wait: true }), ctx);
```

```ts
// line 123
    await timedQuery("after:sync", requestEpisodesSync(target.id), ctx);
```

and in the file's docblock replace "the Pages route syncs the show's feed once and retries, and so does this gate" with "this gate asks ops-runner (the one feed owner) to sync the show once and retries". Fix any compile error tsc then reports at the `refreshCatalog`/`staleSync` call sites (they only pass the target through).

`app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/metadata.ts:47`: `...(episode.description ? { description: episodeExcerpt(episode.description, 2000) } : {}),` with `import { episodeExcerpt } from "@/lib/episodes/excerpt";`.

`app/(app)/podcasts/[slug]/_lib/loaders/episodes.ts:6-13` docblock: replace "table-first with a live-RSS fallback (its own per-instance feed cache) and schedules the background catalog sync" with "table-first; for a never-synced show it asks ops-runner to sync and re-reads".

`lib/load-podcast-detail.ts:198`: `description: episodeExcerpt(e.description, 300),` with the import.

`lib/episodes/loadEpisodePage.ts`: replace lines 2 and 5-6 with

```ts
import { isSyncStale } from "./syncPolicy";
import { requestEpisodesSync } from "@/services/opsRunner";
import { runInBackground } from "@/services/opsRunner/runInBackground";

// isSyncStale lives in syncPolicy; re-exported for existing importers.
export { isSyncStale } from "./syncPolicy";
```

line 96's select drops `episode_auto_process`, and lines 111-122 become

```ts
  // Lazy sync: an unknown episode waits for one sync and retries; a known
  // episode on a stale catalog refreshes in the background.
  if (!episode && podcast.feed_url) {
    try {
      await requestEpisodesSync(podcast.id, { wait: true });
    } catch (e) {
      console.error("[loadEpisodePage] lazy sync failed:", e);
    }
    ({ data: episode } = await findEpisode());
  } else if (podcast.feed_url && isSyncStale(podcast.last_episodes_synced_at)) {
    runInBackground(requestEpisodesSync(podcast.id));
  }
```

`components/admin/sections/registry/podcast/episodeTaxonomySection.ts`: reword its comment's reference to the app's feed sync as "ops-runner's feed ingest".

- [ ] **Step 7: Delete the retired parser and fix the remaining test**

```bash
git rm lib/episodes/feedSync.ts lib/episodes/rssParser.ts lib/episodes/slug.ts __tests__/lib/episodes/feedSync.test.ts __tests__/lib/episodes/rssParser.test.ts __tests__/lib/episodes/slug.test.ts
git grep -n "episodes/feedSync\|episodes/rssParser\|episodes/slug\|syncPodcastEpisodes\|parseRssFeed" -- '*.ts' '*.tsx' ':!ops-runner'
```

In `lib/__tests__/episode-sync-trigger.test.ts` line 1 becomes `import { shouldBackgroundSyncEpisodes, isSyncStale } from "@/lib/episodes/syncPolicy";`.
Expected from the grep afterwards: only `pages/api/v2/admin/episodes/sync-watched.ts` and its test (Task 16 changes both). If `interfaces/podcast.ts`'s `RssEpisode` is now unused outside the app's episode lists, leave it: it is the response shape, not the parser's.

- [ ] **Step 8: Run the app gates**

Run: `npx jest lib/__tests__/episodeExcerpt.test.ts services/opsRunner lib/__tests__/episode-sync-trigger.test.ts __tests__/lib/episodes __tests__/pages/api/v2/podcasts __tests__/pages/api/v2/partner lib/__tests__/load-podcast-detail.test.ts mocks/demo && npx tsc --noEmit`
Expected: PASS and a clean typecheck. Then eslint on every changed file, and `next build` (with `NEXT_DIST_DIR=.next-podcast-index`, deleted afterwards, g150) because App Router loaders changed.

- [ ] **Step 9: Commit (on Ankit's go)**

```bash
git add services/opsRunner/client.ts services/opsRunner/__tests__/requestEpisodesSync.test.ts lib/episodes/syncPolicy.ts lib/episodes/excerpt.ts lib/__tests__/episodeExcerpt.test.ts lib/__tests__/episode-sync-trigger.test.ts 'pages/api/v2/podcasts/[id]/episodes-rss.ts' 'pages/api/v2/podcasts/[id]/episodes-sync.ts' __tests__/pages/api/v2/podcasts/episodesRssSync.test.ts pages/api/v2/partner/episodes/process.ts __tests__/pages/api/v2/partner/episodes/process.test.ts 'app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/loaders.ts' 'app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_lib/metadata.ts' 'app/(app)/podcasts/[slug]/_lib/loaders/episodes.ts' lib/episodes/loadEpisodePage.ts lib/load-podcast-detail.ts components/admin/sections/registry/podcast/episodeTaxonomySection.ts
git commit -m "refactor(episodes): the app asks ops-runner to sync feeds; one parser remains"
```

---

### Task 16: One watch list for the video sweep

**Files:**
- Modify: `ops-runner/src/services/podchaser/resolveEpisodeVideos.ts:156-160`
- Modify: `ops-runner/src/__tests__/resolveEpisodeVideos.test.ts` (podcasts chain captures `eq`)
- Modify: `pages/api/v2/admin/episodes/sync-watched.ts`
- Modify: `__tests__/pages/api/v2/admin/episodes/sync-watched.test.ts`
- Modify: `pages/api/v2/partner/episodes/latest.ts:~88-95`
- Modify: `__tests__/pages/api/v2/partner/episodes/latest.test.ts:73`
- Modify: `scripts/episodes/seedVideoWatchlist.ts:~118-130`
- Modify: `mocks/demo/OUT_OF_DEMO_SCOPE.ts` (add `podcast_tracking`)

**Interfaces:**
- Consumes: `podcast_tracking.resolve_video` (Task 6), `requestEpisodesSync` (Task 15).
- Produces: every reader of the video watch set reads `podcast_tracking`; nothing reads `podcasts.episode_watch`. The three readers embed `podcast_tracking!inner(resolve_video)` on `podcasts` (one-to-one: `podcast_tracking.podcast_id` is the primary key and references `podcasts.id`).

**Why sync-watched still syncs:** the feed checker only runs while `podcast_index_settings` detection is on. The hourly video sweep must keep its catalogs fresh whatever that switch says, so sync-watched keeps its "N stalest watched shows" loop and only swaps the sync it calls for ops-runner's.

- [ ] **Step 1: Update the tests first**

`ops-runner/src/__tests__/resolveEpisodeVideos.test.ts`: give `makeSupabase` an optional `podcastEq?: Array<[string, unknown]>` and make the podcasts chain record it:

```ts
      if (table === "podcasts") {
        const chain: any = {
          select: () => chain,
          eq: (c: string, v: unknown) => { opts.podcastEq?.push([c, v]); return chain; },
          not: () => chain,
          then: (res: any) => Promise.resolve({ data: opts.podcasts, error: null }).then(res),
        };
        return chain;
      }
```

(add `podcastEq?: Array<[string, unknown]>;` to the `opts` type), and add this test inside `describe("resolveEpisodeVideos", ...)`:

```ts
  it("reads the watch set from podcast_tracking", async () => {
    const podcastEq: Array<[string, unknown]> = [];
    const supabase = makeSupabase({ podcasts: [], episodesByPodcast: {}, updated: [], podcastEq });
    await resolveEpisodeVideos({ supabase, podchaser: podchaserReturning([]) });
    expect(podcastEq).toEqual([["podcast_tracking.resolve_video", true]]);
  });
```

`__tests__/pages/api/v2/partner/episodes/latest.test.ts:73`: `expect(calls).toContain("eq:podcasts.podcast_tracking.resolve_video");`

`__tests__/pages/api/v2/admin/episodes/sync-watched.test.ts`: replace the `@/lib/episodes/feedSync` mock and the `@/services/opsRunner` mock with

```ts
jest.mock("@/services/opsRunner", () => ({
  requestEpisodesSync: jest.fn(async () => ({ inserted: 2, updated: 0, total: 9 })),
  submitEpisodeVideoResolve: jest.fn(async () => ({ jobId: "j1", deduped: false })),
}));
```

change the import of `syncPodcastEpisodes` to `requestEpisodesSync` from `@/services/opsRunner`, set `const mockSync = requestEpisodesSync as jest.Mock;`, change `mockSync.mockImplementation(async () => ({ synced: 2 }))` to `({ inserted: 2, updated: 0, total: 9 })` (and the same inside the "answers before the batch finishes" test), drop `episode_auto_process` from `WATCHED`, and add to the first test:

```ts
    expect(mockSync).toHaveBeenCalledWith("pod-1", { wait: true });
```

plus, in `watchedClient`, record `eq` columns and assert in that same test that the only `eq` column is `podcast_tracking.resolve_video`.

Run: `cd ops-runner && npx jest src/__tests__/resolveEpisodeVideos.test.ts`, then `npx jest __tests__/pages/api/v2/admin/episodes __tests__/pages/api/v2/partner/episodes/latest.test.ts`
Expected: FAIL on the new assertions (the code still reads `episode_watch` and calls `syncPodcastEpisodes`).

- [ ] **Step 2: Change the readers**

`resolveEpisodeVideos.ts` lines 156-160:

```ts
  // Step 1: the watch set (podcast_tracking.resolve_video). Small by
  // construction, so no limit.
  const { data: watched, error: podcastErr } = await deps.supabase
    .from("podcasts")
    .select("id, name, feed_url, youtube_channel_url, youtube_channel_id, podcast_tracking!inner(resolve_video)")
    .eq("podcast_tracking.resolve_video", true)
    .not("feed_url", "is", null);
```

`sync-watched.ts`: replace the `syncPodcastEpisodes` import (line 7) with `requestEpisodesSync` added to the existing `@/services/opsRunner` import on line 8; replace lines 107-113 with

```ts
  const { data: podcasts, error } = await serviceClient
    .from("podcasts")
    .select("id, name, feed_url, last_episodes_synced_at, podcast_tracking!inner(resolve_video)")
    .eq("podcast_tracking.resolve_video", true)
    .not("feed_url", "is", null)
    .order("last_episodes_synced_at", { ascending: true, nullsFirst: true })
    .limit(limit);
```

and lines 136-143 with

```ts
          const result = await requestEpisodesSync(podcast.id, { wait: true });
          synced++;
          episodes += "inserted" in result ? result.inserted : 0;
```

In the header comment, replace "Episode sync is otherwise entirely READ-DRIVEN: it rides a visit to a podcast page" with "Outside the podcast index's tracked feeds (podcast_tracking, checked by ops-runner while detection is on), episode sync is read-driven: it rides a visit to a podcast page", and add one line: "The sync itself runs in ops-runner, the one feed owner; this route only chooses the batch."

`latest.ts`: the select's embed becomes `podcasts!inner(id, name, slug, youtube_channel_url, podcast_tracking!inner(resolve_video))` and the filter `.eq("podcasts.podcast_tracking.resolve_video", true)`; update the comment above to "The inner joins on podcasts and podcast_tracking scope this to the watch set".

`seedVideoWatchlist.ts`: in the `APPLY` loop replace the update block with

```ts
      const { data, error } = await supabase
        .from("podcasts")
        .update({ youtube_channel_url: row.youtube_channel_url })
        .eq("id", id)
        .select("id, feed_url");

      if (error) {
        console.error(`  write failed for ${row.name}: ${error.message}`);
        continue;
      }
      if (!data?.length) {
        missed.push(row.name);
        continue;
      }
      // Add to the watch list without demoting a show the index already tracks
      // in its realtime tier, then mark it for video resolution either way.
      const feedUrl = (data[0].feed_url as string | null) ?? row.rss_url;
      const { error: insertErr } = await supabase.from("podcast_tracking").upsert(
        { podcast_id: id, tier: "standard", reason: "video", resolve_video: true, feed_url: feedUrl, poll_interval_s: 21600 },
        { onConflict: "podcast_id", ignoreDuplicates: true },
      );
      const { error: flagErr } = await supabase.from("podcast_tracking").update({ resolve_video: true }).eq("podcast_id", id);
      if (insertErr || flagErr) console.error(`  watch-list write failed for ${row.name}: ${(insertErr ?? flagErr)!.message}`);
      else written++;
```

and update the script's header comment from `episode_watch` to `podcast_tracking.resolve_video`.

`mocks/demo/OUT_OF_DEMO_SCOPE.ts` `tables`: add `podcast_tracking: "podcast index watch list: read by the partner API, the admin video sweep and ops-runner, none of which demo mode exercises"`.

- [ ] **Step 3: Run the tests and gates**

Run: `cd ops-runner && npx jest src/__tests__/resolveEpisodeVideos.test.ts && npm run typecheck`, then `npx jest __tests__/pages/api/v2/admin/episodes __tests__/pages/api/v2/partner mocks/demo && npx tsc --noEmit`
Expected: PASS, including the demo coverage gate. `git grep -n episode_watch -- '*.ts' '*.tsx'` returns nothing outside migrations.

- [ ] **Step 4: Prove the embeds on the preview branch**

Mocks cannot see a PostgREST relationship error (g130/g260). With the migration applied on the preview branch and one tracked row inserted there, call each new select once for real through PostgREST with the branch's service key (stored only in a umask-077 scratch file, never printed):

```bash
curl -s "$BRANCH_URL/rest/v1/podcasts?select=id,podcast_tracking!inner(resolve_video)&podcast_tracking.resolve_video=eq.true&limit=1" -H "apikey: $BRANCH_KEY" -H "Authorization: Bearer $BRANCH_KEY"
curl -s "$BRANCH_URL/rest/v1/episodes?select=id,podcasts!inner(id,podcast_tracking!inner(resolve_video))&podcasts.podcast_tracking.resolve_video=eq.true&limit=1" -H "apikey: $BRANCH_KEY" -H "Authorization: Bearer $BRANCH_KEY"
```

Expected: JSON arrays (possibly empty), never a `PGRST` error. If the two-level filter is refused, change `latest.ts` to read the tracked ids first (`podcast_tracking.select("podcast_id").eq("resolve_video", true)`) and filter episodes with `.in("podcast_id", ids)`, and update its test.

- [ ] **Step 5: Commit (on Ankit's go)**

```bash
git add ops-runner/src/services/podchaser/resolveEpisodeVideos.ts ops-runner/src/__tests__/resolveEpisodeVideos.test.ts pages/api/v2/admin/episodes/sync-watched.ts __tests__/pages/api/v2/admin/episodes/sync-watched.test.ts pages/api/v2/partner/episodes/latest.ts __tests__/pages/api/v2/partner/episodes/latest.test.ts scripts/episodes/seedVideoWatchlist.ts mocks/demo/OUT_OF_DEMO_SCOPE.ts
git commit -m "refactor(episodes): the video sweep reads podcast_tracking and syncs through ops-runner"
```

---

### Task 17: Write the tracked set, docs, tech debt

**Files:**
- Create: `ops-runner/src/podcastIndex/tracking/volume.ts`
- Test: `ops-runner/src/__tests__/podcastIndexVolume.test.ts`
- Modify: `ops-runner/src/scripts/podcast-index/selectTracked.ts` (volume estimate, `--execute`)
- Modify: `docs/architecture/podcast-index.md` (Status: Building, P1 components with files)
- Modify: `docs/architecture/episodes.md`, `docs/architecture/episode-video-mapping.md`, `docs/architecture/partner-api.md`, `deploy.md`, `CLAUDE.md` (ops-runner section: `RUN_MODE=poll` runs the podcast index)
- Modify: `docs/tech-debt.md`

**Interfaces:**
- Consumes: `proposeTrackedSet` (Task 2), `hostFamilyFor`, `pollIntervalFor` (Task 7), `fetchFeed` (Task 10), `parseFeed`, `ParsedFeed` (Task 8), `podcast_tracking` (Task 6).
- Produces: `estimateVolume(feeds: ParsedFeed[], now: Date, days?: number): VolumeEstimate` with `VolumeEstimate { episodesPerDay: number; audioHoursPerDay: number; missingDurations: number }`, `withinBudget(audioHoursPerDay: number, usdPerHour: number, dailyBudgetUsd: number): boolean`, `DEFAULT_EPISODE_HOURS = 1`; realtime rows for the approved 100 (`transcribe = true` so P2 can start without another write), demotion of earlier non-manual realtime rows to `standard` with `transcribe = false`.

Spec §9 step 4: the script refuses to write when the tracked set's audio volume would exceed the daily transcription budget at the chosen vendor's rate.

- [ ] **Step 1: Write the failing volume test**

```ts
// ops-runner/src/__tests__/podcastIndexVolume.test.ts
import { DEFAULT_EPISODE_HOURS, estimateVolume, withinBudget } from "../podcastIndex/tracking/volume";
import type { ParsedFeed } from "../podcastIndex/feeds/parse";

const now = new Date("2026-10-12T00:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const feed = (eps: Array<{ ageDays: number; seconds?: number }>): ParsedFeed => ({
  hubUrl: null,
  selfUrl: null,
  episodes: eps.map((e, i) => ({ guid: `g${i}`, rawGuid: `g${i}`, title: "t", persons: [], datePublished: daysAgo(e.ageDays), durationSeconds: e.seconds })),
});

describe("estimateVolume", () => {
  it("counts only the last 30 days, per day", () => {
    const v = estimateVolume([feed([{ ageDays: 1, seconds: 7200 }, { ageDays: 10, seconds: 3600 }, { ageDays: 40, seconds: 3600 }])], now);
    expect(v.episodesPerDay).toBeCloseTo(2 / 30);
    expect(v.audioHoursPerDay).toBeCloseTo(3 / 30);
    expect(v.missingDurations).toBe(0);
  });

  it("assumes an hour for an episode with no duration, and says how many", () => {
    const v = estimateVolume([feed([{ ageDays: 2 }])], now);
    expect(v.audioHoursPerDay).toBeCloseTo(DEFAULT_EPISODE_HOURS / 30);
    expect(v.missingDurations).toBe(1);
  });

  it("ignores future-dated items", () => {
    expect(estimateVolume([feed([{ ageDays: -3, seconds: 3600 }])], now).episodesPerDay).toBe(0);
  });
});

describe("withinBudget", () => {
  it("compares daily spend with the daily budget", () => {
    expect(withinBudget(40, 0.336, 16)).toBe(true);
    expect(withinBudget(50, 0.336, 16)).toBe(false);
  });
});
```

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexVolume.test.ts`
Expected: FAIL with "Cannot find module".

- [ ] **Step 2: Write `volume.ts`**

```ts
// ops-runner/src/podcastIndex/tracking/volume.ts
// How much audio a tracked set publishes (spec §9 step 4), from each feed's
// last 30 days. Drives the refuse-to-write budget check in selectTracked.
import type { ParsedFeed } from "../feeds/parse";

export const DEFAULT_EPISODE_HOURS = 1;

export interface VolumeEstimate {
  episodesPerDay: number;
  audioHoursPerDay: number;
  /** Episodes in the window with no duration; each counted as DEFAULT_EPISODE_HOURS. */
  missingDurations: number;
}

export function estimateVolume(feeds: ParsedFeed[], now: Date, days = 30): VolumeEstimate {
  const from = now.getTime() - days * 86_400_000;
  let episodes = 0;
  let hours = 0;
  let missingDurations = 0;
  for (const f of feeds) {
    for (const e of f.episodes) {
      const t = e.datePublished ? Date.parse(e.datePublished) : NaN;
      if (!(t >= from && t <= now.getTime())) continue;
      episodes++;
      if (e.durationSeconds && e.durationSeconds > 0) hours += e.durationSeconds / 3600;
      else {
        hours += DEFAULT_EPISODE_HOURS;
        missingDurations++;
      }
    }
  }
  return { episodesPerDay: episodes / days, audioHoursPerDay: hours / days, missingDurations };
}

export function withinBudget(audioHoursPerDay: number, usdPerHour: number, dailyBudgetUsd: number): boolean {
  return audioHoursPerDay * usdPerHour <= dailyBudgetUsd;
}
```

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexVolume.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 3: Estimate, then `--execute`, in the script**

At the end of `main()` in `selectTracked.ts`, after printing the proposal, add the estimate (always printed) and the guarded write. `--usd-per-hour` is the P0 vendor's rate with name hints (Deepgram with keyterms: 0.336); `--daily-budget` is the spec's transcription cap (16):

```ts
  const flag = (name: string, fallback: number) => {
    const i = process.argv.indexOf(name);
    return i >= 0 ? Number(process.argv[i + 1]) : fallback;
  };
  const usdPerHour = flag("--usd-per-hour", 0.336);
  const dailyBudget = flag("--daily-budget", 16);
  const feeds: ParsedFeed[] = [];
  for (const t of result.tracked) {
    const fetched = await fetchFeed(t.feedUrl);
    if (fetched.kind !== "ok") {
      console.log(`  volume: ${t.name} feed unavailable (${fetched.kind === "failed" ? fetched.code : "304"}), counted as zero`);
      continue;
    }
    try {
      feeds.push(parseFeed(fetched.body));
    } catch {
      console.log(`  volume: ${t.name} feed unreadable, counted as zero`);
    }
  }
  const volume = estimateVolume(feeds, new Date());
  console.log(
    `\nVolume: ${volume.episodesPerDay.toFixed(1)} episodes/day, ${volume.audioHoursPerDay.toFixed(1)} audio hours/day ` +
      `(${volume.missingDurations} without a duration, counted as 1 h) = $${(volume.audioHoursPerDay * usdPerHour).toFixed(2)}/day at $${usdPerHour}/h`,
  );

  if (!process.argv.includes("--execute")) return;
  if (!withinBudget(volume.audioHoursPerDay, usdPerHour, dailyBudget)) {
    throw new Error(`Refusing to write: estimated spend exceeds the $${dailyBudget}/day budget. Trim the set or raise the budget with Ankit.`);
  }
  const db = getSupabase();
  const keep = new Set(result.tracked.map((t) => t.podcastId));
  for (const t of result.tracked) {
    const family = hostFamilyFor(t.feedUrl);
    const { error } = await db.from("podcast_tracking").upsert(
      {
        podcast_id: t.podcastId,
        tier: "realtime",
        rank: t.rank,
        reason: t.reason,
        transcribe: true,
        feed_url: t.feedUrl,
        host_family: family,
        poll_interval_s: pollIntervalFor("realtime", family, false),
        next_check_at: new Date().toISOString(),
      },
      { onConflict: "podcast_id" },
    );
    if (error) throw new Error(`upsert ${t.name}: ${error.code}`);
  }
  const { data: current, error: curErr } = await db
    .from("podcast_tracking")
    .select("podcast_id, reason")
    .eq("tier", "realtime");
  if (curErr) throw new Error(`read realtime rows: ${curErr.code}`);
  for (const r of current ?? []) {
    if (keep.has(r.podcast_id as string) || r.reason === "manual") continue;
    await db.from("podcast_tracking").update({ tier: "standard", transcribe: false, poll_interval_s: 21600 }).eq("podcast_id", r.podcast_id);
  }
  console.log(`\nWrote ${result.tracked.length} realtime rows.`);
```

with these imports added:

```ts
import { hostFamilyFor, pollIntervalFor } from "../../podcastIndex/feeds/schedule";
import { fetchFeed } from "../../podcastIndex/feeds/fetchFeed";
import { parseFeed, type ParsedFeed } from "../../podcastIndex/feeds/parse";
import { estimateVolume, withinBudget } from "../../podcastIndex/tracking/volume";
```

Run the dry run again (no `--execute`) and show Ankit the volume line with the proposal. `upsert` on an existing standard row (e.g. a video-watch show) promotes it while keeping `resolve_video`, because the upsert payload does not include that column.

- [ ] **Step 4: Update the docs**

- `docs/architecture/podcast-index.md`: Status "Building (P1)"; list P1 files under Components; add the measured detection numbers after Task 18.
- `docs/architecture/episodes.md`: catalog sync is owned by ops-runner (`podcastIndex/feeds`); the app calls `requestEpisodesSync`; remove `feedSync` references.
- `docs/architecture/episode-video-mapping.md`: the watch set is `podcast_tracking.resolve_video`; fix the "15-minute cron" line to "hourly at :10".
- `docs/architecture/partner-api.md`: `latest` filters on `podcast_tracking.resolve_video`; `process` syncs through ops-runner.
- `deploy.md`: the `-index` PM2 apps, `OPS_RUNNER_PUBLIC_URL`, `WEBSUB_MASTER_SECRET`, `GET /health/index`.
- `CLAUDE.md` ops-runner section: replace "Will eventually absorb `worker/`'s loop (gated behind `RUN_MODE`)" with "`RUN_MODE=poll` runs the podcast index process (feed detection now; transcription from P2)".

- [ ] **Step 5: Tech-debt entries (dated on the day of the commit) in `docs/tech-debt.md`**

- Drop `podcasts.episode_watch` and `podcasts.episode_auto_process` once P2 has shipped (nothing reads them after P1, and P2 replaces auto-process).
- The first episode read of a never-synced show waits on ops-runner's sync (20 s client ceiling); if ops-runner is down, that show shows its empty state until it is back.
- `requestEpisodesSync` from podcast page server renders reaches the droplet for every never-synced show a crawler visits; ops-runner caps concurrent syncs at 6 and remembers dead feeds for 10 minutes. If the droplet log shows frequent `sync_busy`, move never-synced shows to a background-only sync.
- Podping consumer deferred until the tracked set reaches the indie long tail.
- The worker's hand-synced categories copy remains (existing debt, untouched here).

- [ ] **Step 6: Commit (on Ankit's go)**

```bash
git add ops-runner/src/podcastIndex/tracking/volume.ts ops-runner/src/__tests__/podcastIndexVolume.test.ts ops-runner/src/scripts/podcast-index/selectTracked.ts docs/architecture/podcast-index.md docs/architecture/episodes.md docs/architecture/episode-video-mapping.md docs/architecture/partner-api.md deploy.md CLAUDE.md docs/tech-debt.md
git commit -m "docs(podcast-index): P1 docs, deploy notes, tech debt; select-tracked --execute"
```

---

### Task 18: Rollout and the P1 gate

**Files:**
- Create: `ops-runner/src/scripts/podcast-index/detectionLatency.ts`
- Test: `ops-runner/src/__tests__/podcastIndexLatency.test.ts`

**Interfaces:**
- Produces: `detectionLatencyStats(rows: Array<{ date_published: string | null; first_seen_at: string | null }>): { n: number; p50Seconds: number | null; p95Seconds: number | null }` (rows more than 7 days apart are catalog, not news, and are excluded).

- [ ] **Step 1: Write the failing test**

```ts
// ops-runner/src/__tests__/podcastIndexLatency.test.ts
import { detectionLatencyStats } from "../scripts/podcast-index/detectionLatency";

describe("detectionLatencyStats", () => {
  it("computes p50/p95 of first_seen_at - date_published, ignoring catalog rows", () => {
    const t = (s: string) => new Date(`2026-10-12T00:${s}Z`).toISOString();
    const r = detectionLatencyStats([
      { date_published: t("00:00"), first_seen_at: t("01:00") },
      { date_published: t("00:00"), first_seen_at: t("02:00") },
      { date_published: t("00:00"), first_seen_at: t("10:00") },
      { date_published: "2026-01-01T00:00:00Z", first_seen_at: t("00:00") },
      { date_published: null, first_seen_at: t("00:00") },
    ]);
    expect(r).toEqual({ n: 3, p50Seconds: 120, p95Seconds: 600 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexLatency.test.ts`
Expected: FAIL with "Cannot find module".

- [ ] **Step 3: Write the script**

```ts
// ops-runner/src/scripts/podcast-index/detectionLatency.ts
// P1 gate (spec §11): release -> first_seen_at for realtime shows over N days.
//   cd ops-runner && SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx src/scripts/podcast-index/detectionLatency.ts [--days 3]
import { getSupabase } from "../../services/supabase";

const NEWS_WINDOW_MS = 7 * 86_400_000;

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

export function detectionLatencyStats(rows: Array<{ date_published: string | null; first_seen_at: string | null }>) {
  const lags = rows
    .filter((r) => r.date_published && r.first_seen_at)
    .map((r) => (Date.parse(r.first_seen_at!) - Date.parse(r.date_published!)) / 1000)
    .filter((s) => s >= 0 && s * 1000 <= NEWS_WINDOW_MS)
    .sort((a, b) => a - b);
  if (lags.length === 0) return { n: 0, p50Seconds: null, p95Seconds: null };
  return { n: lags.length, p50Seconds: percentile(lags, 0.5), p95Seconds: percentile(lags, 0.95) };
}

async function main(): Promise<void> {
  const i = process.argv.indexOf("--days");
  const days = i >= 0 ? Number(process.argv[i + 1]) : 3;
  const db = getSupabase();
  const { data: tracked, error } = await db.from("podcast_tracking").select("podcast_id").eq("tier", "realtime");
  if (error) throw new Error(`podcast_tracking: ${error.code}`);
  const ids = (tracked ?? []).map((r) => r.podcast_id as string);
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows: Array<{ date_published: string | null; first_seen_at: string | null }> = [];
  for (let j = 0; j < ids.length; j += 100) {
    const { data, error: e } = await db
      .from("episodes")
      .select("date_published, first_seen_at")
      .in("podcast_id", ids.slice(j, j + 100))
      .gte("first_seen_at", since);
    if (e) throw new Error(`episodes: ${e.code}`);
    rows.push(...((data ?? []) as typeof rows));
  }
  console.log(detectionLatencyStats(rows));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest src/__tests__/podcastIndexLatency.test.ts`
Expected: PASS.

- [ ] **Step 5: Staging rollout (Ankit's go)**

1. PR to `develop`; merge after review and after @arnob's migration review. The Supabase deploy applies the migration to staging; the droplet deploy starts `ops-runner-staging-index`.
2. On staging, add three tracked rows for the three test shows through the admin tooling or a reviewed one-off script against the staging service key (never SQL in the dashboard), and set `podcast_index_settings` to `{"enabled": true, "detection": {"enabled": true, "maxChecksPerMinute": 30, "batchSize": 3, "websub": false}}`.
3. Watch `pm2 logs ops-runner-staging-index` for `feed pass` lines and `GET :8081/health/index` for a fresh heartbeat. Open a staging podcast page for a never-synced show and confirm episodes appear (the app's on-demand path).

- [ ] **Step 6: Production rollout (Ankit's go, after staging is clean for 24 h)**

1. Release develop → main (regular merge). The prod deploy starts `ops-runner-index`.
2. Run `selectTracked.ts --execute` against production with credentials Ankit supplies (writes 100 realtime rows).
3. Set production `podcast_index_settings` to detection on, websub off; after a clean day, set `OPS_RUNNER_PUBLIC_URL` + `WEBSUB_MASTER_SECRET` on the droplet (g223 recipe), restart, and turn `websub` on.

- [ ] **Step 7: The P1 gate**

After 3 days on production run `detectionLatency.ts --days 3`.
Gate (spec §11 P1): `p50Seconds <= 180`, no tracked feed with `consecutive_failures >= 10` (check `podcast_tracking` in the admin health view or a read-only query), and podcast pages still list episodes. Record the numbers in claudestate and in `docs/architecture/podcast-index.md`. **P1 is done; write the P2 plan.**

- [ ] **Step 8: Commit (on Ankit's go)**

```bash
git add ops-runner/src/scripts/podcast-index/detectionLatency.ts ops-runner/src/__tests__/podcastIndexLatency.test.ts
git commit -m "feat(podcast-index): detection latency gate script"
```
