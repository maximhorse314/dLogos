# Speaker endgame prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `/prototypes/speakers` and `/prototypes/speakers/<key>` (hassabis, mamdani, lebron, musk): the endgame speaker page for investor demos, streamed section by section with skeletons, on real sourced research plus a mock dLogos layer.

**Architecture:** An App Router route inside the app shell (`app/(app)/prototypes/speakers/`), preview-gated and `noindex`. The hero renders at once from a per-speaker dossier (research JSON + mock TS, zod-validated); each section is an async Server Component behind its own error boundary and `Suspense`, its loader resolving after a delay staged by `?stream=off|normal|slow`. One CSS module carries the "brass-and-paper instrument" look on the delphi tokens, with a `.dark` twin. Three client islands only: the clip player, the live feed, and share.

**Tech Stack:** Next 16 App Router (React 19 Server Components, `Suspense` streaming), TypeScript strict (`noUnusedLocals/Parameters`), zod 3, CSS Modules, `next/image` through the existing `AvatarPhoto`, Jest 30 + Testing Library, Playwright 1.58, tsx.

**Spec:** `docs/superpowers/specs/2026-10-06-speaker-endgame-prototype-design.md` (read it before Task 1).

## Global Constraints

- Work only in the worktree `/Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame` (branch `feature/speaker-endgame`). Use absolute paths; the shell cwd resets between calls.
- Every command runs on nvm Node 22: prefix with `cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" &&`. The PATH node is v12.
- **No `git add`, `git commit` or `git push`** until Ankit asks (his standing rule overrides this skill's commit steps). Each task ends with a checkpoint instead.
- Jest flag is `--testPathPatterns` (plural, Jest 30). Tests live under `_lib/__tests__` or `_components/__tests__`, never under `pages/`.
- zod is v3 (`^3.23.8`). Import it as `import { z } from "zod"`.
- Server Components by default. The only `"use client"` files: `islands/ClipPlayer.tsx`, `islands/LiveFeed.tsx`, `islands/ShareButton.tsx`.
- No database reads, no new API routes, no migrations, no RPCs. All data comes from `_data/`.
- Every external image goes through `resolveAvatarSrc` (`@/app/_shared/primitives/avatars`) into `AvatarPhoto` (`@/app/_shared/primitives/AvatarPhoto`), with initials or a fill drawn underneath.
- Sharing goes only through `ShareSheet` (`@/app/_shared/share/ShareSheet`), which calls `useShare`.
- Copy follows docs/german-copy.md: no em dashes or en dashes, no exclamation marks, no hype adjectives, figures with units. Real episode and clip titles stay verbatim.
- CSS custom properties passed through React `style` are strings (`"56px"`, never `56`) (gotcha g82).
- `prefers-reduced-motion` zeroes animation and transition **delays** as well as durations (gotcha g109).
- Preview gate: `process.env.NEXT_PUBLIC_PREVIEW_ROUTES === "true"`, else `notFound()`. Robots `noindex, nofollow` on both pages.
- The mock layer is invented by Ankit's ruling and must stay covered by the visible "Prototype" mark (hero, top right).

## Review Focus

1. **A YouTube video whose owner refused embedding**: the player shows YouTube's error, so a visitor needs a plain link out. Pinned in Task 9: every featured episode and clip title links to its YouTube watch URL outside the player.
2. **An image that 404s or returns a non-image** (a rotted X avatar, a moved logo): the initials or plate fill must show, never a broken-image icon. Pinned in Task 8: `ShowPlate` always renders initials beneath the photo.
3. **A deep link with an unknown speaker key** (`/prototypes/speakers/obama`): a real HTTP 404, not an error page. Pinned in Task 7 (`isSpeakerKey`) and Task 15 (Playwright status 404).
4. **Reduced motion**: every section must end fully visible (no element stuck at the start of an entrance animation) and the orbit must stand still. Pinned in Task 15 (Playwright with `reducedMotion: "reduce"`).
5. **Long show names at 390px** ("Roommates Show with Jalen Brunson & Josh Hart"): no horizontal scroll anywhere. Pinned in Task 15 (Playwright overflow check at 390px, all four speakers, both themes).

---

## File map

All paths are relative to `app/(app)/prototypes/speakers/` unless they start with `scripts/` or `docs/`.

| File | Responsibility |
|---|---|
| `page.tsx` | Index: the four speakers as gold-ring cards. Preview gate, `noindex`. |
| `[speaker]/page.tsx` | The page: preview gate, registry gate (real 404), metadata, JSON-LD, hero, nav, section slots. |
| `_lib/schema.ts` | zod shapes for the research dossier and the mock layer; prose and quote rules. |
| `_lib/sections.ts` | The one registry of section ids and nav labels, in page order. |
| `_lib/stream.ts` | `?stream=` parsing and per-section delays. |
| `_lib/format.ts` | Dates, durations, money, counts, YouTube URLs, ISO durations. |
| `_lib/orbit.ts` | Where the show plates sit on the hero's three rings. |
| `_lib/derive.ts` | Every computed figure: totals, rankings, statuses, triad, sparkline, funding, moments, clips, live lines. |
| `_lib/integrity.ts` | The mock layer's relationships to itself and to the dossier. |
| `_lib/copy.ts` | Section heads (rendered at once, outside `Suspense`). |
| `_lib/jsonld.ts` | Structured data. |
| `_lib/gate.ts` | The preview gate. |
| `_lib/registry.ts` | Speaker key → parsed dossier; the deployment's vote slug. |
| `_lib/model.ts` | The page model, computed once per request. |
| `_lib/data.ts` | `loadSection`: the staged loader each section awaits. |
| `_data/research/<key>.json` | Real, sourced research (written by research agents, verified). |
| `_data/mock/shows.ts` | Real shows with Apple 600px artwork, shared by every mock layer. |
| `_data/mock/<key>.ts` | The mock dLogos layer per speaker. |
| `_components/endgame.module.css` | The visual system. |
| `_components/{Bone,ShowPlate,PrototypeMark,Orbit,SharePreview,Hero,SpeakerNav,SectionHead,AgentGlyph,Sparkline}.tsx` | Server primitives. |
| `_components/sections/{Slots,Conversations,Intelligence,Requested,Topics,Causes,Fans,Live}.tsx` | The section registry map and each section's body and skeleton. |
| `_components/islands/{ClipPlayer,LiveFeed,ShareButton}.tsx` | The three client islands. |
| `scripts/prototypes/validate-speaker-research.ts` | Validates one research JSON against the schema (used by the research agents). |
| `scripts/prototypes/check-speaker-media.ts` | Checks every image URL and YouTube id in the dossiers. |
| `scripts/prototypes/verify-speaker-endgame.mjs` | The Playwright verification matrix. |

---

### Task 1: Environment and the data schema

**Files:**
- Create: `_lib/schema.ts`
- Create: `_lib/__tests__/fixtures.ts`
- Test: `_lib/__tests__/schema.test.ts`
- Create: `scripts/prototypes/validate-speaker-research.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `ResearchDossierSchema`, `MockLayerSchema`, `SpeakerKeySchema`, `SPEAKER_KEYS`, `BRIEF_KINDS`, `LIVE_KINDS`, `wordCount(text: string): number`, and the types `SpeakerKey`, `DlogosSlug` (`{ prod: string; staging: string | null }`), `ResearchDossier`, `ResearchDossierInput`, `MockLayer`, `MockLayerInput`, `ShowRef`, `Appearance`, `Moment`, `Clip`, `Briefing`, `BriefItem`, `BriefKind`, `Cause`, `RequestedShow`, `Topic`, `Campaign`, `Fan`, `LiveEvent`, `LiveKind`. Fixtures: `makeResearch(): ResearchDossierInput`, `makeMock(): MockLayerInput`.

- [ ] **Step 1: Install dependencies and the env file**

The worktree needs its own install: the main checkout's `node_modules` is Next 14, develop is Next 16, and Turbopack refuses a symlinked `node_modules` (gotcha g237).

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npm ci 2>&1 | tail -3 && cp /Users/ankit/code/dLogos/.env.local .env.local && node -e "console.log(require('./node_modules/next/package.json').version)"
```

Expected: `added N packages`, then a `16.x` version. Never print `.env.local`.

- [ ] **Step 2: Write the test fixtures**

Create `app/(app)/prototypes/speakers/_lib/__tests__/fixtures.ts`:

```ts
import type { MockLayerInput, ResearchDossierInput } from "../schema";

/** Minimal valid dossiers for unit tests. Not real people; never imported by the page. */

const show = (n: number) => ({ name: `Show ${n}`, artworkUrl: `https://example.com/art/${n}.jpg` });
const src = (n: number) => ({ url: `https://example.com/source/${n}`, publisher: `Publisher ${n}` });
const KINDS = ["news", "paper", "book", "podcast", "talk"] as const;

export function makeResearch(): ResearchDossierInput {
  return {
    key: "hassabis",
    researchedAt: "2026-10-06",
    identity: {
      name: "Ada Example",
      firstName: "Ada",
      role: "Founder of an example lab. Example award, 2025.",
      domains: ["Research"],
      portraitUrl: "https://example.com/portrait.jpg",
      sameAs: ["https://example.com/ada"],
      awards: [],
      xHandle: "ada",
      dlogosSlug: { prod: "ada-prod", staging: "ada-staging" },
    },
    appearances: Array.from({ length: 6 }, (_, i) => ({
      id: `ep-${i}`,
      show: show(i),
      title: `Episode ${i}`,
      date: `2026-0${9 - i}-01`,
      durationSec: 3600 + i * 60,
      url: `https://example.com/ep/${i}`,
      youtubeId: i % 2 === 0 ? `abcdefghij${i}` : null,
      takeaways: ["First point.", "Second point.", "Third point."],
      moments: i < 4 ? [{ atSec: 120 + i, label: `Moment ${i}`, quote: i === 0 ? "A short quote from the speaker." : null }] : [],
      source: src(i),
    })),
    clips: Array.from({ length: 3 }, (_, i) => ({
      id: `clip-${i}`,
      title: `Clip ${i}`,
      youtubeId: `klmnopqrst${i}`,
      showName: `Show ${i}`,
      date: "2026-09-01",
      durationSec: 90,
      startSec: 0,
      source: src(20 + i),
    })),
    briefing: {
      synthesis: ["One.", "Two.", "Three."],
      items: Array.from({ length: 12 }, (_, i) => ({
        id: `b-${i}`,
        kind: KINDS[i % 5],
        title: `Item ${i}`,
        summary: "A summary.",
        whyItMatters: "Why it matters.",
        date: `2026-09-${String(10 + i).padStart(2, "0")}`,
        publisher: `Outlet ${i % 3}`,
        url: `https://example.com/b/${i}`,
      })),
    },
    causes: [0, 1].map((i) => ({
      id: `cause-${i}`,
      name: `Cause ${i}`,
      org: { name: `Org ${i}`, url: `https://example.org/${i}`, logoUrl: null, everyOrgSlug: null },
      why: { context: "Why it matters to Ada.", quote: null, source: src(40 + i) },
      giving: [{ label: "Documented support", amountUsd: 1000, year: 2025, source: src(50 + i) }],
      initiatives: [],
    })),
  };
}

export function makeMock(): MockLayerInput {
  return {
    fanCount: 300,
    requested: [500, 400, 300, 200, 100].map((votes, i) => ({
      id: `s${i}`,
      show: show(i),
      votes,
      weekly: [10, 10, 10, 10, 10, 10, 10, 10],
      backerIds: ["f0"],
    })),
    topics: Array.from({ length: 6 }, (_, i) => ({
      id: `q${i}`,
      kind: i % 2 === 0 ? ("question" as const) : ("theme" as const),
      text: `Topic ${i}`,
      upvotes: 100 - i,
      showId: i < 5 ? `s${i}` : null,
    })),
    campaigns: [
      { id: "c0", causeIndex: 0, showId: "s0", pledgedUsd: 400, goalUsd: 1000, backers: 12 },
      { id: "c1", causeIndex: 1, showId: "s1", pledgedUsd: 300, goalUsd: 600, backers: 9 },
    ],
    fans: Array.from({ length: 9 }, (_, i) => ({
      id: `f${i}`,
      name: `Fan ${i}`,
      votes: 1 + (i % 5),
      recruited: 90 - i * 10,
      questions: i === 2 ? 9 : 1,
      pledgedUsd: i === 3 ? 500 : 10 * i,
      firstBackedAt: `2026-0${1 + (i % 8)}-1${i}`,
    })),
    live: Array.from({ length: 12 }, (_, i) => {
      const kind = (["vote", "pledge", "question", "share"] as const)[i % 4];
      return {
        id: `e${i}`,
        kind,
        fanId: `f${i % 9}`,
        showId: kind === "vote" || kind === "pledge" ? "s0" : null,
        amountUsd: kind === "pledge" ? 50 : null,
        text: kind === "question" ? "A question?" : null,
        minutesAgo: i * 7,
      };
    }),
    clipShares: [60, 50, 40, 30, 20, 10],
  };
}
```

- [ ] **Step 3: Write the failing schema test**

Create `app/(app)/prototypes/speakers/_lib/__tests__/schema.test.ts`:

```ts
import { MockLayerSchema, ResearchDossierSchema, wordCount } from "../schema";
import { makeMock, makeResearch } from "./fixtures";

function researchIssues(mutate: (d: ReturnType<typeof makeResearch>) => void): string[] {
  const d = makeResearch();
  mutate(d);
  const result = ResearchDossierSchema.safeParse(d);
  return result.success ? [] : result.error.issues.map((i) => i.message);
}

describe("ResearchDossierSchema", () => {
  it("accepts a well-formed dossier", () => {
    expect(researchIssues(() => {})).toEqual([]);
  });

  it("rejects a quote longer than 15 words", () => {
    const issues = researchIssues((d) => {
      d.appearances[0].moments[0].quote = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen";
    });
    expect(issues).toContain("a quote is at most 15 words");
  });

  it("rejects an em dash in our prose", () => {
    const issues = researchIssues((d) => {
      d.appearances[0].takeaways[0] = "A point — with a dash.";
    });
    expect(issues).toContain("no em or en dashes in our prose");
  });

  it("rejects an exclamation mark in our prose", () => {
    const issues = researchIssues((d) => {
      d.briefing.items[0].summary = "Big news!";
    });
    expect(issues).toContain("no exclamation marks in our prose");
  });

  it("rejects a malformed YouTube id", () => {
    const issues = researchIssues((d) => {
      d.clips[0].youtubeId = "short";
    });
    expect(issues).toContain("an 11-character YouTube id");
  });

  it("rejects a plain http URL", () => {
    const issues = researchIssues((d) => {
      d.briefing.items[0].url = "http://example.com/x";
    });
    expect(issues).toContain("an https URL");
  });

  it("rejects appearances that are not newest first", () => {
    const issues = researchIssues((d) => {
      d.appearances[1].date = "2026-09-30";
    });
    expect(issues.some((m) => m.startsWith("appearances must be newest first"))).toBe(true);
  });

  it("rejects a moment past the end of its episode", () => {
    const issues = researchIssues((d) => {
      d.appearances[0].moments[0].atSec = 999999;
    });
    expect(issues.some((m) => m.includes("a moment past the episode's end"))).toBe(true);
  });

  it("needs at least four moments across the dossier", () => {
    const issues = researchIssues((d) => {
      d.appearances[3].moments = [];
    });
    expect(issues).toContain("at least 4 timestamped moments across the appearances");
  });

  it("rejects anything dated after the research date", () => {
    const issues = researchIssues((d) => {
      d.briefing.items[0].date = "2026-10-07";
    });
    expect(issues.some((m) => m.includes("dated after the research date"))).toBe(true);
  });

  it("rejects duplicate ids", () => {
    const issues = researchIssues((d) => {
      d.clips[1].id = "clip-0";
    });
    expect(issues).toContain("duplicate id clip-0");
  });
});

describe("MockLayerSchema", () => {
  it("accepts a well-formed mock layer", () => {
    expect(MockLayerSchema.safeParse(makeMock()).success).toBe(true);
  });

  it("needs eight weeks in every series", () => {
    const m = makeMock();
    m.requested[0].weekly = [1, 2, 3];
    expect(MockLayerSchema.safeParse(m).success).toBe(false);
  });

  it("allows campaigns only on the first two causes", () => {
    const m = makeMock();
    m.campaigns[0].causeIndex = 2;
    expect(MockLayerSchema.safeParse(m).success).toBe(false);
  });
});

describe("wordCount", () => {
  it("counts words on whitespace", () => {
    expect(wordCount("  one two\tthree\nfour ")).toBe(4);
  });
});
```

- [ ] **Step 4: Run it to see it fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_lib/__tests__/schema' 2>&1 | tail -8
```

Expected: FAIL, `Cannot find module '../schema'`.

- [ ] **Step 5: Write the schema**

Create `app/(app)/prototypes/speakers/_lib/schema.ts`:

```ts
import { z } from "zod";

/**
 * The speaker endgame prototype's data shapes (spec:
 * docs/superpowers/specs/2026-10-06-speaker-endgame-prototype-design.md §6).
 *
 * The research dossier is REAL: every external fact carries a source URL. The mock
 * layer is invented dLogos activity (Ankit's ruling, covered by the page's Prototype
 * mark). Both are parsed once at load and in tests, so a malformed fact fails loudly
 * instead of rendering wrong.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isoDate = z.string().regex(ISO_DATE, "a YYYY-MM-DD date");
const httpsUrl = z
  .string()
  .url()
  .refine((u) => u.startsWith("https://"), "an https URL");
const youtubeId = z.string().regex(/^[A-Za-z0-9_-]{11}$/, "an 11-character YouTube id");

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Our own prose, in the German register (docs/german-copy.md): no em or en dashes, no exclamation marks. */
const prose = z
  .string()
  .min(1)
  .refine((t) => !/[–—]/.test(t), "no em or en dashes in our prose")
  .refine((t) => !t.includes("!"), "no exclamation marks in our prose");

/** A verbatim quote from the speaker: at most 15 words, always shown with its source. */
const shortQuote = z
  .string()
  .min(1)
  .refine((t) => wordCount(t) <= 15, "a quote is at most 15 words");

const SourceSchema = z.object({ url: httpsUrl, publisher: z.string().min(1) });

export const SPEAKER_KEYS = ["hassabis", "mamdani", "lebron", "musk"] as const;
export const SpeakerKeySchema = z.enum(SPEAKER_KEYS);
export type SpeakerKey = z.infer<typeof SpeakerKeySchema>;

/** A dLogos slug per database: prod (dlogos.xyz) and staging (testnet, previews, local). They differ. */
const DlogosSlugSchema = z.object({ prod: z.string().min(1), staging: z.string().min(1).nullable() });
export type DlogosSlug = z.infer<typeof DlogosSlugSchema>;

/** A show. The mock layer's shows carry their dLogos slugs, so a Vote can lock the pair; research appearances leave them out. */
const ShowRefSchema = z.object({ name: z.string().min(1), artworkUrl: httpsUrl, dlogosSlug: DlogosSlugSchema.optional() });
export type ShowRef = z.infer<typeof ShowRefSchema>;

const IdentitySchema = z.object({
  name: z.string().min(1),
  firstName: z.string().min(1),
  role: prose,
  domains: z.array(z.string().min(1)).min(1).max(3),
  portraitUrl: httpsUrl,
  sameAs: z.array(httpsUrl).min(1),
  awards: z.array(z.string().min(1)),
  xHandle: z
    .string()
    .regex(/^[A-Za-z0-9_]{1,15}$/)
    .nullable(),
  dlogosSlug: DlogosSlugSchema,
});

const MomentSchema = z.object({
  atSec: z.number().int().nonnegative(),
  label: prose,
  quote: shortQuote.nullable(),
});

const AppearanceSchema = z.object({
  id: z.string().min(1),
  show: ShowRefSchema,
  title: z.string().min(1),
  date: isoDate,
  durationSec: z.number().int().positive(),
  url: httpsUrl,
  youtubeId: youtubeId.nullable(),
  takeaways: z.array(prose).length(3),
  moments: z.array(MomentSchema).max(2),
  source: SourceSchema,
});

const ClipSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  youtubeId,
  showName: z.string().min(1),
  date: isoDate,
  durationSec: z.number().int().positive(),
  startSec: z.number().int().nonnegative(),
  source: SourceSchema,
});

export const BRIEF_KINDS = ["news", "paper", "book", "podcast", "talk"] as const;

const BriefItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(BRIEF_KINDS),
  title: prose,
  summary: prose,
  whyItMatters: prose,
  date: isoDate,
  publisher: z.string().min(1),
  url: httpsUrl,
});

const CauseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  org: z.object({
    name: z.string().min(1),
    url: httpsUrl,
    logoUrl: httpsUrl.nullable(),
    everyOrgSlug: z.string().min(1).nullable(),
  }),
  why: z.object({ context: prose, quote: shortQuote.nullable(), source: SourceSchema }),
  giving: z
    .array(
      z.object({
        label: prose,
        amountUsd: z.number().positive().nullable(),
        year: z.number().int().min(1990).max(2030).nullable(),
        source: SourceSchema,
      }),
    )
    .min(1),
  initiatives: z.array(z.string().min(1)).max(4),
});

function duplicates(ids: string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) dupes.add(id);
    seen.add(id);
  }
  return [...dupes];
}

export const ResearchDossierSchema = z
  .object({
    key: SpeakerKeySchema,
    researchedAt: isoDate,
    identity: IdentitySchema,
    appearances: z.array(AppearanceSchema).min(6).max(10),
    clips: z.array(ClipSchema).min(3).max(6),
    briefing: z.object({
      synthesis: z.array(prose).length(3),
      items: z.array(BriefItemSchema).min(12).max(20),
    }),
    causes: z.array(CauseSchema).min(2).max(3),
  })
  .superRefine((d, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    const moments = d.appearances.reduce((n, a) => n + a.moments.length, 0);
    if (moments < 4) issue("at least 4 timestamped moments across the appearances");
    d.appearances.forEach((a, i) => {
      if (i > 0 && a.date > d.appearances[i - 1].date) issue(`appearances must be newest first (${a.id})`);
      if (a.date > d.researchedAt) issue(`${a.id}: dated after the research date`);
      for (const m of a.moments) if (m.atSec >= a.durationSec) issue(`${a.id}: a moment past the episode's end`);
    });
    for (const item of d.briefing.items) if (item.date > d.researchedAt) issue(`${item.id}: dated after the research date`);
    for (const clip of d.clips) if (clip.date > d.researchedAt) issue(`${clip.id}: dated after the research date`);
    const ids = [...d.appearances, ...d.clips, ...d.briefing.items, ...d.causes].map((x) => x.id);
    for (const id of duplicates(ids)) issue(`duplicate id ${id}`);
  });

export type ResearchDossier = z.infer<typeof ResearchDossierSchema>;
export type ResearchDossierInput = z.input<typeof ResearchDossierSchema>;
export type Appearance = ResearchDossier["appearances"][number];
export type Moment = Appearance["moments"][number];
export type Clip = ResearchDossier["clips"][number];
export type Briefing = ResearchDossier["briefing"];
export type BriefItem = Briefing["items"][number];
export type BriefKind = (typeof BRIEF_KINDS)[number];
export type Cause = ResearchDossier["causes"][number];

export const LIVE_KINDS = ["vote", "pledge", "question", "share", "follow"] as const;
export type LiveKind = (typeof LIVE_KINDS)[number];

export const MockLayerSchema = z.object({
  fanCount: z.number().int().positive(),
  requested: z
    .array(
      z.object({
        id: z.string().min(1),
        show: ShowRefSchema,
        votes: z.number().int().positive(),
        weekly: z.array(z.number().int().nonnegative()).length(8),
        backerIds: z.array(z.string().min(1)).max(3),
      }),
    )
    .min(5)
    .max(10),
  topics: z
    .array(
      z.object({
        id: z.string().min(1),
        kind: z.enum(["question", "theme"]),
        text: prose,
        upvotes: z.number().int().nonnegative(),
        showId: z.string().min(1).nullable(),
      }),
    )
    .min(6)
    .max(10),
  campaigns: z
    .array(
      z.object({
        id: z.string().min(1),
        // Only the first two causes: every dossier has at least two.
        causeIndex: z.number().int().min(0).max(1),
        showId: z.string().min(1),
        pledgedUsd: z.number().int().positive(),
        goalUsd: z.number().int().positive(),
        backers: z.number().int().positive(),
      }),
    )
    .min(2)
    .max(6),
  fans: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        votes: z.number().int().positive(),
        recruited: z.number().int().nonnegative(),
        questions: z.number().int().nonnegative(),
        pledgedUsd: z.number().int().nonnegative(),
        firstBackedAt: isoDate,
      }),
    )
    .min(9)
    .max(12),
  live: z
    .array(
      z.object({
        id: z.string().min(1),
        kind: z.enum(LIVE_KINDS),
        fanId: z.string().min(1),
        showId: z.string().min(1).nullable(),
        amountUsd: z.number().int().positive().nullable(),
        text: prose.nullable(),
        minutesAgo: z.number().int().nonnegative(),
      }),
    )
    .min(12)
    .max(24),
  // Mock dLogos share counts for the real clips, by position, highest first.
  clipShares: z.array(z.number().int().nonnegative()).length(6),
});

export type MockLayer = z.infer<typeof MockLayerSchema>;
export type MockLayerInput = z.input<typeof MockLayerSchema>;
export type RequestedShow = MockLayer["requested"][number];
export type Topic = MockLayer["topics"][number];
export type Campaign = MockLayer["campaigns"][number];
export type Fan = MockLayer["fans"][number];
export type LiveEvent = MockLayer["live"][number];
```

- [ ] **Step 6: Run the test to see it pass**

Same command as Step 4. Expected: `Tests: 15 passed`.

- [ ] **Step 7: Write the research validator script**

Create `scripts/prototypes/validate-speaker-research.ts`:

```ts
/**
 * Validates one speaker endgame research file against the schema, for the research agents
 * (docs/superpowers/plans/2026-10-06-speaker-endgame-prototype.md, Task 2).
 * Usage: npx tsx scripts/prototypes/validate-speaker-research.ts <path-to-json>
 * Prints "OK: <path>" and exits 0, or one line per issue and exits 1.
 */
import { readFileSync } from "node:fs";
import { ResearchDossierSchema } from "../../app/(app)/prototypes/speakers/_lib/schema";

const file = process.argv[2];
if (!file) {
  console.log("usage: validate-speaker-research.ts <path-to-json>");
  process.exit(2);
}

const result = ResearchDossierSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
if (result.success) {
  console.log(`OK: ${file}`);
  process.exit(0);
}
for (const issue of result.error.issues) console.log(`${issue.path.join(".") || "(root)"}: ${issue.message}`);
process.exit(1);
```

- [ ] **Step 8: Prove the validator reports issues**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && echo '{}' > /private/tmp/claude-501/-Users-ankit-code-dLogos/e7148e6d-2605-46af-a55c-212fdc5960ce/scratchpad/empty.json && npx tsx scripts/prototypes/validate-speaker-research.ts /private/tmp/claude-501/-Users-ankit-code-dLogos/e7148e6d-2605-46af-a55c-212fdc5960ce/scratchpad/empty.json; echo "exit=$?"
```

Expected: lines such as `key: Required`, `identity: Required`, then `exit=1`.

- [ ] **Step 9: Checkpoint**

No commit (Ankit's rule). The schema tests pass and the validator works; Task 2 can start.

---

### Task 2: Dispatch the research agents (runs in the background)

**Files:**
- Create (by the agents): `_data/research/hassabis.json`, `_data/research/mamdani.json`, `_data/research/lebron.json`, `_data/research/musk.json`

**Interfaces:**
- Consumes: `ResearchDossierSchema` (Task 1) through the validator script.
- Produces: four research files that pass the validator. Task 7 waits for them; Tasks 3 to 6 do not.

- [ ] **Step 1: Dispatch four agents in one message, in the background**

Four `Agent` calls in a single message, `subagent_type: "general-purpose"`, `run_in_background: true`, description "Research <name> dossier". Each prompt is the brief below with the placeholders replaced from this table:

| `{KEY}` | `{NAME}` | `{FIRST}` | `{HANDLE}` | `{PORTRAIT}` | `{PROD}` | `{STAGING}` | Note |
|---|---|---|---|---|---|---|---|
| hassabis | Demis Hassabis | Demis | demishassabis | `https://pbs.twimg.com/profile_images/1990472620614053888/xrAu0wQL.jpg` | demis-hassabis-53f7d8 | demis-hassabis-c089dd | Papers count: AlphaFold and DeepMind papers he co-authored. |
| mamdani | Zohran Mamdani | Zohran | zohrankmamdani | `https://pbs.twimg.com/profile_images/1938972577415733249/Oy7_tlj3.jpg` | zohran-kwame-mamdani-1c4604 | zohran-kwame-mamdani-e11082 | Verify his current office as of 2026-10-06. Policy programs he funded or passed count as cause involvement. |
| lebron | LeBron James | LeBron | kingjames | `https://pbs.twimg.com/profile_images/1904731639910965248/6bcSSJnG.jpg` | lebron-james-16853e | lebron-james-a98170 | His own show (Mind the Game) is not a guest appearance. |
| musk | Elon Musk | Elon | elonmusk | `https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/speaker-profile-images/elonmusk.webp` | elon-musk-b8f012 | elon-musk-bd8ff6 | X Spaces and earnings calls are not podcast guest appearances. |

The brief (verbatim, placeholders replaced):

````text
You are researching ONE public figure for a dLogos product prototype: the "endgame" speaker page shown to investors. Everything you write must be REAL and VERIFIABLE: a reviewer will open your sources. Accuracy beats completeness. Never invent an episode, a date, a quote, a figure or a URL.

Speaker: {NAME} (X: @{HANDLE}). Today is 2026-10-06. Note: {NOTE}

Write ONE JSON file to:
/Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame/app/(app)/prototypes/speakers/_data/research/{KEY}.json

Then validate it, and fix every reported issue until it prints "OK":
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx tsx scripts/prototypes/validate-speaker-research.ts "app/(app)/prototypes/speakers/_data/research/{KEY}.json"

The schema is app/(app)/prototypes/speakers/_lib/schema.ts (ResearchDossierSchema). Read it first. Do not edit any file except your JSON.

Fixed fields, copy exactly:
- key: "{KEY}"
- researchedAt: "2026-10-06"
- identity.name: "{NAME}", identity.firstName: "{FIRST}", identity.xHandle: "{HANDLE}"
- identity.portraitUrl: "{PORTRAIT}"
- identity.dlogosSlug: { "prod": "{PROD}", "staging": "{STAGING}" }

What to research:

1. identity.role: one or two short sentences, in our words, with their CURRENT role as of 2026-10-06 and their single most notable distinction (shape: "Co-founder and CEO of Google DeepMind. Nobel laureate in Chemistry, 2024."). Verify the current role. identity.domains: 1 to 3 short chips (e.g. "Research", "AI"). identity.sameAs: https URLs of their Wikipedia page, X profile and official site, only ones that exist. identity.awards: major awards with the year, e.g. "Nobel Prize in Chemistry (2024)"; [] if none.

2. appearances: their 10 most recent PODCAST GUEST appearances before 2026-10-06, newest first. A guest appearance means they are interviewed on someone else's podcast: not their own show, not TV news, not a speech or panel. For each:
   - show: { name, artworkUrl }. artworkUrl is the iTunes Search API "artworkUrl600" for the show: https://itunes.apple.com/search?term=<show name>&entity=podcast&limit=5 (pick the exact collection name).
   - title: the episode's real title, verbatim.
   - date: the release date, YYYY-MM-DD.
   - durationSec: the episode length in seconds, from the episode page (Apple Podcasts, Spotify, YouTube or the show's site).
   - url: the YouTube watch URL if the episode is on YouTube, else the episode page.
   - youtubeId: the 11-character video id, or null. VERIFY every id: https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=<id>&format=json must answer 200 with a title matching the episode.
   - takeaways: exactly 3, in our own words, one sentence each, at most 30 words, concrete (a claim, a number, a decision, a prediction they made). Base them on the episode description, show notes, chapter titles, transcript excerpts or press coverage of the episode. Never copy sentences.
   - moments: 0 to 2, ONLY at a timestamp the show itself published (YouTube chapters in the description, or show-notes timestamps). atSec is that timestamp in seconds; label is our words, at most 12 words, what happens there; quote is a verbatim line by the speaker at that point, at most 15 words, ONLY if a transcript or coverage you opened shows it, else null. The whole file needs at least 4 moments.
   - source: { url, publisher } of the page you used for the takeaways.
   If you cannot verify 10, include the verified ones (at least 6) and say so in your final report.

3. clips: 3 to 6 real short clips or highlights of the speaker from recent appearances, on YouTube (official show or channel uploads preferred), each verified through oEmbed: { id, title (verbatim), youtubeId, showName, date, durationSec, startSec (0 unless the clip is a timestamp into a long video), source: { url, publisher } }. Order them most watched first.

4. briefing, the intelligence feed: 12 to 20 items from roughly the last six months (prefer the last 90 days), the newest information about them.
   - kind: "news" | "paper" | "book" | "podcast" | "talk". Papers: research they authored or co-authored. Books: books by or about them, with the publisher or a retailer page. Podcasts: notable episodes about or by them that are not in the appearances list. Talks: keynotes, lectures, testimony.
   - title: our headline, at most 12 words. summary: one sentence, at most 30 words. whyItMatters: one sentence, at most 25 words. All in our words.
   - date (YYYY-MM-DD), publisher (the outlet or journal), url (the page you read).
   - synthesis: exactly 3 lines, one sentence each, at most 22 words: the three most important recent developments.

5. causes: 2 to 3 causes they publicly support, each with documented involvement:
   - id (kebab-case) and name (the cause in a few words, e.g. "Public education in Akron").
   - org: { name, url (official https site), logoUrl (a stable https image of the org's logo, for example on upload.wikimedia.org or the org's own site, that you confirmed loads; null if none), everyOrgSlug (the slug if the org has a page at https://www.every.org/<slug>, else null) }.
   - why: { context (our words, at most 35 words, why this cause matters to them), quote (a verbatim line by them about it, at most 15 words, or null), source: { url, publisher } }.
   - giving: 1 to 3 facts: { label (our words, e.g. "Pledged to fund the school's operations"), amountUsd (US dollars if publicly reported, else null), year (or null), source: { url, publisher } }.
   - initiatives: up to 4 named programs (e.g. "I Promise School"), [] if none.
   For a politician, documented public actions for the cause count as involvement (a program funded in a budget, a bill passed), with amounts where reported.

Rules for OUR prose (role, takeaways, moment labels, briefing title, summary, whyItMatters and synthesis, cause context, giving labels): no em dashes or en dashes, no exclamation marks, no hype adjectives (amazing, incredible, groundbreaking, revolutionary, game-changing, stunning), no filler adverbs (simply, just, really), figures with units. Real titles (episodes, clips) stay verbatim even when they contain dashes.
All URLs https. All ids kebab-case and unique in the file. Every date YYYY-MM-DD and not after 2026-10-06.

Final report (your last message): the file path, the counts (appearances, moments, clips, briefing items, causes), and a list of every item you are less than sure about, so the reviewer checks those first.
````

- [ ] **Step 2: Move on**

The agents run for tens of minutes. Continue with Tasks 3 to 6; they do not need the research. Task 7 starts when all four agents have reported.

---

### Task 3: Pure helpers: sections, stream profile, formatting, orbit

**Files:**
- Create: `_lib/sections.ts`, `_lib/stream.ts`, `_lib/format.ts`, `_lib/orbit.ts`
- Test: `_lib/__tests__/helpers.test.ts`

**Interfaces:**
- Consumes: `ShowRef` (Task 1).
- Produces:
  - `SECTIONS` (readonly `{ id, nav }[]`), `type SectionId`.
  - `STREAM_PROFILES`, `type StreamProfile = "off" | "normal" | "slow"`, `parseStreamProfile(raw: string | string[] | undefined): StreamProfile`, `BASE_DELAY_MS: Record<SectionId, number>`, `SLOW_FACTOR = 2.5`, `sectionDelayMs(section: SectionId, profile: StreamProfile): number`.
  - `formatDate(iso)`, `formatInt(n)`, `formatDuration(sec)`, `formatClock(sec)`, `formatUsd(n)`, `formatUsdCompact(n)`, `relativeMinutes(m)`, `numberWord(n)`, `plural(n, one, many)`, `capitalize(s)`, `youtubeWatchUrl(id, startSec?)`, `youtubeThumbUrl(id)`, `isoDuration(sec)`, all returning `string`.
  - `ORBIT_RINGS = [0.5, 0.385, 0.27]`, `type OrbitRider = { key: string; show: ShowRef; ring: number; left: string; top: string; delayMs: number }`, `orbitRiders(shows: ShowRef[], max?: number): OrbitRider[]`.

- [ ] **Step 1: Write the failing test**

Create `app/(app)/prototypes/speakers/_lib/__tests__/helpers.test.ts`:

```ts
import { SECTIONS } from "../sections";
import { BASE_DELAY_MS, SLOW_FACTOR, parseStreamProfile, sectionDelayMs } from "../stream";
import {
  capitalize,
  formatClock,
  formatDate,
  formatDuration,
  formatInt,
  formatUsd,
  formatUsdCompact,
  isoDuration,
  numberWord,
  plural,
  relativeMinutes,
  youtubeThumbUrl,
  youtubeWatchUrl,
} from "../format";
import { ORBIT_RINGS, orbitRiders } from "../orbit";

describe("sections", () => {
  it("lists the seven sections in page order", () => {
    expect(SECTIONS.map((s) => s.id)).toEqual(["conversations", "intelligence", "requested", "topics", "causes", "fans", "live"]);
  });
});

describe("stream profile", () => {
  it("parses ?stream= and defaults to normal", () => {
    expect(parseStreamProfile(undefined)).toBe("normal");
    expect(parseStreamProfile("slow")).toBe("slow");
    expect(parseStreamProfile(["off", "slow"])).toBe("off");
    expect(parseStreamProfile("fast")).toBe("normal");
  });

  it("lands the briefing last, scales for slow, waits for nothing when off", () => {
    const normal = SECTIONS.map((s) => sectionDelayMs(s.id, "normal"));
    expect(Math.max(...normal)).toBe(sectionDelayMs("intelligence", "normal"));
    expect(sectionDelayMs("fans", "slow")).toBe(Math.round(BASE_DELAY_MS.fans * SLOW_FACTOR));
    expect(SECTIONS.every((s) => sectionDelayMs(s.id, "off") === 0)).toBe(true);
  });
});

describe("format", () => {
  it("formats dates in UTC", () => {
    expect(formatDate("2026-09-12")).toBe("Sep 12, 2026");
    expect(formatDate("2026-01-01")).toBe("Jan 1, 2026");
  });

  it("formats durations", () => {
    expect(formatDuration(20)).toBe("1 min");
    expect(formatDuration(3000)).toBe("50 min");
    expect(formatDuration(7200)).toBe("2 h");
    expect(formatDuration(7170)).toBe("2 h");
    expect(formatDuration(8040)).toBe("2 h 14 min");
  });

  it("formats clock positions", () => {
    expect(formatClock(42)).toBe("0:42");
    expect(formatClock(845)).toBe("14:05");
    expect(formatClock(3735)).toBe("1:02:15");
  });

  it("formats money", () => {
    expect(formatUsd(999)).toBe("$999");
    expect(formatUsd(48250)).toBe("$48,250");
    expect(formatUsd(1_240_000)).toBe("$1.2M");
    expect(formatUsd(2_000_000)).toBe("$2M");
    expect(formatUsd(100_000_000)).toBe("$100M");
    expect(formatUsd(7_400_000_000)).toBe("$7.4B");
    expect(formatUsdCompact(9_999)).toBe("$9,999");
    expect(formatUsdCompact(96_300)).toBe("$96K");
    expect(formatUsdCompact(412_600)).toBe("$413K");
    expect(formatUsdCompact(1_500_000)).toBe("$1.5M");
  });

  it("formats counts, number words and relative minutes", () => {
    expect(formatInt(30560)).toBe("30,560");
    expect(numberWord(7)).toBe("seven");
    expect(numberWord(12)).toBe("12");
    expect(plural(1, "show", "shows")).toBe("1 show");
    expect(plural(1200, "show", "shows")).toBe("1,200 shows");
    expect(capitalize("ten")).toBe("Ten");
    expect(relativeMinutes(0)).toBe("just now");
    expect(relativeMinutes(4)).toBe("4 min ago");
    expect(relativeMinutes(150)).toBe("2 h ago");
    expect(relativeMinutes(4000)).toBe("2 d ago");
  });

  it("builds YouTube URLs and ISO durations", () => {
    expect(youtubeWatchUrl("abcdefghijk")).toBe("https://www.youtube.com/watch?v=abcdefghijk");
    expect(youtubeWatchUrl("abcdefghijk", 95)).toBe("https://www.youtube.com/watch?v=abcdefghijk&t=95s");
    expect(youtubeThumbUrl("abcdefghijk")).toBe("https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg");
    expect(isoDuration(4335)).toBe("PT1H12M15S");
    expect(isoDuration(60)).toBe("PT1M");
    expect(isoDuration(0)).toBe("PT0S");
  });
});

describe("orbit", () => {
  // Ten entries, nine distinct names.
  const shows = Array.from({ length: 10 }, (_, i) => ({ name: `Show ${i % 9}`, artworkUrl: `https://example.com/${i}.jpg` }));

  it("places at most eight distinct shows", () => {
    const riders = orbitRiders(shows);
    expect(riders).toHaveLength(8);
    expect(new Set(riders.map((r) => r.show.name)).size).toBe(8);
  });

  it("keeps every plate inside the plane and staggers their arrival", () => {
    const riders = orbitRiders(shows);
    for (const r of riders) {
      for (const v of [parseFloat(r.left), parseFloat(r.top)]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
      }
      expect(r.ring).toBeLessThan(ORBIT_RINGS.length);
    }
    expect(riders.every((r, i) => i === 0 || r.delayMs > riders[i - 1].delayMs)).toBe(true);
  });

  it("fills the outer ring first", () => {
    expect(orbitRiders(shows.slice(0, 3)).map((r) => r.ring)).toEqual([0, 1, 0]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_lib/__tests__/helpers' 2>&1 | tail -6
```

Expected: FAIL, `Cannot find module '../sections'`.

- [ ] **Step 3: Write `_lib/sections.ts`**

```ts
/**
 * The one registry of the page's sections (spec §3): id (= DOM id = anchor = the
 * `_components/sections/Slots.tsx` key) and nav label, in page order.
 */
export const SECTIONS = [
  { id: "conversations", nav: "Conversations" },
  { id: "intelligence", nav: "Intelligence" },
  { id: "requested", nav: "Requested" },
  { id: "topics", nav: "Topics" },
  { id: "causes", nav: "Causes" },
  { id: "fans", nav: "Fans" },
  { id: "live", nav: "Live" },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];
```

- [ ] **Step 4: Write `_lib/stream.ts`**

```ts
import type { SectionId } from "./sections";

/**
 * `?stream=` (spec §5): how long each section's loader waits, so the streaming is visible in a
 * demo. "slow" stretches it for the room; "off" renders everything in one pass.
 */
export const STREAM_PROFILES = ["off", "normal", "slow"] as const;
export type StreamProfile = (typeof STREAM_PROFILES)[number];

export function parseStreamProfile(raw: string | string[] | undefined): StreamProfile {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "off" || value === "slow" ? value : "normal";
}

/** Sections land out of page order on purpose; the briefing lands last (the agent at work). */
export const BASE_DELAY_MS: Record<SectionId, number> = {
  conversations: 320,
  requested: 560,
  topics: 760,
  causes: 980,
  fans: 1180,
  live: 1380,
  intelligence: 2200,
};

export const SLOW_FACTOR = 2.5;

export function sectionDelayMs(section: SectionId, profile: StreamProfile): number {
  if (profile === "off") return 0;
  const base = BASE_DELAY_MS[section];
  return profile === "slow" ? Math.round(base * SLOW_FACTOR) : base;
}
```

- [ ] **Step 5: Write `_lib/format.ts`**

```ts
const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const INT = new Intl.NumberFormat("en-US");
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** "2026-09-12" → "Sep 12, 2026". UTC, so the server and every browser print the same text. */
export function formatDate(iso: string): string {
  return DAY.format(new Date(`${iso}T00:00:00Z`));
}

export function formatInt(n: number): string {
  return INT.format(n);
}

/** 3000 → "50 min"; 8040 → "2 h 14 min"; 7200 → "2 h". Rounded to the minute, never "0 min". */
export function formatDuration(sec: number): string {
  const total = Math.max(1, Math.round(sec / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** 3735 → "1:02:15"; 845 → "14:05"; 42 → "0:42". */
export function formatClock(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

function oneDecimal(v: number): string {
  return v >= 100 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, "");
}

/** Under a million in full ("$48,250"); above it short ("$1.2M", "$100M", "$7.4B"). */
export function formatUsd(n: number): string {
  if (n >= 1_000_000_000) return `$${oneDecimal(n / 1_000_000_000)}B`;
  if (n >= 1_000_000) return `$${oneDecimal(n / 1_000_000)}M`;
  return `$${INT.format(Math.round(n))}`;
}

/** The hero triad's money, short enough for a 390px column: "$96K", "$413K"; under $10,000 in full. */
export function formatUsdCompact(n: number): string {
  if (n >= 1_000_000 || n < 10_000) return formatUsd(n);
  return `$${Math.round(n / 1000)}K`;
}

/** 0 → "just now"; 4 → "4 min ago"; 150 → "2 h ago"; 4000 → "2 d ago". */
export function relativeMinutes(minutes: number): string {
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** 7 → "seven" up to ten; digits after. */
export function numberWord(n: number): string {
  return WORDS[n] ?? formatInt(n);
}

/** 1 → "1 show"; 1200 → "1,200 shows". */
export function plural(n: number, one: string, many: string): string {
  return `${formatInt(n)} ${n === 1 ? one : many}`;
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function youtubeWatchUrl(id: string, startSec = 0): string {
  return `https://www.youtube.com/watch?v=${id}${startSec > 0 ? `&t=${startSec}s` : ""}`;
}

/** hqdefault exists for every public video (maxresdefault does not); `object-fit: cover` crops its letterbox. */
export function youtubeThumbUrl(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/** 4335 → "PT1H12M15S", for JSON-LD. */
export function isoDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const parts = `${h ? `${h}H` : ""}${m ? `${m}M` : ""}${s ? `${s}S` : ""}`;
  return `PT${parts || "0S"}`;
}
```

- [ ] **Step 6: Write `_lib/orbit.ts`**

```ts
import type { ShowRef } from "./schema";

/** Ring radii as a fraction of the orbit plane's side: outer, middle, inner. */
export const ORBIT_RINGS = [0.5, 0.385, 0.27] as const;

// Round-robin with the outer ring heaviest; per-ring phases so plates on different rings never line up.
const RING_OF = [0, 1, 0, 2, 1, 0, 2, 1] as const;
const RING_PHASE = [0.35, 1.45, 2.65] as const;

export type OrbitRider = { key: string; show: ShowRef; ring: number; left: string; top: string; delayMs: number };

/**
 * Up to `max` distinct shows placed on the hero's three rings, evenly spaced per ring, as
 * percentages of the orbit plane. Pure, so the server draws the orbit and tests can pin it.
 */
export function orbitRiders(shows: ShowRef[], max = 8): OrbitRider[] {
  const distinct: ShowRef[] = [];
  for (const show of shows) if (!distinct.some((d) => d.name === show.name)) distinct.push(show);
  const picked = distinct.slice(0, max);

  const perRing = [0, 0, 0];
  const placed = picked.map((show, i) => {
    const ring = RING_OF[i];
    const slot = perRing[ring];
    perRing[ring] += 1;
    return { show, ring, slot };
  });

  return placed.map(({ show, ring, slot }, i) => {
    const angle = RING_PHASE[ring] + (2 * Math.PI * slot) / perRing[ring];
    const r = ORBIT_RINGS[ring] * 100;
    return {
      key: `${ring}-${slot}-${show.name}`,
      show,
      ring,
      left: `${(50 + r * Math.cos(angle)).toFixed(2)}%`,
      top: `${(50 + r * Math.sin(angle)).toFixed(2)}%`,
      // After the rings have drawn in (about 0.9 s), one plate every 140 ms.
      delayMs: 900 + i * 140,
    };
  });
}
```

- [ ] **Step 7: Run the test to see it pass**

Same command as Step 2. Expected: `Tests: 12 passed`.

- [ ] **Step 8: Checkpoint**

No commit. Helpers pinned.

---

### Task 4: Derivations and the integrity check

**Files:**
- Create: `_lib/derive.ts`, `_lib/integrity.ts`
- Test: `_lib/__tests__/derive.test.ts`

**Interfaces:**
- Consumes: the schema types (Task 1), fixtures (Task 1).
- Produces:
  - `totalVotes(mock): number`, `raisedUsd(mock): number`
  - `rankShows(shows: RequestedShow[]): RequestedShow[]`, `rankTopics(topics: Topic[]): Topic[]`, `rankFans(fans: Fan[]): Fan[]`
  - `FAN_STATUSES`, `type FanStatus`, `fanStatuses(fans: Fan[]): Map<string, FanStatus[]>`
  - `type Triad`, `deriveTriad(research, mock): Triad`
  - `sparklinePoints(series: number[], width: number, height: number): string`
  - `type CauseFunding = { campaigns: Campaign[]; raisedUsd: number; goalUsd: number; backers: number }`, `fundingForCause(campaigns: Campaign[], causeIndex: number): CauseFunding`
  - `sourceCount(research): number`
  - `type TopMoment = { appearance: Appearance; moment: Moment }`, `topMoments(appearances: Appearance[], limit?: number): TopMoment[]`
  - `type RankedClip = { clip: Clip; shares: number }`, `rankClips(clips: Clip[], shares: number[]): RankedClip[]`
  - `type LiveLine = { id: string; kind: LiveKind; fan: string; show: string | null; amountUsd: number | null; text: string | null; minutesAgo: number }`, `liveLines(mock): LiveLine[]`
  - `type LastHour = { total: number; votes: number; pledges: number; questions: number; pledgedUsd: number }`, `lastHour(mock): LastHour`
  - `mockIntegrityIssues(research: ResearchDossier, mock: MockLayer): string[]`

- [ ] **Step 1: Write the failing test**

Create `app/(app)/prototypes/speakers/_lib/__tests__/derive.test.ts`:

```ts
import { MockLayerSchema, ResearchDossierSchema } from "../schema";
import {
  deriveTriad,
  fanStatuses,
  fundingForCause,
  lastHour,
  liveLines,
  raisedUsd,
  rankClips,
  rankFans,
  rankShows,
  rankTopics,
  sourceCount,
  sparklinePoints,
  topMoments,
  totalVotes,
} from "../derive";
import { mockIntegrityIssues } from "../integrity";
import { makeMock, makeResearch } from "./fixtures";

const research = () => ResearchDossierSchema.parse(makeResearch());
const mock = () => MockLayerSchema.parse(makeMock());

describe("derive", () => {
  it("totals votes and money", () => {
    expect(totalVotes(mock())).toBe(1500);
    expect(raisedUsd(mock())).toBe(700);
  });

  it("ranks shows by votes with a stable tie-break", () => {
    const m = mock();
    m.requested[4].votes = 500;
    expect(rankShows(m.requested).map((s) => s.id).slice(0, 2)).toEqual(["s0", "s4"]);
  });

  it("ranks topics by upvotes", () => {
    expect(rankTopics(mock().topics)[0].id).toBe("q0");
  });

  it("ranks fans by voters brought, then votes, then the earliest backer", () => {
    const fans = mock().fans;
    fans[1].recruited = 90;
    expect(rankFans(fans).map((f) => f.id).slice(0, 2)).toEqual(["f1", "f0"]);
  });

  it("computes statuses from the numbers", () => {
    const statuses = fanStatuses(mock().fans);
    expect(statuses.get("f0")).toEqual(["Most voters brought", "Earliest backer"]);
    expect(statuses.get("f2")).toEqual(["Most questions"]);
    expect(statuses.get("f3")).toEqual(["Top pledger"]);
    expect(statuses.get("f5")).toEqual([]);
  });

  it("builds the triad from the dossier and the mock layer", () => {
    expect(deriveTriad(research(), mock())).toEqual({
      conversations: { count: 6, latestShow: "Show 0", latestDate: "2026-09-01" },
      requested: { shows: 5, votes: 1500, topShow: "Show 0" },
      causes: { count: 2, raisedUsd: 700, campaigns: 2 },
    });
  });

  it("draws a sparkline inside its box", () => {
    const points = sparklinePoints([0, 5, 10], 100, 30)
      .split(" ")
      .map((p) => p.split(",").map(Number));
    expect(points).toEqual([
      [2, 28],
      [50, 15],
      [98, 2],
    ]);
  });

  it("sums the campaigns behind each cause", () => {
    expect(fundingForCause(mock().campaigns, 0)).toMatchObject({ raisedUsd: 400, goalUsd: 1000, backers: 12 });
    expect(fundingForCause(mock().campaigns, 1).campaigns.map((c) => c.id)).toEqual(["c1"]);
    expect(fundingForCause(mock().campaigns, 2).campaigns).toEqual([]);
  });

  it("counts distinct sources", () => {
    expect(sourceCount(research())).toBe(25);
  });

  it("puts quoted moments first and caps the list", () => {
    const appearances = research().appearances;
    expect(topMoments(appearances).map((m) => m.appearance.id)).toEqual(["ep-0", "ep-1", "ep-2", "ep-3"]);
    expect(topMoments(appearances, 2).map((m) => m.appearance.id)).toEqual(["ep-0", "ep-1"]);
  });

  it("ranks clips by their share counts", () => {
    const ranked = rankClips(research().clips, [10, 30, 20]);
    expect(ranked.map((r) => r.clip.id)).toEqual(["clip-1", "clip-2", "clip-0"]);
    expect(ranked.map((r) => r.shares)).toEqual([30, 20, 10]);
  });

  it("resolves the live feed's names", () => {
    expect(liveLines(mock())[0]).toEqual({ id: "e0", kind: "vote", fan: "Fan 0", show: "Show 0", amountUsd: null, text: null, minutesAgo: 0 });
  });

  it("summarises the last hour", () => {
    expect(lastHour(mock())).toEqual({ total: 9, votes: 3, pledges: 2, questions: 2, pledgedUsd: 100 });
  });
});

describe("mockIntegrityIssues", () => {
  it("passes the fixtures", () => {
    expect(mockIntegrityIssues(research(), mock())).toEqual([]);
  });

  it("catches a series larger than its votes", () => {
    const m = mock();
    m.requested[4].weekly = [50, 50, 50, 50, 50, 50, 50, 50];
    expect(mockIntegrityIssues(research(), m)).toContain("s4: its 8-week series (400) exceeds its votes (100)");
  });

  it("catches references to unknown fans and shows", () => {
    const m = mock();
    m.requested[0].backerIds = ["nobody"];
    m.live[0].showId = "s99";
    const issues = mockIntegrityIssues(research(), m);
    expect(issues).toContain("s0: unknown backer nobody");
    expect(issues).toContain("e0: unknown show s99");
  });

  it("catches impossible fan arithmetic", () => {
    const m = mock();
    m.fanCount = 5000;
    expect(mockIntegrityIssues(research(), m)).toContain("every fan casts at least one vote, so 5000 fans cannot cast only 1500 votes");
  });

  it("catches a tied status", () => {
    const m = mock();
    m.fans[4].questions = 9;
    expect(mockIntegrityIssues(research(), m)).toContain('exactly one fan should hold "Most questions"');
  });

  it("catches a feed that is not newest first", () => {
    const m = mock();
    m.live[0].minutesAgo = 5;
    m.live[1].minutesAgo = 0;
    expect(mockIntegrityIssues(research(), m)).toContain("e1: the feed must be newest first");
  });

  it("catches a pledge at or over its goal", () => {
    const m = mock();
    m.campaigns[0].pledgedUsd = 1000;
    expect(mockIntegrityIssues(research(), m)).toContain("c0: pledged must stay under the goal");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_lib/__tests__/derive' 2>&1 | tail -6
```

Expected: FAIL, `Cannot find module '../derive'`.

- [ ] **Step 3: Write `_lib/derive.ts`**

```ts
import type {
  Appearance,
  Campaign,
  Clip,
  Fan,
  LiveKind,
  MockLayer,
  Moment,
  RequestedShow,
  ResearchDossier,
  Topic,
} from "./schema";

/** Every figure the page states about the mock layer is computed here, never typed (spec §6). */

export function totalVotes(mock: MockLayer): number {
  return mock.requested.reduce((n, show) => n + show.votes, 0);
}

export function raisedUsd(mock: MockLayer): number {
  return mock.campaigns.reduce((n, c) => n + c.pledgedUsd, 0);
}

const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);

/** Shows by votes; ties by id, so the order never reshuffles between renders. */
export function rankShows(shows: RequestedShow[]): RequestedShow[] {
  return [...shows].sort((a, b) => b.votes - a.votes || byId(a, b));
}

export function rankTopics(topics: Topic[]): Topic[] {
  return [...topics].sort((a, b) => b.upvotes - a.upvotes || byId(a, b));
}

/** Fans by the voters they brought, then votes, then the earliest backer. */
export function rankFans(fans: Fan[]): Fan[] {
  return [...fans].sort(
    (a, b) =>
      b.recruited - a.recruited || b.votes - a.votes || a.firstBackedAt.localeCompare(b.firstBackedAt) || byId(a, b),
  );
}

export const FAN_STATUSES = ["Most voters brought", "Earliest backer", "Top pledger", "Most questions"] as const;
export type FanStatus = (typeof FAN_STATUSES)[number];

/** A status belongs to whoever holds the number (integrity.ts keeps each holder unique). */
export function fanStatuses(fans: Fan[]): Map<string, FanStatus[]> {
  const result = new Map<string, FanStatus[]>();
  if (fans.length === 0) return result;
  const maxRecruited = Math.max(...fans.map((f) => f.recruited));
  const maxPledged = Math.max(...fans.map((f) => f.pledgedUsd));
  const maxQuestions = Math.max(...fans.map((f) => f.questions));
  const earliest = fans.map((f) => f.firstBackedAt).sort()[0];
  for (const fan of fans) {
    const statuses: FanStatus[] = [];
    if (fan.recruited === maxRecruited) statuses.push("Most voters brought");
    if (fan.firstBackedAt === earliest) statuses.push("Earliest backer");
    if (maxPledged > 0 && fan.pledgedUsd === maxPledged) statuses.push("Top pledger");
    if (maxQuestions > 0 && fan.questions === maxQuestions) statuses.push("Most questions");
    result.set(fan.id, statuses);
  }
  return result;
}

export type Triad = {
  conversations: { count: number; latestShow: string; latestDate: string };
  requested: { shows: number; votes: number; topShow: string };
  causes: { count: number; raisedUsd: number; campaigns: number };
};

export function deriveTriad(research: ResearchDossier, mock: MockLayer): Triad {
  const latest = research.appearances[0];
  const top = rankShows(mock.requested)[0];
  return {
    conversations: { count: research.appearances.length, latestShow: latest.show.name, latestDate: latest.date },
    requested: { shows: mock.requested.length, votes: totalVotes(mock), topShow: top.show.name },
    causes: { count: research.causes.length, raisedUsd: raisedUsd(mock), campaigns: mock.campaigns.length },
  };
}

/** An 8-week series as SVG polyline points in a width × height box, inset 2px so the stroke never clips. */
export function sparklinePoints(series: number[], width: number, height: number): string {
  const max = Math.max(1, ...series);
  const step = series.length > 1 ? (width - 4) / (series.length - 1) : 0;
  return series
    .map((v, i) => `${(2 + i * step).toFixed(1)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`)
    .join(" ");
}

export type CauseFunding = { campaigns: Campaign[]; raisedUsd: number; goalUsd: number; backers: number };

export function fundingForCause(campaigns: Campaign[], causeIndex: number): CauseFunding {
  const mine = campaigns
    .filter((c) => c.causeIndex === causeIndex)
    .sort((a, b) => b.pledgedUsd - a.pledgedUsd || byId(a, b));
  return {
    campaigns: mine,
    raisedUsd: mine.reduce((n, c) => n + c.pledgedUsd, 0),
    goalUsd: mine.reduce((n, c) => n + c.goalUsd, 0),
    backers: mine.reduce((n, c) => n + c.backers, 0),
  };
}

/** Distinct source URLs behind the dossier: what the research agent read. */
export function sourceCount(research: ResearchDossier): number {
  const urls = new Set<string>();
  for (const a of research.appearances) urls.add(a.source.url);
  for (const c of research.clips) urls.add(c.source.url);
  for (const b of research.briefing.items) urls.add(b.url);
  for (const c of research.causes) {
    urls.add(c.why.source.url);
    for (const g of c.giving) urls.add(g.source.url);
  }
  return urls.size;
}

export type TopMoment = { appearance: Appearance; moment: Moment };

/** One moment per appearance (its first): quoted ones first, newest first within each, at most `limit`. */
export function topMoments(appearances: Appearance[], limit = 4): TopMoment[] {
  const firsts = appearances.flatMap((appearance) =>
    appearance.moments[0] ? [{ appearance, moment: appearance.moments[0] }] : [],
  );
  return [...firsts.filter((m) => m.moment.quote), ...firsts.filter((m) => !m.moment.quote)].slice(0, limit);
}

export type RankedClip = { clip: Clip; shares: number };

/** The real clips with their mock dLogos share counts (by position), most shared first. */
export function rankClips(clips: Clip[], shares: number[]): RankedClip[] {
  return clips
    .map((clip, i) => ({ clip, shares: shares[i] ?? 0 }))
    .sort((a, b) => b.shares - a.shares || byId(a.clip, b.clip));
}

export type LiveLine = {
  id: string;
  kind: LiveKind;
  fan: string;
  show: string | null;
  amountUsd: number | null;
  text: string | null;
  minutesAgo: number;
};

/** The live feed with names resolved, so the client island stays a dumb list. */
export function liveLines(mock: MockLayer): LiveLine[] {
  const fans = new Map(mock.fans.map((f) => [f.id, f.name]));
  const shows = new Map(mock.requested.map((s) => [s.id, s.show.name]));
  return mock.live.map((e) => ({
    id: e.id,
    kind: e.kind,
    fan: fans.get(e.fanId) ?? "A fan",
    show: e.showId ? (shows.get(e.showId) ?? null) : null,
    amountUsd: e.amountUsd,
    text: e.text,
    minutesAgo: e.minutesAgo,
  }));
}

export type LastHour = { total: number; votes: number; pledges: number; questions: number; pledgedUsd: number };

export function lastHour(mock: MockLayer): LastHour {
  const recent = mock.live.filter((e) => e.minutesAgo < 60);
  return {
    total: recent.length,
    votes: recent.filter((e) => e.kind === "vote").length,
    pledges: recent.filter((e) => e.kind === "pledge").length,
    questions: recent.filter((e) => e.kind === "question").length,
    pledgedUsd: recent.reduce((n, e) => n + (e.kind === "pledge" ? (e.amountUsd ?? 0) : 0), 0),
  };
}
```

- [ ] **Step 4: Write `_lib/integrity.ts`**

```ts
import { totalVotes } from "./derive";
import type { MockLayer, ResearchDossier } from "./schema";

function holders<T>(values: T[], best: T): number {
  return values.filter((v) => v === best).length;
}

/**
 * The mock layer's relationships, to itself and to the real dossier (spec §6). What can be
 * derived is derived in derive.ts; what cannot is asserted here. An empty list means sound.
 */
export function mockIntegrityIssues(research: ResearchDossier, mock: MockLayer): string[] {
  const issues: string[] = [];
  const showIds = new Set(mock.requested.map((s) => s.id));
  const fanIds = new Set(mock.fans.map((f) => f.id));
  const votes = totalVotes(mock);

  for (const show of mock.requested) {
    const weekly = show.weekly.reduce((n, v) => n + v, 0);
    if (weekly > show.votes) issues.push(`${show.id}: its 8-week series (${weekly}) exceeds its votes (${show.votes})`);
    for (const id of show.backerIds) if (!fanIds.has(id)) issues.push(`${show.id}: unknown backer ${id}`);
  }
  for (const topic of mock.topics) {
    if (topic.showId && !showIds.has(topic.showId)) issues.push(`${topic.id}: unknown show ${topic.showId}`);
  }
  for (const c of mock.campaigns) {
    if (c.causeIndex >= research.causes.length) issues.push(`${c.id}: no cause at index ${c.causeIndex}`);
    if (!showIds.has(c.showId)) issues.push(`${c.id}: unknown show ${c.showId}`);
    if (c.pledgedUsd >= c.goalUsd) issues.push(`${c.id}: pledged must stay under the goal`);
  }

  if (mock.fans.length > mock.fanCount) issues.push("more fans listed than the fan count");
  if (mock.fanCount > votes) {
    issues.push(`every fan casts at least one vote, so ${mock.fanCount} fans cannot cast only ${votes} votes`);
  }
  if (votes > mock.fanCount * mock.requested.length) issues.push("total votes exceed one vote per fan per show");
  const recruited = mock.fans.reduce((n, f) => n + f.recruited, 0);
  if (recruited > votes) issues.push("the listed fans brought more voters than there are votes");
  for (const fan of mock.fans) {
    if (fan.votes > mock.requested.length) issues.push(`${fan.id}: votes on more shows than exist`);
    if (fan.firstBackedAt > research.researchedAt) issues.push(`${fan.id}: backed after the snapshot date`);
  }

  const fans = mock.fans;
  const unique = (label: string, values: (number | string)[], best: number | string) => {
    if (holders(values, best) !== 1) issues.push(`exactly one fan should hold "${label}"`);
  };
  unique("Most voters brought", fans.map((f) => f.recruited), Math.max(...fans.map((f) => f.recruited)));
  unique("Top pledger", fans.map((f) => f.pledgedUsd), Math.max(...fans.map((f) => f.pledgedUsd)));
  unique("Most questions", fans.map((f) => f.questions), Math.max(...fans.map((f) => f.questions)));
  const dates = fans.map((f) => f.firstBackedAt);
  unique("Earliest backer", dates, [...dates].sort()[0]);

  mock.live.forEach((e, i) => {
    if (!fanIds.has(e.fanId)) issues.push(`${e.id}: unknown fan ${e.fanId}`);
    if (e.showId && !showIds.has(e.showId)) issues.push(`${e.id}: unknown show ${e.showId}`);
    if (i > 0 && e.minutesAgo < mock.live[i - 1].minutesAgo) issues.push(`${e.id}: the feed must be newest first`);
    if (e.kind === "vote" && !e.showId) issues.push(`${e.id}: a vote names its show`);
    if (e.kind === "pledge" && (!e.amountUsd || !e.showId)) issues.push(`${e.id}: a pledge names its amount and show`);
    if (e.kind === "question" && !e.text) issues.push(`${e.id}: a question carries its text`);
  });
  if (mock.clipShares.some((n, i) => i > 0 && n > mock.clipShares[i - 1])) issues.push("clip shares are listed highest first");

  const ids = [...mock.requested, ...mock.topics, ...mock.campaigns, ...mock.fans, ...mock.live].map((x) => x.id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) issues.push(`duplicate id ${id}`);
  return issues;
}
```

- [ ] **Step 5: Run the test to see it pass**

Same command as Step 2. Expected: `Tests: 20 passed`.

- [ ] **Step 6: Checkpoint**

No commit. Every derived figure and relationship is pinned.

---

### Task 5: The four mock layers

**Files:**
- Create: `_data/mock/shows.ts`, `_data/mock/hassabis.ts`, `_data/mock/mamdani.ts`, `_data/mock/lebron.ts`, `_data/mock/musk.ts`
- Test: `_lib/__tests__/mock.test.ts`

**Interfaces:**
- Consumes: `MockLayerInput`, `ShowRef`, `MockLayerSchema` (Task 1), `mockIntegrityIssues` (Task 4).
- Produces: `SHOWS` (record of real shows), `hassabisMock`, `mamdaniMock`, `lebronMock`, `muskMock` (each `MockLayerInput`).

- [ ] **Step 1: Write the failing test**

Create `app/(app)/prototypes/speakers/_lib/__tests__/mock.test.ts`:

```ts
import { MockLayerSchema, ResearchDossierSchema } from "../schema";
import { mockIntegrityIssues } from "../integrity";
import { hassabisMock } from "../../_data/mock/hassabis";
import { lebronMock } from "../../_data/mock/lebron";
import { mamdaniMock } from "../../_data/mock/mamdani";
import { muskMock } from "../../_data/mock/musk";
import { makeResearch } from "./fixtures";

const MOCKS = { hassabis: hassabisMock, mamdani: mamdaniMock, lebron: lebronMock, musk: muskMock };

describe.each(Object.entries(MOCKS))("%s mock layer", (_key, raw) => {
  // The real dossiers arrive in Task 7 (registry.test re-runs this against them). Any valid dossier
  // with two causes already checks the mock's own relationships.
  const research = ResearchDossierSchema.parse(makeResearch());

  it("parses", () => {
    expect(MockLayerSchema.safeParse(raw).success).toBe(true);
  });

  it("is internally consistent", () => {
    expect(mockIntegrityIssues(research, MockLayerSchema.parse(raw))).toEqual([]);
  });
});

it("gives every speaker a distinct cast of fictional fans", () => {
  const names = Object.values(MOCKS).flatMap((m) => m.fans.map((f) => f.name));
  expect(new Set(names).size).toBe(names.length);
});
```

- [ ] **Step 2: Run it to see it fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_lib/__tests__/mock' 2>&1 | tail -6
```

Expected: FAIL, `Cannot find module '../../_data/mock/hassabis'`.

- [ ] **Step 3: Write `_data/mock/shows.ts`**

```ts
import type { ShowRef } from "../../_lib/schema";

/**
 * Real shows with their Apple Podcasts 600px artwork (iTunes Search API) and their dLogos slugs
 * (prod from dlogos.xyz, staging from testnet.dlogos.xyz, /api/v2/podcasts?search=), all resolved
 * 2026-10-06. The one table every mock layer draws its shows from; the slugs let a Vote lock the pair.
 */
export const SHOWS = {
  jre: {
    name: "The Joe Rogan Experience",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/99/08/92/990892a2-72fc-d84f-10a8-5dc6eff51fd6/mza_13906283896473041916.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "the-joe-rogan-experience-684639a4", staging: "the-joe-rogan-experience-684639a4" },
  },
  lex: {
    name: "Lex Fridman Podcast",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/3e/e3/9c/3ee39c89-de08-47a6-7f3d-3849cef6d255/mza_16657851278549137484.png/600x600bb.jpg",
    dlogosSlug: { prod: "lex-fridman-podcast-680cae3c", staging: "lex-fridman-podcast-59df6319" },
  },
  dwarkesh: {
    name: "Dwarkesh Podcast",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/af/6f/48/af6f4828-86a2-d4c3-b998-de2af1fdc8c0/mza_949624848217027907.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "dwarkesh-podcast-417b8c2c", staging: "dwarkesh-podcast-9e1ec162" },
  },
  theo: {
    name: "This Past Weekend w/ Theo Von",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/9c/f6/5a/9cf65abb-f8db-fb7b-984f-b4276a1e8c85/mza_2107148709996282347.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "this-past-weekend-w-theo-von-a03c56f0", staging: "this-past-weekend-w-theo-von-7e9f1a2b" },
  },
  tucker: {
    name: "The Tucker Carlson Show",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/1a/1f/9c/1a1f9c6d-67fd-0e33-cdf3-4b62617ea9a6/mza_9226157347267917930.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "the-tucker-carlson-show-cd0e8b6f", staging: "the-tucker-carlson-show-9f8e7d6c" },
  },
  "shawn-ryan": {
    name: "The Shawn Ryan Show",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts112/v4/d0/b3/2d/d0b32d7f-ab2d-5791-83b0-854f698a9184/mza_13561258173056659752.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "shawn-ryan-show-7940235c", staging: "shawn-ryan-show-8d1e5f9a" },
  },
  senra: {
    name: "David Senra",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/4b/ab/c3/4babc3a1-d793-8a9c-504d-0c4d4d3e6916/mza_6363451904777860128.jpeg/600x600bb.jpg",
    dlogosSlug: { prod: "david-senra-e48b4808", staging: "david-senra-cedbfb32" },
  },
  nikhil: {
    name: "WTF is with Nikhil Kamath",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/e9/bf/52/e9bf5260-23d2-c17f-4ccc-53bfff1fcbc6/mza_14068779774742314751.jpeg/600x600bb.jpg",
    dlogosSlug: { prod: "wtf-is-with-nikhil-kamath-7a0d3fa2", staging: "wtf-is-with-nikhil-kamath-e82a488d" },
  },
  acquired: {
    name: "Acquired",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/a8/e1/de/a8e1deff-9f88-4e55-a541-b0dc793c0cdc/mza_11539673419613154037.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "acquired-3077f110", staging: "acquired-ae8a3b7d" },
  },
  "odd-lots": {
    name: "Odd Lots",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/f3/99/6a/f3996a52-e4a4-bf0d-b7d6-e376c4058568/mza_15550359494736224565.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "odd-lots-c89dbe08", staging: "odd-lots-012b5708" },
  },
  "win-win": {
    name: "Win-Win with Liv Boeree",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/36/41/d7/3641d7de-3bb7-a82a-3e0f-a4b48f7b1632/mza_9669167094946892096.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "win-win-with-liv-boeree-c67b3253", staging: "win-win-with-liv-boeree-faf693ba" },
  },
  "beyond-tomorrow": {
    name: "The Beyond Tomorrow Podcast with Julian Issa",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/7f/e8/12/7fe812d5-4e48-cb73-1709-da78be75f4e0/mza_11007565505095287246.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "the-beyond-tomorrow-podcast-with-julian-issa-7bf16e9d", staging: "the-beyond-tomorrow-podcast-with-julian-issa-b3acdfdd" },
  },
  "mel-robbins": {
    name: "The Mel Robbins Podcast",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ab/66/a5/ab66a5f5-b52b-c70a-227b-0721bd9dc660/mza_13546984924981879479.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "the-mel-robbins-podcast-5cf3a15d", staging: "the-mel-robbins-podcast-6f2d8e4a" },
  },
  "modern-wisdom": {
    name: "Modern Wisdom",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/7f/73/99/7f739968-f65e-f679-d1fd-c727118c69f0/mza_17156407142775783271.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "modern-wisdom-5552fbe3", staging: "modern-wisdom-87ba05d4" },
  },
  "pardon-my-take": {
    name: "Pardon My Take",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/35/74/6a/35746a0c-7687-7dde-ff04-338d93e78303/mza_10377078556009223546.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "pardon-my-take-9187a005", staging: "pardon-my-take-1b8c5d7f" },
  },
  roommates: {
    name: "Roommates Show with Jalen Brunson & Josh Hart",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/95/7e/c3/957ec30b-c72c-8d85-ea95-5571caa8b6bb/mza_5058147598281148028.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "roommates-show-with-jalen-brunson-josh-hart-ac2fbe4d", staging: "roommates-show-with-jalen-brunson-josh-hart-2d2ae5a5" },
  },
  "within-reason": {
    name: "Within Reason",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/e0/65/fd/e065fd2c-b6af-e426-1067-044036503db2/mza_17262007693313890698.png/600x600bb.jpg",
    dlogosSlug: { prod: "within-reason-3db8ee54", staging: "within-reason-bd06fa29" },
  },
  "pod-save": {
    name: "Pod Save America",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/44/dc/61/44dc6141-25e9-5bb3-e19e-a2337233d19e/mza_5506771870755587769.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "pod-save-america-5973a335", staging: "pod-save-america-4d219fb7" },
  },
  "majority-report": {
    name: "The Majority Report with Sam Seder",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/48/87/ce/4887ced0-d208-37b2-2271-ede2a7175965/mza_16415187834702178798.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "the-majority-report-with-sam-seder-741d9ba7", staging: "the-majority-report-with-sam-seder-abddc6f2" },
  },
  sachs: {
    name: "Book Club with Jeffrey Sachs",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/e9/9c/fe/e99cfe37-9426-1acd-72fb-e8fe906b8299/mza_15822589182459696739.jpg/600x600bb.jpg",
    dlogosSlug: { prod: "book-club-with-jeffrey-sachs-efe5dd99", staging: "book-club-with-jeffrey-sachs-226d63bc" },
  },
} satisfies Record<string, ShowRef>;
```

- [ ] **Step 4: Write `_data/mock/hassabis.ts`**

```ts
import type { MockLayerInput } from "../../_lib/schema";
import { SHOWS } from "./shows";

/**
 * MOCK dLogos activity for Demis Hassabis (Ankit's ruling, 2026-10-06): invented votes, fans,
 * topics, campaigns and live events, on real shows with real artwork. Covered by the page's
 * Prototype mark. Totals are derived in _lib/derive.ts; _lib/integrity.ts asserts the rest.
 */
export const hassabisMock: MockLayerInput = {
  fanCount: 4210,
  requested: [
    { id: "dwarkesh", show: SHOWS.dwarkesh, votes: 2180, weekly: [70, 80, 95, 110, 120, 140, 160, 185], backerIds: ["f1", "f3", "f5"] },
    { id: "lex", show: SHOWS.lex, votes: 1640, weekly: [60, 65, 70, 70, 75, 80, 85, 95], backerIds: ["f2", "f7"] },
    { id: "jre", show: SHOWS.jre, votes: 1205, weekly: [40, 45, 55, 60, 70, 80, 95, 110], backerIds: ["f4"] },
    { id: "acquired", show: SHOWS.acquired, votes: 860, weekly: [30, 30, 35, 35, 40, 40, 45, 50], backerIds: ["f1", "f6"] },
    { id: "win-win", show: SHOWS["win-win"], votes: 590, weekly: [20, 22, 25, 25, 28, 30, 30, 35], backerIds: ["f3"] },
    { id: "odd-lots", show: SHOWS["odd-lots"], votes: 410, weekly: [15, 15, 16, 18, 18, 20, 20, 22], backerIds: ["f8"] },
    { id: "beyond-tomorrow", show: SHOWS["beyond-tomorrow"], votes: 265, weekly: [5, 6, 8, 10, 12, 15, 18, 22], backerIds: ["f9"] },
  ],
  topics: [
    { id: "q1", kind: "question", text: "What is the next AlphaFold-scale breakthrough?", upvotes: 812, showId: "dwarkesh" },
    { id: "q2", kind: "question", text: "How will we know when AGI has arrived?", upvotes: 764, showId: "lex" },
    { id: "q3", kind: "theme", text: "Using AI to design medicines from scratch", upvotes: 512, showId: "acquired" },
    { id: "q4", kind: "question", text: "Should frontier labs share safety research with each other?", upvotes: 488, showId: "win-win" },
    { id: "q5", kind: "theme", text: "What games taught DeepMind about general intelligence", upvotes: 455, showId: "jre" },
    { id: "q6", kind: "question", text: "How should Europe compete in frontier AI?", upvotes: 301, showId: "odd-lots" },
    { id: "q7", kind: "theme", text: "Science as the best use of AGI", upvotes: 276, showId: "beyond-tomorrow" },
    { id: "q8", kind: "question", text: "Which scientific field will change most by 2030?", upvotes: 244, showId: null },
  ],
  campaigns: [
    { id: "c1", causeIndex: 0, showId: "dwarkesh", pledgedUsd: 41800, goalUsd: 60000, backers: 512 },
    { id: "c2", causeIndex: 0, showId: "lex", pledgedUsd: 22300, goalUsd: 50000, backers: 268 },
    { id: "c3", causeIndex: 1, showId: "acquired", pledgedUsd: 19700, goalUsd: 40000, backers: 231 },
    { id: "c4", causeIndex: 1, showId: "win-win", pledgedUsd: 12500, goalUsd: 25000, backers: 160 },
  ],
  fans: [
    { id: "f1", name: "Amara Diallo", votes: 7, recruited: 640, questions: 3, pledgedUsd: 400, firstBackedAt: "2025-12-11" },
    { id: "f2", name: "Lucas Moreau", votes: 5, recruited: 455, questions: 2, pledgedUsd: 150, firstBackedAt: "2026-01-20" },
    { id: "f3", name: "Grace Kim", votes: 6, recruited: 390, questions: 9, pledgedUsd: 0, firstBackedAt: "2025-10-30" },
    { id: "f4", name: "Omar Haddad", votes: 4, recruited: 310, questions: 1, pledgedUsd: 1500, firstBackedAt: "2026-02-04" },
    { id: "f5", name: "Elena Petrova", votes: 7, recruited: 260, questions: 5, pledgedUsd: 250, firstBackedAt: "2026-03-15" },
    { id: "f6", name: "Samuel Ortiz", votes: 3, recruited: 205, questions: 2, pledgedUsd: 50, firstBackedAt: "2026-04-22" },
    { id: "f7", name: "Chloe Bennett", votes: 5, recruited: 160, questions: 4, pledgedUsd: 0, firstBackedAt: "2026-05-18" },
    { id: "f8", name: "Ibrahim Saleh", votes: 2, recruited: 120, questions: 1, pledgedUsd: 300, firstBackedAt: "2026-06-09" },
    { id: "f9", name: "Nadia Rahman", votes: 4, recruited: 85, questions: 0, pledgedUsd: 100, firstBackedAt: "2026-07-27" },
    { id: "f10", name: "Felix Wagner", votes: 2, recruited: 60, questions: 2, pledgedUsd: 0, firstBackedAt: "2026-08-30" },
  ],
  live: [
    { id: "e1", kind: "vote", fanId: "f10", showId: "dwarkesh", amountUsd: null, text: null, minutesAgo: 1 },
    { id: "e2", kind: "question", fanId: "f3", showId: "lex", amountUsd: null, text: "What would convince you that AGI is close?", minutesAgo: 2 },
    { id: "e3", kind: "vote", fanId: "f6", showId: "jre", amountUsd: null, text: null, minutesAgo: 5 },
    { id: "e4", kind: "pledge", fanId: "f4", showId: "dwarkesh", amountUsd: 500, text: null, minutesAgo: 8 },
    { id: "e5", kind: "share", fanId: "f7", showId: null, amountUsd: null, text: null, minutesAgo: 11 },
    { id: "e6", kind: "vote", fanId: "f2", showId: "acquired", amountUsd: null, text: null, minutesAgo: 14 },
    { id: "e7", kind: "follow", fanId: "f9", showId: null, amountUsd: null, text: null, minutesAgo: 18 },
    { id: "e8", kind: "vote", fanId: "f5", showId: "win-win", amountUsd: null, text: null, minutesAgo: 22 },
    { id: "e9", kind: "question", fanId: "f1", showId: "dwarkesh", amountUsd: null, text: "Which disease will AI help cure first?", minutesAgo: 27 },
    { id: "e10", kind: "pledge", fanId: "f8", showId: "lex", amountUsd: 100, text: null, minutesAgo: 33 },
    { id: "e11", kind: "vote", fanId: "f3", showId: "odd-lots", amountUsd: null, text: null, minutesAgo: 39 },
    { id: "e12", kind: "share", fanId: "f1", showId: null, amountUsd: null, text: null, minutesAgo: 46 },
    { id: "e13", kind: "vote", fanId: "f9", showId: "beyond-tomorrow", amountUsd: null, text: null, minutesAgo: 54 },
    { id: "e14", kind: "pledge", fanId: "f5", showId: "acquired", amountUsd: 250, text: null, minutesAgo: 61 },
    { id: "e15", kind: "vote", fanId: "f4", showId: "lex", amountUsd: null, text: null, minutesAgo: 73 },
    { id: "e16", kind: "follow", fanId: "f6", showId: null, amountUsd: null, text: null, minutesAgo: 90 },
  ],
  clipShares: [9840, 7310, 5120, 3480, 2210, 1405],
};
```

- [ ] **Step 5: Write `_data/mock/mamdani.ts`**

```ts
import type { MockLayerInput } from "../../_lib/schema";
import { SHOWS } from "./shows";

/**
 * MOCK dLogos activity for Zohran Mamdani (Ankit's ruling, 2026-10-06): invented votes, fans,
 * topics, campaigns and live events, on real shows with real artwork. Covered by the page's
 * Prototype mark. Totals are derived in _lib/derive.ts; _lib/integrity.ts asserts the rest.
 */
export const mamdaniMock: MockLayerInput = {
  fanCount: 6020,
  requested: [
    { id: "jre", show: SHOWS.jre, votes: 3350, weekly: [120, 140, 150, 170, 180, 200, 220, 250], backerIds: ["f1", "f3", "f5"] },
    { id: "pod-save", show: SHOWS["pod-save"], votes: 2410, weekly: [110, 115, 120, 125, 130, 130, 135, 140], backerIds: ["f2", "f6"] },
    { id: "theo", show: SHOWS.theo, votes: 1690, weekly: [40, 50, 65, 80, 95, 110, 130, 150], backerIds: ["f4"] },
    { id: "majority-report", show: SHOWS["majority-report"], votes: 1120, weekly: [60, 60, 58, 56, 55, 54, 52, 50], backerIds: ["f7"] },
    { id: "odd-lots", show: SHOWS["odd-lots"], votes: 760, weekly: [20, 25, 30, 35, 40, 45, 55, 60], backerIds: ["f8", "f1"] },
    { id: "tucker", show: SHOWS.tucker, votes: 505, weekly: [15, 18, 20, 22, 25, 28, 30, 35], backerIds: ["f9"] },
    { id: "sachs", show: SHOWS.sachs, votes: 290, weekly: [8, 9, 10, 10, 12, 12, 14, 15], backerIds: ["f10"] },
  ],
  topics: [
    { id: "q1", kind: "question", text: "How will the rent freeze be paid for over four years?", upvotes: 1206, showId: "odd-lots" },
    { id: "q2", kind: "question", text: "What would you say to voters who did not back you?", upvotes: 1050, showId: "jre" },
    { id: "q3", kind: "question", text: "What would fare-free buses cost the city at full scale?", upvotes: 984, showId: "majority-report" },
    { id: "q4", kind: "theme", text: "City-owned grocery stores and food prices", upvotes: 873, showId: "pod-save" },
    { id: "q5", kind: "question", text: "How do you work with Washington when you disagree?", upvotes: 690, showId: "tucker" },
    { id: "q6", kind: "theme", text: "Housing supply versus rent regulation", upvotes: 562, showId: "sachs" },
    { id: "q7", kind: "theme", text: "Running a campaign on small donors", upvotes: 433, showId: "theo" },
    { id: "q8", kind: "question", text: "Which promise is hardest to keep in year one?", upvotes: 377, showId: null },
  ],
  campaigns: [
    { id: "c1", causeIndex: 0, showId: "odd-lots", pledgedUsd: 48900, goalUsd: 75000, backers: 1320 },
    { id: "c2", causeIndex: 0, showId: "pod-save", pledgedUsd: 37250, goalUsd: 60000, backers: 1012 },
    { id: "c3", causeIndex: 1, showId: "jre", pledgedUsd: 29600, goalUsd: 50000, backers: 780 },
    { id: "c4", causeIndex: 1, showId: "majority-report", pledgedUsd: 15700, goalUsd: 30000, backers: 446 },
  ],
  fans: [
    { id: "f1", name: "Rafael Costa", votes: 6, recruited: 1260, questions: 5, pledgedUsd: 300, firstBackedAt: "2025-11-05" },
    { id: "f2", name: "Ava Lindqvist", votes: 7, recruited: 980, questions: 3, pledgedUsd: 1000, firstBackedAt: "2025-11-29" },
    { id: "f3", name: "Kofi Asante", votes: 4, recruited: 760, questions: 8, pledgedUsd: 50, firstBackedAt: "2025-10-22" },
    { id: "f4", name: "Isabel Navarro", votes: 5, recruited: 620, questions: 2, pledgedUsd: 200, firstBackedAt: "2026-01-14" },
    { id: "f5", name: "Jonah Feld", votes: 3, recruited: 470, questions: 4, pledgedUsd: 0, firstBackedAt: "2026-02-26" },
    { id: "f6", name: "Mei Lin", votes: 6, recruited: 390, questions: 1, pledgedUsd: 150, firstBackedAt: "2026-03-19" },
    { id: "f7", name: "Samira Bakr", votes: 2, recruited: 300, questions: 3, pledgedUsd: 75, firstBackedAt: "2026-04-30" },
    { id: "f8", name: "Leo Greenberg", votes: 4, recruited: 210, questions: 2, pledgedUsd: 0, firstBackedAt: "2026-06-03" },
    { id: "f9", name: "Fatima Noor", votes: 3, recruited: 160, questions: 1, pledgedUsd: 25, firstBackedAt: "2026-07-15" },
    { id: "f10", name: "Diego Alvarez", votes: 1, recruited: 90, questions: 0, pledgedUsd: 10, firstBackedAt: "2026-09-12" },
  ],
  live: [
    { id: "e1", kind: "vote", fanId: "f6", showId: "pod-save", amountUsd: null, text: null, minutesAgo: 1 },
    { id: "e2", kind: "question", fanId: "f3", showId: "jre", amountUsd: null, text: "How will you measure whether rents actually fell?", minutesAgo: 3 },
    { id: "e3", kind: "vote", fanId: "f10", showId: "sachs", amountUsd: null, text: null, minutesAgo: 5 },
    { id: "e4", kind: "pledge", fanId: "f2", showId: "odd-lots", amountUsd: 250, text: null, minutesAgo: 8 },
    { id: "e5", kind: "share", fanId: "f5", showId: null, amountUsd: null, text: null, minutesAgo: 10 },
    { id: "e6", kind: "vote", fanId: "f4", showId: "theo", amountUsd: null, text: null, minutesAgo: 13 },
    { id: "e7", kind: "follow", fanId: "f9", showId: null, amountUsd: null, text: null, minutesAgo: 17 },
    { id: "e8", kind: "vote", fanId: "f1", showId: "jre", amountUsd: null, text: null, minutesAgo: 20 },
    { id: "e9", kind: "pledge", fanId: "f7", showId: "pod-save", amountUsd: 75, text: null, minutesAgo: 25 },
    { id: "e10", kind: "vote", fanId: "f8", showId: "odd-lots", amountUsd: null, text: null, minutesAgo: 30 },
    { id: "e11", kind: "question", fanId: "f5", showId: "theo", amountUsd: null, text: "What would you change about how the subway is funded?", minutesAgo: 36 },
    { id: "e12", kind: "vote", fanId: "f2", showId: "majority-report", amountUsd: null, text: null, minutesAgo: 43 },
    { id: "e13", kind: "share", fanId: "f1", showId: null, amountUsd: null, text: null, minutesAgo: 51 },
    { id: "e14", kind: "vote", fanId: "f9", showId: "tucker", amountUsd: null, text: null, minutesAgo: 58 },
    { id: "e15", kind: "pledge", fanId: "f4", showId: "jre", amountUsd: 200, text: null, minutesAgo: 70 },
    { id: "e16", kind: "follow", fanId: "f6", showId: null, amountUsd: null, text: null, minutesAgo: 86 },
  ],
  clipShares: [21460, 16120, 11380, 7940, 5230, 2870],
};
```

- [ ] **Step 6: Write `_data/mock/lebron.ts`**

```ts
import type { MockLayerInput } from "../../_lib/schema";
import { SHOWS } from "./shows";

/**
 * MOCK dLogos activity for LeBron James (Ankit's ruling, 2026-10-06): invented votes, fans,
 * topics, campaigns and live events, on real shows with real artwork. Covered by the page's
 * Prototype mark. Totals are derived in _lib/derive.ts; _lib/integrity.ts asserts the rest.
 */
export const lebronMock: MockLayerInput = {
  fanCount: 9870,
  requested: [
    { id: "jre", show: SHOWS.jre, votes: 5240, weekly: [180, 200, 230, 260, 300, 340, 390, 450], backerIds: ["f1", "f3", "f5"] },
    { id: "mel-robbins", show: SHOWS["mel-robbins"], votes: 3910, weekly: [150, 165, 180, 200, 215, 230, 250, 270], backerIds: ["f2", "f6"] },
    { id: "modern-wisdom", show: SHOWS["modern-wisdom"], votes: 2120, weekly: [70, 80, 85, 95, 100, 110, 120, 130], backerIds: ["f7"] },
    { id: "pardon-my-take", show: SHOWS["pardon-my-take"], votes: 1480, weekly: [90, 85, 80, 75, 70, 65, 60, 55], backerIds: ["f9"] },
    { id: "roommates", show: SHOWS.roommates, votes: 990, weekly: [25, 30, 40, 50, 60, 75, 90, 110], backerIds: ["f4", "f10"] },
    { id: "theo", show: SHOWS.theo, votes: 640, weekly: [30, 30, 28, 30, 32, 30, 34, 36], backerIds: ["f8"] },
    { id: "within-reason", show: SHOWS["within-reason"], votes: 380, weekly: [10, 12, 14, 15, 18, 20, 22, 25], backerIds: ["f6"] },
  ],
  topics: [
    { id: "q1", kind: "question", text: "What did the I Promise School teach you about public schools?", upvotes: 1402, showId: "mel-robbins" },
    { id: "q2", kind: "theme", text: "Longevity: what two decades in the NBA asked of your body", upvotes: 1120, showId: "modern-wisdom" },
    { id: "q3", kind: "question", text: "How do you decide when a career is finished?", upvotes: 964, showId: "jre" },
    { id: "q4", kind: "question", text: "What would you tell a 17-year-old about the spotlight?", upvotes: 742, showId: "roommates" },
    { id: "q5", kind: "theme", text: "Building a media company from a barbershop set", upvotes: 610, showId: "pardon-my-take" },
    { id: "q6", kind: "question", text: "Which teammate changed how you think about leadership?", upvotes: 520, showId: "theo" },
    { id: "q7", kind: "theme", text: "Athletes and voting rights", upvotes: 488, showId: "within-reason" },
    { id: "q8", kind: "theme", text: "Ownership in sports, from players to franchises", upvotes: 395, showId: null },
  ],
  campaigns: [
    { id: "c1", causeIndex: 0, showId: "jre", pledgedUsd: 102600, goalUsd: 150000, backers: 1240 },
    { id: "c2", causeIndex: 0, showId: "mel-robbins", pledgedUsd: 61300, goalUsd: 100000, backers: 802 },
    { id: "c3", causeIndex: 1, showId: "modern-wisdom", pledgedUsd: 43800, goalUsd: 75000, backers: 590 },
    { id: "c4", causeIndex: 1, showId: "roommates", pledgedUsd: 31200, goalUsd: 50000, backers: 455 },
  ],
  fans: [
    { id: "f1", name: "Jordan Ellis", votes: 7, recruited: 1480, questions: 4, pledgedUsd: 600, firstBackedAt: "2025-10-18" },
    { id: "f2", name: "Mia Thompson", votes: 6, recruited: 1120, questions: 7, pledgedUsd: 250, firstBackedAt: "2025-12-27" },
    { id: "f3", name: "Andre Coleman", votes: 7, recruited: 920, questions: 2, pledgedUsd: 2000, firstBackedAt: "2025-11-09" },
    { id: "f4", name: "Priya Shah", votes: 3, recruited: 760, questions: 3, pledgedUsd: 150, firstBackedAt: "2026-02-13" },
    { id: "f5", name: "Tyler Grant", votes: 5, recruited: 610, questions: 1, pledgedUsd: 0, firstBackedAt: "2026-03-08" },
    { id: "f6", name: "Keisha Moore", votes: 4, recruited: 455, questions: 5, pledgedUsd: 400, firstBackedAt: "2026-04-01" },
    { id: "f7", name: "Marcus Hale", votes: 6, recruited: 380, questions: 2, pledgedUsd: 100, firstBackedAt: "2026-05-21" },
    { id: "f8", name: "Ana Lucia Torres", votes: 2, recruited: 290, questions: 1, pledgedUsd: 0, firstBackedAt: "2026-06-17" },
    { id: "f9", name: "Ben Carter", votes: 3, recruited: 210, questions: 0, pledgedUsd: 50, firstBackedAt: "2026-07-11" },
    { id: "f10", name: "Destiny Walker", votes: 2, recruited: 140, questions: 1, pledgedUsd: 25, firstBackedAt: "2026-09-02" },
  ],
  live: [
    { id: "e1", kind: "vote", fanId: "f5", showId: "jre", amountUsd: null, text: null, minutesAgo: 0 },
    { id: "e2", kind: "pledge", fanId: "f3", showId: "mel-robbins", amountUsd: 500, text: null, minutesAgo: 2 },
    { id: "e3", kind: "vote", fanId: "f9", showId: "pardon-my-take", amountUsd: null, text: null, minutesAgo: 4 },
    { id: "e4", kind: "question", fanId: "f2", showId: "jre", amountUsd: null, text: "What did the I Promise School get right that others missed?", minutesAgo: 7 },
    { id: "e5", kind: "share", fanId: "f1", showId: null, amountUsd: null, text: null, minutesAgo: 9 },
    { id: "e6", kind: "vote", fanId: "f7", showId: "modern-wisdom", amountUsd: null, text: null, minutesAgo: 12 },
    { id: "e7", kind: "follow", fanId: "f10", showId: null, amountUsd: null, text: null, minutesAgo: 16 },
    { id: "e8", kind: "vote", fanId: "f4", showId: "roommates", amountUsd: null, text: null, minutesAgo: 21 },
    { id: "e9", kind: "pledge", fanId: "f6", showId: "jre", amountUsd: 250, text: null, minutesAgo: 26 },
    { id: "e10", kind: "vote", fanId: "f8", showId: "theo", amountUsd: null, text: null, minutesAgo: 32 },
    { id: "e11", kind: "question", fanId: "f6", showId: "mel-robbins", amountUsd: null, text: "How do you protect your recovery time in season?", minutesAgo: 38 },
    { id: "e12", kind: "vote", fanId: "f2", showId: "within-reason", amountUsd: null, text: null, minutesAgo: 45 },
    { id: "e13", kind: "share", fanId: "f3", showId: null, amountUsd: null, text: null, minutesAgo: 52 },
    { id: "e14", kind: "vote", fanId: "f1", showId: "mel-robbins", amountUsd: null, text: null, minutesAgo: 64 },
    { id: "e15", kind: "pledge", fanId: "f7", showId: "modern-wisdom", amountUsd: 100, text: null, minutesAgo: 79 },
    { id: "e16", kind: "follow", fanId: "f4", showId: null, amountUsd: null, text: null, minutesAgo: 95 },
  ],
  clipShares: [26740, 19830, 12450, 8920, 5610, 3380],
};
```

- [ ] **Step 7: Write `_data/mock/musk.ts`**

```ts
import type { MockLayerInput } from "../../_lib/schema";
import { SHOWS } from "./shows";

/**
 * MOCK dLogos activity for Elon Musk (Ankit's ruling, 2026-10-06): invented votes, fans,
 * topics, campaigns and live events, on real shows with real artwork. Covered by the page's
 * Prototype mark. Totals are derived in _lib/derive.ts; _lib/integrity.ts asserts the rest.
 */
export const muskMock: MockLayerInput = {
  fanCount: 18640,
  requested: [
    { id: "jre", show: SHOWS.jre, votes: 9820, weekly: [310, 360, 420, 470, 540, 610, 690, 780], backerIds: ["f1", "f4", "f2"] },
    { id: "lex", show: SHOWS.lex, votes: 6415, weekly: [220, 240, 260, 300, 330, 350, 390, 420], backerIds: ["f3", "f5"] },
    { id: "dwarkesh", show: SHOWS.dwarkesh, votes: 4980, weekly: [140, 170, 210, 260, 310, 380, 460, 540], backerIds: ["f2", "f6", "f9"] },
    { id: "theo", show: SHOWS.theo, votes: 3110, weekly: [180, 170, 160, 150, 140, 130, 120, 110], backerIds: ["f7"] },
    { id: "tucker", show: SHOWS.tucker, votes: 2260, weekly: [90, 95, 100, 110, 105, 120, 130, 140], backerIds: ["f8", "f10"] },
    { id: "shawn-ryan", show: SHOWS["shawn-ryan"], votes: 1875, weekly: [60, 70, 75, 80, 90, 95, 105, 115], backerIds: ["f4"] },
    { id: "senra", show: SHOWS.senra, votes: 1240, weekly: [30, 40, 55, 60, 70, 85, 95, 110], backerIds: ["f1", "f9"] },
    { id: "nikhil", show: SHOWS.nikhil, votes: 860, weekly: [25, 30, 30, 35, 40, 45, 50, 55], backerIds: ["f6"] },
  ],
  topics: [
    { id: "q1", kind: "question", text: "What would make you call Starship a success at Mars?", upvotes: 1284, showId: "lex" },
    { id: "q2", kind: "question", text: "What did running DOGE teach you about how government spends?", upvotes: 1106, showId: "tucker" },
    { id: "q3", kind: "question", text: "Which bottleneck limits Optimus more: hands, power or software?", upvotes: 942, showId: "dwarkesh" },
    { id: "q4", kind: "theme", text: "How the first people on Mars should be chosen", upvotes: 811, showId: "jre" },
    { id: "q5", kind: "question", text: "When does Full Self-Driving stop needing a driver in the seat?", upvotes: 702, showId: "jre" },
    { id: "q6", kind: "theme", text: "Free speech rules for an internet written by AI", upvotes: 655, showId: "theo" },
    { id: "q7", kind: "theme", text: "Founder lessons from running six companies at once", upvotes: 518, showId: "senra" },
    { id: "q8", kind: "question", text: "Which engineering decision would you undo if you could?", upvotes: 433, showId: "nikhil" },
  ],
  campaigns: [
    { id: "c1", causeIndex: 0, showId: "jre", pledgedUsd: 186400, goalUsd: 250000, backers: 2184 },
    { id: "c2", causeIndex: 0, showId: "lex", pledgedUsd: 94200, goalUsd: 150000, backers: 1062 },
    { id: "c3", causeIndex: 1, showId: "dwarkesh", pledgedUsd: 78600, goalUsd: 100000, backers: 840 },
    { id: "c4", causeIndex: 1, showId: "tucker", pledgedUsd: 53400, goalUsd: 120000, backers: 615 },
  ],
  fans: [
    { id: "f1", name: "Maya Okafor", votes: 8, recruited: 2140, questions: 6, pledgedUsd: 500, firstBackedAt: "2025-11-14" },
    { id: "f2", name: "Daniel Reyes", votes: 6, recruited: 1610, questions: 4, pledgedUsd: 2500, firstBackedAt: "2026-01-08" },
    { id: "f3", name: "Hannah Weiss", votes: 7, recruited: 1205, questions: 11, pledgedUsd: 0, firstBackedAt: "2025-12-02" },
    { id: "f4", name: "Kwame Mensah", votes: 5, recruited: 960, questions: 3, pledgedUsd: 1200, firstBackedAt: "2025-09-21" },
    { id: "f5", name: "Lena Fischer", votes: 8, recruited: 740, questions: 2, pledgedUsd: 250, firstBackedAt: "2026-02-17" },
    { id: "f6", name: "Arjun Mehta", votes: 4, recruited: 610, questions: 5, pledgedUsd: 750, firstBackedAt: "2026-03-30" },
    { id: "f7", name: "Sofia Marchetti", votes: 6, recruited: 455, questions: 1, pledgedUsd: 100, firstBackedAt: "2026-04-12" },
    { id: "f8", name: "Ethan Brooks", votes: 3, recruited: 380, questions: 2, pledgedUsd: 0, firstBackedAt: "2026-05-09" },
    { id: "f9", name: "Yuki Tanaka", votes: 5, recruited: 260, questions: 0, pledgedUsd: 300, firstBackedAt: "2026-06-26" },
    { id: "f10", name: "Noah Abrams", votes: 2, recruited: 190, questions: 1, pledgedUsd: 50, firstBackedAt: "2026-08-03" },
  ],
  live: [
    { id: "e1", kind: "vote", fanId: "f9", showId: "jre", amountUsd: null, text: null, minutesAgo: 0 },
    { id: "e2", kind: "pledge", fanId: "f4", showId: "lex", amountUsd: 250, text: null, minutesAgo: 1 },
    { id: "e3", kind: "question", fanId: "f3", showId: "dwarkesh", amountUsd: null, text: "Which part of Optimus is hardest to manufacture at scale?", minutesAgo: 3 },
    { id: "e4", kind: "vote", fanId: "f6", showId: "dwarkesh", amountUsd: null, text: null, minutesAgo: 4 },
    { id: "e5", kind: "share", fanId: "f1", showId: null, amountUsd: null, text: null, minutesAgo: 6 },
    { id: "e6", kind: "vote", fanId: "f10", showId: "tucker", amountUsd: null, text: null, minutesAgo: 9 },
    { id: "e7", kind: "follow", fanId: "f8", showId: null, amountUsd: null, text: null, minutesAgo: 12 },
    { id: "e8", kind: "pledge", fanId: "f2", showId: "jre", amountUsd: 1000, text: null, minutesAgo: 15 },
    { id: "e9", kind: "vote", fanId: "f5", showId: "lex", amountUsd: null, text: null, minutesAgo: 19 },
    { id: "e10", kind: "question", fanId: "f7", showId: "jre", amountUsd: null, text: "How do you decide which company gets your week?", minutesAgo: 24 },
    { id: "e11", kind: "vote", fanId: "f3", showId: "senra", amountUsd: null, text: null, minutesAgo: 31 },
    { id: "e12", kind: "share", fanId: "f2", showId: null, amountUsd: null, text: null, minutesAgo: 38 },
    { id: "e13", kind: "vote", fanId: "f1", showId: "theo", amountUsd: null, text: null, minutesAgo: 47 },
    { id: "e14", kind: "pledge", fanId: "f6", showId: "dwarkesh", amountUsd: 100, text: null, minutesAgo: 56 },
    { id: "e15", kind: "vote", fanId: "f4", showId: "shawn-ryan", amountUsd: null, text: null, minutesAgo: 68 },
    { id: "e16", kind: "follow", fanId: "f9", showId: null, amountUsd: null, text: null, minutesAgo: 83 },
  ],
  clipShares: [48210, 31480, 22960, 15310, 9840, 6120],
};
```

- [ ] **Step 8: Run the test to see it pass**

Same command as Step 2. Expected: `Tests: 9 passed`.

- [ ] **Step 9: Checkpoint**

No commit. The mock layers are consistent; Task 7 re-checks them against the real dossiers.

---

### Task 6: Structured data, section copy and the preview gate

**Files:**
- Create: `_lib/jsonld.ts`, `_lib/copy.ts`, `_lib/gate.ts`
- Test: `_lib/__tests__/copy.test.ts`

**Interfaces:**
- Consumes: schema types (Task 1), `isoDuration`, `numberWord`, `capitalize` (Task 3), `SectionId` (Task 3).
- Produces: `buildSpeakerJsonLd(research: ResearchDossier, pageUrl: string): { "@context": string; "@graph": Record<string, unknown>[] }`; `type SectionHeadCopy = { title: string; muted: string }`, `sectionHeads(research, mock): Record<SectionId, SectionHeadCopy>`; `previewRoutesEnabled(): boolean`.

- [ ] **Step 1: Write the failing test**

Create `app/(app)/prototypes/speakers/_lib/__tests__/copy.test.ts`:

```ts
import { MockLayerSchema, ResearchDossierSchema } from "../schema";
import { sectionHeads } from "../copy";
import { buildSpeakerJsonLd } from "../jsonld";
import { makeMock, makeResearch } from "./fixtures";

const research = () => ResearchDossierSchema.parse(makeResearch());
const mock = () => MockLayerSchema.parse(makeMock());

describe("sectionHeads", () => {
  it("writes every head from the dossier", () => {
    const heads = sectionHeads(research(), mock());
    expect(heads.conversations).toEqual({ title: "Six conversations.", muted: "What Ada said, and what moved people." });
    expect(heads.requested.muted).toBe("5 shows, ranked by demand.");
    expect(heads.fans.title).toBe("Ada's biggest fans.");
  });

  it("keeps to the copy register", () => {
    for (const { title, muted } of Object.values(sectionHeads(research(), mock()))) {
      expect(`${title} ${muted}`).not.toMatch(/[–—!]/);
    }
  });
});

describe("buildSpeakerJsonLd", () => {
  const graph = buildSpeakerJsonLd(research(), "https://dlogos.xyz/prototypes/speakers/hassabis")["@graph"];

  it("describes the page, the person and both lists", () => {
    expect(graph.map((node) => node["@type"])).toEqual(["ProfilePage", "Person", "ItemList", "ItemList"]);
    expect(graph[1]).toMatchObject({ name: "Ada Example", sameAs: ["https://example.com/ada"] });
    expect("award" in graph[1]).toBe(false);
  });

  it("lists the appearances as podcast episodes with ISO durations", () => {
    const first = (graph[2].itemListElement as { item: Record<string, unknown> }[])[0].item;
    expect(first).toMatchObject({
      "@type": "PodcastEpisode",
      name: "Episode 0",
      datePublished: "2026-09-01",
      timeRequired: "PT1H",
      partOfSeries: { "@type": "PodcastSeries", name: "Show 0" },
    });
  });

  it("types the briefing by kind", () => {
    const types = (graph[3].itemListElement as { item: Record<string, unknown> }[]).slice(0, 5).map((e) => e.item["@type"]);
    expect(types).toEqual(["NewsArticle", "ScholarlyArticle", "Book", "PodcastEpisode", "CreativeWork"]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_lib/__tests__/copy' 2>&1 | tail -6
```

Expected: FAIL, `Cannot find module '../copy'`.

- [ ] **Step 3: Write `_lib/jsonld.ts`**

```ts
import { isoDuration } from "./format";
import type { BriefItem, ResearchDossier } from "./schema";

const BRIEF_TYPE: Record<BriefItem["kind"], string> = {
  news: "NewsArticle",
  paper: "ScholarlyArticle",
  book: "Book",
  podcast: "PodcastEpisode",
  talk: "CreativeWork",
};

function briefItem(b: BriefItem): Record<string, unknown> {
  const base = {
    "@type": BRIEF_TYPE[b.kind],
    url: b.url,
    datePublished: b.date,
    publisher: { "@type": "Organization", name: b.publisher },
  };
  return b.kind === "news" ? { ...base, headline: b.title } : { ...base, name: b.title };
}

/**
 * Structured data for the page (spec §7): a ProfilePage whose main entity is the Person, with
 * the recent appearances and the briefing as lists. Built from the real dossier only: nothing
 * from the mock layer is stated to crawlers.
 */
export function buildSpeakerJsonLd(
  research: ResearchDossier,
  pageUrl: string,
): { "@context": string; "@graph": Record<string, unknown>[] } {
  const { identity } = research;
  const person = `${pageUrl}#person`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        "@id": `${pageUrl}#page`,
        url: pageUrl,
        name: `${identity.name}: conversations, causes and fan demand`,
        dateModified: research.researchedAt,
        mainEntity: { "@id": person },
      },
      {
        "@type": "Person",
        "@id": person,
        name: identity.name,
        description: identity.role,
        image: identity.portraitUrl,
        sameAs: identity.sameAs,
        ...(identity.awards.length > 0 ? { award: identity.awards } : {}),
        subjectOf: [{ "@id": `${pageUrl}#appearances` }, { "@id": `${pageUrl}#briefing` }],
      },
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#appearances`,
        name: `Recent podcast appearances by ${identity.name}`,
        itemListElement: research.appearances.map((a, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: {
            "@type": "PodcastEpisode",
            name: a.title,
            url: a.url,
            datePublished: a.date,
            timeRequired: isoDuration(a.durationSec),
            partOfSeries: { "@type": "PodcastSeries", name: a.show.name },
          },
        })),
      },
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#briefing`,
        name: `The latest on ${identity.name}`,
        itemListElement: research.briefing.items.map((b, i) => ({ "@type": "ListItem", position: i + 1, item: briefItem(b) })),
      },
    ],
  };
}
```

- [ ] **Step 4: Write `_lib/copy.ts`**

```ts
import { capitalize, numberWord } from "./format";
import type { MockLayer, ResearchDossier } from "./schema";
import type { SectionId } from "./sections";

export type SectionHeadCopy = { title: string; muted: string };

/**
 * Every section head, from the dossier alone, so the heads render at once (crawlers get them in
 * order) while the bodies stream (spec §4). The delphi two-tone form: a statement, then a muted line.
 */
export function sectionHeads(research: ResearchDossier, mock: MockLayer): Record<SectionId, SectionHeadCopy> {
  const first = research.identity.firstName;
  return {
    conversations: {
      title: `${capitalize(numberWord(research.appearances.length))} conversations.`,
      muted: `What ${first} said, and what moved people.`,
    },
    intelligence: { title: "The briefing.", muted: `Everything new about ${first}, read and sourced by our research agent.` },
    requested: { title: `Where fans want ${first} next.`, muted: `${mock.requested.length} shows, ranked by demand.` },
    topics: { title: `What fans want ${first} to talk about.`, muted: "Questions and themes, ranked by upvotes." },
    causes: {
      title: `The causes ${first} backs.`,
      muted: `Why they matter to ${first}, and what dLogos campaigns are raising for them.`,
    },
    fans: { title: `${first}'s biggest fans.`, muted: "The people building the case, ranked by the voters they brought." },
    live: { title: "Live.", muted: "Votes, pledges and questions as they land." },
  };
}
```

- [ ] **Step 5: Write `_lib/gate.ts`**

```ts
/**
 * The preview gate every prototype route shares (as app/(standalone)/swipe/page.tsx).
 * next.config.js sets NEXT_PUBLIC_PREVIEW_ROUTES to "false" on Vercel production builds only.
 */
export function previewRoutesEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PREVIEW_ROUTES === "true";
}
```

- [ ] **Step 6: Run the test to see it pass**

Same command as Step 2. Expected: `Tests: 5 passed`.

- [ ] **Step 7: Checkpoint**

No commit.

---

### Task 7: Research intake, registry, page model and the staged loader

**Files:**
- Verify / fix: `_data/research/{hassabis,mamdani,lebron,musk}.json` (from Task 2)
- Create: `scripts/prototypes/check-speaker-media.ts`
- Create: `_lib/registry.ts`, `_lib/model.ts`, `_lib/data.ts`
- Test: `_lib/__tests__/registry.test.ts`

**Interfaces:**
- Consumes: everything in Tasks 1 to 6; `nominateFlowHref` from `@/app/(standalone)/nominate/_lib/state`; `SITE_URL` from `@/lib/seo`.
- Produces:
  - `type SpeakerEntry = { research: ResearchDossier; mock: MockLayer }`, `isSpeakerKey(value: string): value is SpeakerKey`, `speakerEntry(key: SpeakerKey): SpeakerEntry`, `voteSlug(slug: { prod: string; staging: string | null }, supabaseUrl: string): string`.
  - `type PageModel = { key; research; mock; profile: StreamProfile; triad: Triad; pagePath: string; voteHref: string; showVoteHref: Record<string, string>; shareUrl: string }`, `buildPageModel(key, searchParams, supabaseUrl?): PageModel`. `showVoteHref` is keyed by `RequestedShow.id`: the flow with the speaker and that show both locked.
  - `type SectionData` (per-section slices), `loadSection<S extends SectionId>(model: PageModel, section: S): Promise<SectionData[S]>`.

- [ ] **Step 1: Wait for the four research agents, then validate each file**

Each agent's completion arrives as a notification. Note every item each final report lists as "less than sure". Then:

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && for k in hassabis mamdani lebron musk; do npx tsx scripts/prototypes/validate-speaker-research.ts "app/(app)/prototypes/speakers/_data/research/$k.json"; done
```

Expected: four `OK:` lines. Fix any issue in place.

- [ ] **Step 2: Write the media checker**

Create `scripts/prototypes/check-speaker-media.ts`:

```ts
/**
 * Checks every external image, video and dLogos slug in the speaker endgame data (spec §6): each
 * image must answer 200 with an image/* type, each YouTube id must resolve through oEmbed, and each
 * show's and speaker's dLogos slug must resolve on its database (prod through dlogos.xyz, staging
 * through testnet.dlogos.xyz; read-only public GETs), or the Vote links lose half their pair. With
 * PROXY_BASE set (a running server, e.g. http://localhost:3266) images are also fetched through
 * /api/v2/image-proxy, which is how the page loads them.
 * Usage (from the worktree root): [PROXY_BASE=...] npx tsx scripts/prototypes/check-speaker-media.ts
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { ResearchDossierSchema, SPEAKER_KEYS } from "../../app/(app)/prototypes/speakers/_lib/schema";
import { SHOWS } from "../../app/(app)/prototypes/speakers/_data/mock/shows";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";
const RESEARCH = path.join(process.cwd(), "app/(app)/prototypes/speakers/_data/research");
const PROXY_BASE = process.env.PROXY_BASE;

async function imageProblem(url: string): Promise<string | null> {
  const targets = [url, ...(PROXY_BASE ? [`${PROXY_BASE}/api/v2/image-proxy?url=${encodeURIComponent(url)}`] : [])];
  for (const target of targets) {
    try {
      const res = await fetch(target, { headers: { "user-agent": UA } });
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !type.startsWith("image/")) return `${target === url ? "direct" : "proxy"} ${res.status} ${type || "no content-type"}`;
    } catch (error) {
      return `${target === url ? "direct" : "proxy"} ${String(error)}`;
    }
  }
  return null;
}

async function videoProblem(id: string): Promise<string | null> {
  const watch = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=${watch}&format=json`, { headers: { "user-agent": UA } });
    return res.ok ? null : `oEmbed ${res.status}`;
  } catch (error) {
    return String(error);
  }
}

const DATABASES = { prod: "https://dlogos.xyz", staging: "https://testnet.dlogos.xyz" } as const;

/** Does `slug` resolve to itself on that database's public read API? */
async function slugProblem(kind: "podcasts" | "profiles", base: string, slug: string): Promise<string | null> {
  const url = kind === "podcasts" ? `${base}/api/v2/podcasts?slug=${encodeURIComponent(slug)}` : `${base}/api/v2/profiles/${encodeURIComponent(slug)}`;
  try {
    const res = await fetch(url, { headers: { "user-agent": UA } });
    const text = await res.text();
    return res.ok && text.includes(`"slug":"${slug}"`) ? null : `${base} ${res.status}`;
  } catch (error) {
    return `${base} ${String(error)}`;
  }
}

async function main() {
  let failures = 0;
  const report = (label: string, problem: string | null) => {
    if (!problem) return;
    failures += 1;
    console.log(`FAIL ${label}: ${problem}`);
  };
  for (const show of Object.values(SHOWS)) {
    report(`mock show ${show.name}`, await imageProblem(show.artworkUrl));
    report(`mock show ${show.name} prod slug`, await slugProblem("podcasts", DATABASES.prod, show.dlogosSlug.prod));
    report(`mock show ${show.name} staging slug`, await slugProblem("podcasts", DATABASES.staging, show.dlogosSlug.staging));
  }
  for (const key of SPEAKER_KEYS) {
    const d = ResearchDossierSchema.parse(JSON.parse(readFileSync(path.join(RESEARCH, `${key}.json`), "utf8")));
    const { prod, staging } = d.identity.dlogosSlug;
    report(`${key} prod slug`, await slugProblem("profiles", DATABASES.prod, prod));
    if (staging) report(`${key} staging slug`, await slugProblem("profiles", DATABASES.staging, staging));
    const images = new Set([
      d.identity.portraitUrl,
      ...d.appearances.map((a) => a.show.artworkUrl),
      ...d.causes.flatMap((c) => (c.org.logoUrl ? [c.org.logoUrl] : [])),
    ]);
    const videos = new Set([...d.appearances.flatMap((a) => (a.youtubeId ? [a.youtubeId] : [])), ...d.clips.map((c) => c.youtubeId)]);
    for (const url of images) report(`${key} image ${url}`, await imageProblem(url));
    for (const id of videos) report(`${key} video ${id}`, await videoProblem(id));
    console.log(`${key}: ${images.size} images and ${videos.size} videos checked`);
  }
  console.log(failures ? `${failures} problems` : "all media OK");
  process.exit(failures ? 1 : 0);
}

void main();
```

- [ ] **Step 3: Run it and repair what fails**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx tsx scripts/prototypes/check-speaker-media.ts
```

Expected after repairs: `all media OK`. Repair rules: a dead artwork URL → re-resolve it through the iTunes Search API; a dead logo → another verified source or `null`; a YouTube id that fails oEmbed → `null` on an appearance (it then links to its `url`), or replace or drop the clip (keeping at least 3). Re-run until clean.

- [ ] **Step 4: Spot-check facts against their sources**

For each speaker, open with WebFetch and confirm against the page: the `source.url` of appearance 1 and appearance 6; two briefing items (every item an agent listed as "less than sure" comes first); the first cause's `why.source.url` and its first `giving` source. Confirm the date, the numbers, and that each takeaway, summary or quote says what the source says. Fix any mismatch from the source, or remove the item (keeping the schema minimums; research a replacement where a minimum would break). Record the checked items and the outcome in a claudestate journal entry (`journal_log`, category DISCOVERY).

- [ ] **Step 5: Write the failing test**

Create `app/(app)/prototypes/speakers/_lib/__tests__/registry.test.ts`:

```ts
import { loadSection } from "../data";
import { mockIntegrityIssues } from "../integrity";
import { buildPageModel } from "../model";
import { isSpeakerKey, speakerEntry, voteSlug } from "../registry";
import { SPEAKER_KEYS } from "../schema";

const STAGING = "https://nlwezarmekvpiyifvudk.supabase.co";
const PROD = "https://dicjduxihmitmrniptqe.supabase.co";

describe("registry", () => {
  it("knows the four demo keys and nothing else", () => {
    expect(SPEAKER_KEYS).toEqual(["hassabis", "mamdani", "lebron", "musk"]);
    expect(isSpeakerKey("musk")).toBe(true);
    expect(isSpeakerKey("obama")).toBe(false);
    expect(isSpeakerKey("")).toBe(false);
  });

  it("picks the slug for the deployment's database", () => {
    const slug = { prod: "demis-hassabis-53f7d8", staging: "demis-hassabis-c089dd" };
    expect(voteSlug(slug, PROD)).toBe("demis-hassabis-53f7d8");
    expect(voteSlug(slug, STAGING)).toBe("demis-hassabis-c089dd");
    expect(voteSlug({ prod: "only-prod", staging: null }, STAGING)).toBe("only-prod");
  });

  it.each(SPEAKER_KEYS)("%s: the real dossier parses and the mock layer fits it", (key) => {
    const { research, mock } = speakerEntry(key);
    expect(research.key).toBe(key);
    expect(mockIntegrityIssues(research, mock)).toEqual([]);
  });
});

describe("buildPageModel", () => {
  it("computes the request's decisions once", () => {
    const model = buildPageModel("hassabis", { stream: "slow" }, STAGING);
    expect(model.profile).toBe("slow");
    expect(model.pagePath).toBe("/prototypes/speakers/hassabis");
    expect(model.voteHref).toContain("demis-hassabis-c089dd");
    expect(model.shareUrl.endsWith("/profiles/demis-hassabis-53f7d8")).toBe(true);
    expect(model.triad.conversations.count).toBe(model.research.appearances.length);
    expect(buildPageModel("hassabis", {}, PROD).voteHref).toContain("demis-hassabis-53f7d8");
  });

  it("locks the show too when a row's Vote is followed, in the deployment's database", () => {
    const staging = buildPageModel("hassabis", {}, STAGING).showVoteHref.dwarkesh;
    expect(staging).toContain("podcast=dwarkesh-podcast-9e1ec162");
    expect(staging).toContain("guest=demis-hassabis-c089dd");
    expect(buildPageModel("hassabis", {}, PROD).showVoteHref.dwarkesh).toContain("podcast=dwarkesh-podcast-417b8c2c");
    expect(Object.keys(buildPageModel("musk", {}, STAGING).showVoteHref)).toHaveLength(8);
  });
});

describe("loadSection", () => {
  it("answers at once when streaming is off", async () => {
    const model = buildPageModel("musk", { stream: "off" }, STAGING);
    expect((await loadSection(model, "fans")).fans).toHaveLength(10);
  });

  it("waits the section's staged delay first", async () => {
    jest.useFakeTimers();
    try {
      const model = buildPageModel("musk", {}, STAGING);
      let done = false;
      const pending = loadSection(model, "intelligence").then(() => {
        done = true;
      });
      await jest.advanceTimersByTimeAsync(2199);
      expect(done).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await pending;
      expect(done).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
```

- [ ] **Step 6: Run it to see it fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_lib/__tests__/registry' 2>&1 | tail -6
```

Expected: FAIL, `Cannot find module '../data'`.

- [ ] **Step 7: Write `_lib/registry.ts`**

```ts
import hassabisResearch from "../_data/research/hassabis.json";
import lebronResearch from "../_data/research/lebron.json";
import mamdaniResearch from "../_data/research/mamdani.json";
import muskResearch from "../_data/research/musk.json";
import { hassabisMock } from "../_data/mock/hassabis";
import { lebronMock } from "../_data/mock/lebron";
import { mamdaniMock } from "../_data/mock/mamdani";
import { muskMock } from "../_data/mock/musk";
import { MockLayerSchema, ResearchDossierSchema, SPEAKER_KEYS, type MockLayer, type ResearchDossier, type SpeakerKey } from "./schema";

export type SpeakerEntry = { research: ResearchDossier; mock: MockLayer };

const RAW: Record<SpeakerKey, { research: unknown; mock: unknown }> = {
  hassabis: { research: hassabisResearch, mock: hassabisMock },
  mamdani: { research: mamdaniResearch, mock: mamdaniMock },
  lebron: { research: lebronResearch, mock: lebronMock },
  musk: { research: muskResearch, mock: muskMock },
};

export function isSpeakerKey(value: string): value is SpeakerKey {
  return (SPEAKER_KEYS as readonly string[]).includes(value);
}

const parsed = new Map<SpeakerKey, SpeakerEntry>();

/** The speaker's dossier and mock layer, parsed once per process. A bad file throws: a test or build error, never a quiet wrong render. */
export function speakerEntry(key: SpeakerKey): SpeakerEntry {
  const hit = parsed.get(key);
  if (hit) return hit;
  const raw = RAW[key];
  const entry = { research: ResearchDossierSchema.parse(raw.research), mock: MockLayerSchema.parse(raw.mock) };
  parsed.set(key, entry);
  return entry;
}

const PROD_SUPABASE_REF = "dicjduxihmitmrniptqe";

/** The speaker's slug in this deployment's database: prod when NEXT_PUBLIC_SUPABASE_URL is the prod project, staging otherwise. */
export function voteSlug(slug: { prod: string; staging: string | null }, supabaseUrl: string): string {
  return supabaseUrl.includes(PROD_SUPABASE_REF) ? slug.prod : (slug.staging ?? slug.prod);
}
```

- [ ] **Step 8: Write `_lib/model.ts`**

```ts
import { SITE_URL } from "@/lib/seo";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { deriveTriad, type Triad } from "./derive";
import { speakerEntry, voteSlug } from "./registry";
import type { MockLayer, ResearchDossier, SpeakerKey } from "./schema";
import { parseStreamProfile, type StreamProfile } from "./stream";

export type PageModel = {
  key: SpeakerKey;
  research: ResearchDossier;
  mock: MockLayer;
  profile: StreamProfile;
  triad: Triad;
  pagePath: string;
  /** The real nominate flow, the speaker pre-filled for this deployment's database. */
  voteHref: string;
  /** Per requested show (keyed by its id): the flow with the speaker and that show both locked. */
  showVoteHref: Record<string, string>;
  /** The speaker's live profile on dlogos.xyz: this prototype route 404s there. */
  shareUrl: string;
};

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * Every page-level decision, computed once per request (migration doc §1.7). `supabaseUrl` is a
 * parameter only so tests can choose the database.
 */
export function buildPageModel(
  key: SpeakerKey,
  searchParams: SearchParams,
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
): PageModel {
  const { research, mock } = speakerEntry(key);
  const pagePath = `/prototypes/speakers/${key}`;
  const guest = voteSlug(research.identity.dlogosSlug, supabaseUrl);
  const flow = (podcast: string | null) => nominateFlowHref({ entry: "nominate", podcast, guest, returnTo: pagePath });
  return {
    key,
    research,
    mock,
    profile: parseStreamProfile(searchParams.stream),
    triad: deriveTriad(research, mock),
    pagePath,
    voteHref: flow(null),
    showVoteHref: Object.fromEntries(
      mock.requested.map((r) => [r.id, flow(r.show.dlogosSlug ? voteSlug(r.show.dlogosSlug, supabaseUrl) : null)]),
    ),
    shareUrl: `${SITE_URL}/profiles/${research.identity.dlogosSlug.prod}`,
  };
}
```

- [ ] **Step 9: Write `_lib/data.ts`**

```ts
import { lastHour, liveLines, sourceCount, type LastHour, type LiveLine } from "./derive";
import type { PageModel } from "./model";
import type {
  Appearance,
  Briefing,
  Campaign,
  Cause,
  Clip,
  Fan,
  MockLayer,
  RequestedShow,
  ResearchDossier,
  Topic,
} from "./schema";
import type { SectionId } from "./sections";
import { sectionDelayMs } from "./stream";

export type SectionData = {
  conversations: { appearances: Appearance[]; clips: Clip[]; clipShares: number[] };
  intelligence: { briefing: Briefing; sources: number; researchedAt: string };
  requested: { shows: RequestedShow[]; fans: Fan[] };
  topics: { topics: Topic[]; shows: RequestedShow[] };
  causes: { causes: Cause[]; campaigns: Campaign[]; shows: RequestedShow[] };
  fans: { fans: Fan[]; fanCount: number };
  live: { lines: LiveLine[]; lastHour: LastHour };
};

const PICK: { [S in SectionId]: (research: ResearchDossier, mock: MockLayer) => SectionData[S] } = {
  conversations: (r, m) => ({ appearances: r.appearances, clips: r.clips, clipShares: m.clipShares }),
  intelligence: (r) => ({ briefing: r.briefing, sources: sourceCount(r), researchedAt: r.researchedAt }),
  requested: (_r, m) => ({ shows: m.requested, fans: m.fans }),
  topics: (_r, m) => ({ topics: m.topics, shows: m.requested }),
  causes: (r, m) => ({ causes: r.causes, campaigns: m.campaigns, shows: m.requested }),
  fans: (_r, m) => ({ fans: m.fans, fanCount: m.fanCount }),
  live: (_r, m) => ({ lines: liveLines(m), lastHour: lastHour(m) }),
};

/**
 * A section's data after its staged delay (spec §5): the seam a real read would replace. The delay
 * exists so the skeletons are visible in a demo; it is zero with ?stream=off.
 */
export async function loadSection<S extends SectionId>(model: PageModel, section: S): Promise<SectionData[S]> {
  const ms = sectionDelayMs(section, model.profile);
  if (ms > 0) await new Promise<void>((resolve) => setTimeout(resolve, ms));
  return PICK[section](model.research, model.mock);
}
```

- [ ] **Step 10: Run the tests and the type check**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_lib' 2>&1 | tail -6 && npx tsc --noEmit -p tsconfig.json 2>&1 | tail -5
```

Expected: all six `_lib` suites pass (`Tests: 71 passed`); tsc prints nothing.

- [ ] **Step 11: Checkpoint**

No commit. The data layer is complete and verified against real sources.

---

### Task 8: The route, the visual foundation, the hero and the nav

**Files:**
- Create: `_components/endgame.module.css` (foundation; sections append later)
- Create: `_components/Bone.tsx`, `_components/ShowPlate.tsx`, `_components/PrototypeMark.tsx`, `_components/Orbit.tsx`, `_components/SharePreview.tsx`, `_components/Hero.tsx`, `_components/SpeakerNav.tsx`, `_components/SectionHead.tsx`
- Create: `_components/islands/ShareButton.tsx`
- Create: `_components/sections/Slots.tsx`
- Create: `[speaker]/page.tsx`
- Test: `_components/__tests__/ShowPlate.test.tsx`
- Modify (main checkout, not the worktree): `/Users/ankit/code/dLogos/.claude/launch.json` (one entry)

**Interfaces:**
- Consumes: `PageModel`, `buildPageModel`, `speakerEntry`, `isSpeakerKey` (Task 7); `orbitRiders`, `ORBIT_RINGS`, `SECTIONS` (Task 3); `sectionHeads`, `buildSpeakerJsonLd`, `previewRoutesEnabled` (Task 6); `formatDate`, `formatInt`, `formatUsdCompact` (Task 3).
- Produces: `Bone({ className })`; `ShowPlate({ show, size?, sizes?, alt?, className? })`; `PrototypeMark()`; `Orbit({ name, portraitUrl, shows })`; `Hero({ model })`; `SpeakerNav()`; `SectionHead({ id, title, muted })`; `ShareButton({ spec, preview, previewTitle, previewDescription, className? })`; `SectionSlots({ model })` with `REGISTRY: Partial<Record<SectionId, Entry>>` where `type Entry = { Body: (props: { model: PageModel }) => Promise<JSX.Element>; Skeleton: (props: { model: PageModel }) => JSX.Element; label: string }`. Every later section task adds one `REGISTRY` entry. CSS classes later tasks reuse: `container`, `card`, `meta`, `note`, `source`, `plate`, `portraitSpacer`, `portraitPhoto`, `portraitImg`, `h2Muted`, `bone`, `boneStack`, `boneLineS`, `boneLineM`, `boneLineL`, `boneTitle`, `reveal`, `failed`.

- [ ] **Step 1: Write the failing test**

Create `app/(app)/prototypes/speakers/_components/__tests__/ShowPlate.test.tsx`:

```tsx
import { render } from "@testing-library/react";
import { ShowPlate } from "../ShowPlate";

describe("ShowPlate", () => {
  it("draws the initials under the artwork, so a failed image never shows a broken icon", () => {
    const { container } = render(<ShowPlate show={{ name: "Acquired Podcast", artworkUrl: "https://example.com/a.jpg" }} />);
    expect(container.textContent).toContain("AP");
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("src")).toContain("image-proxy");
  });

  it("takes its size as a string custom property", () => {
    const { container } = render(<ShowPlate show={{ name: "Acquired", artworkUrl: "https://example.com/a.jpg" }} size={44} />);
    expect((container.firstChild as HTMLElement).style.getPropertyValue("--plate-size")).toBe("44px");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_components/__tests__/ShowPlate' 2>&1 | tail -6
```

Expected: FAIL, `Cannot find module '../ShowPlate'`.

- [ ] **Step 3: Write the CSS foundation**

Create `app/(app)/prototypes/speakers/_components/endgame.module.css`:

```css
/*
 * Speaker endgame prototype: the visual system (spec §4,
 * docs/superpowers/specs/2026-10-06-speaker-endgame-prototype-design.md).
 *
 * A brass-and-paper instrument on the delphi paper. Tokens follow
 * app/_shared/styles/explore.module.css (.root and its .dark twin); the motifs
 * (orbit, ticks, halo, shimmer, scan) are this page's own. Gold is for lines,
 * rings and large numerals only: gold ink on paper is 3.9:1, so small text stays ink.
 * The foundation comes first; each section appends its own block below it.
 */

/* ── Tokens ─────────────────────────────────────────────────────────── */

.root {
  --paper: #fbf6f0;
  --raised: #fdfaf5;
  --surface: #f3ece3;
  --ink: #251633;
  --ink-muted: #6f677e;
  --body-c: #5f566b;
  --hairline: rgba(52, 34, 73, 0.1);
  --hairline-strong: rgba(52, 34, 73, 0.2);
  --accent: #826bff;
  --accent-ink: #5b41d6;
  --gold-1: #947845;
  --gold-2: #ffcc5f;
  --gold-3: #e0c995;
  --gold-ring: linear-gradient(90deg, #947845, #ffcc5f, #e0c995);
  --gold-line: rgba(148, 120, 69, 0.45);
  --gold-line-soft: rgba(148, 120, 69, 0.2);
  --gold-glow: rgba(255, 204, 95, 0.34);
  --plate: linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9);
  --shadow: 0 1px 0 rgba(52, 34, 73, 0.04), 0 24px 60px -32px rgba(37, 22, 51, 0.28);
  --shadow-lift: 0 1px 0 rgba(52, 34, 73, 0.05), 0 34px 80px -30px rgba(37, 22, 51, 0.36);
  --bone: rgba(52, 34, 73, 0.07);
  --bone-hi: rgba(255, 204, 95, 0.26);
  --glass: color-mix(in srgb, #fbf6f0 84%, transparent);
  --ease: cubic-bezier(0.2, 0, 0, 1);
  --radius-card: 26px;

  font-family: var(--font-author, "Author"), "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: var(--ink);
  background: var(--paper);
  -webkit-font-smoothing: antialiased;
  color-scheme: light;
  overflow-x: clip;
}

:global(.dark) .root {
  --paper: #0e0b16;
  --raised: #161122;
  --surface: #1d1730;
  --ink: #f1ecf7;
  --ink-muted: #a89dba;
  --body-c: #c3b9d3;
  --hairline: rgba(255, 255, 255, 0.09);
  --hairline-strong: rgba(255, 255, 255, 0.18);
  --accent-ink: #b3a5ff;
  --gold-1: #e3bd6a;
  --gold-line: rgba(227, 189, 106, 0.5);
  --gold-line-soft: rgba(227, 189, 106, 0.22);
  --gold-glow: rgba(255, 204, 95, 0.16);
  --shadow: 0 1px 0 rgba(255, 255, 255, 0.03), 0 26px 60px -30px rgba(0, 0, 0, 0.75);
  --shadow-lift: 0 1px 0 rgba(255, 255, 255, 0.05), 0 34px 80px -28px rgba(0, 0, 0, 0.85), 0 0 46px -22px rgba(255, 204, 95, 0.22);
  --bone: rgba(255, 255, 255, 0.06);
  --bone-hi: rgba(255, 204, 95, 0.13);
  --glass: color-mix(in srgb, #0e0b16 80%, transparent);
  color-scheme: dark;
}

.root a:focus-visible,
.root button:focus-visible,
.root summary:focus-visible,
.root input:focus-visible + label {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
  border-radius: 10px;
}

/* ── Layout primitives ──────────────────────────────────────────────── */

.container {
  width: 100%;
  max-width: 1240px;
  margin: 0 auto;
  padding: 0 24px;
}

.card {
  border-radius: var(--radius-card);
  background: var(--raised);
  border: 1px solid var(--hairline);
  box-shadow: var(--shadow);
}

.meta {
  font-size: 13px;
  line-height: 1.4;
  color: var(--ink-muted);
}

.note {
  font-size: 14px;
  line-height: 1.5;
  color: var(--ink-muted);
}

.source {
  font-size: 13px;
  color: var(--ink-muted);
}

.source a {
  text-decoration: underline;
  text-decoration-color: var(--hairline-strong);
  text-underline-offset: 3px;
}

.source a:hover {
  color: var(--ink);
}

/* ── Hero ───────────────────────────────────────────────────────────── */

.hero {
  position: relative;
  overflow: hidden;
  isolation: isolate;
  padding: 40px 0 0;
}

.heroGrid {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background-image: linear-gradient(var(--hairline) 1px, transparent 1px), linear-gradient(90deg, var(--hairline) 1px, transparent 1px);
  background-size: 56px 56px;
  background-position: center -1px;
  -webkit-mask-image: radial-gradient(60% 55% at 50% 32%, #000 0%, transparent 78%);
  mask-image: radial-gradient(60% 55% at 50% 32%, #000 0%, transparent 78%);
  opacity: 0.6;
}

.heroLight {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background:
    radial-gradient(48% 42% at 50% 30%, var(--gold-glow), transparent 72%),
    radial-gradient(36% 28% at 50% 96%, rgba(130, 107, 255, 0.09), transparent 72%);
}

/* Ankit's ruling: one very subtle mark covers the mock dLogos layer. Keep it in every screenshot. */
.prototypeMark {
  position: absolute;
  top: 16px;
  right: 20px;
  z-index: 3;
  padding: 5px 9px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1;
  letter-spacing: 0.02em;
  color: var(--ink-muted);
  border: 1px solid var(--hairline);
  background: color-mix(in srgb, var(--paper) 72%, transparent);
  opacity: 0.72;
  pointer-events: none;
}

/* ── Orbit: a tilted 3D plane that turns while each plate counter-turns ── */

.stage {
  --rider-size: 56px;
  position: relative;
  width: min(620px, 100%);
  height: 380px;
  margin: 0 auto;
  perspective: 1400px;
  perspective-origin: 50% 46%;
  transform-style: preserve-3d;
}

.halo {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 380px;
  height: 380px;
  margin: -190px 0 0 -190px;
  border-radius: 50%;
  background: radial-gradient(circle, var(--gold-glow) 0%, transparent 64%);
  animation: haloBreathe 9s var(--ease) infinite alternate;
}

.plane {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 580px;
  height: 580px;
  margin: -290px 0 0 -290px;
  transform-style: preserve-3d;
  transform: rotateZ(-8deg) rotateX(66deg);
  pointer-events: none;
}

.spin {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  animation: spin 260s linear infinite;
}

.rings {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.ringLine {
  fill: none;
  stroke: var(--gold-line);
  stroke-width: 0.16;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: draw 1.8s var(--ease) forwards;
}

.ringLine:nth-of-type(2) {
  animation-delay: 0.15s;
}

.ringLine:nth-of-type(3) {
  animation-delay: 0.3s;
}

/* Astrolabe ticks: dashes on the outer ring; the stroke width is the tick's length. */
.ticks {
  fill: none;
  opacity: 0;
  animation: fadeIn 1.2s var(--ease) 0.8s forwards;
}

.ticksMinor {
  stroke: var(--gold-line);
  stroke-width: 1.4;
  stroke-dasharray: 0.3 2.318;
}

.ticksMajor {
  stroke: var(--gold-1);
  stroke-width: 3.2;
  stroke-dasharray: 0.5 25.68;
}

/* The counter-turn undoes the plane's tilt and spin exactly, so every plate faces the viewer. */
.rider {
  position: absolute;
  transform-style: preserve-3d;
  transform: translate(-50%, -50%) rotateZ(0deg) rotateX(-66deg) rotateZ(8deg);
  animation: counter 260s linear infinite;
}

.riderIn {
  display: block;
  opacity: 0;
  animation: riderIn 0.7s var(--ease) forwards;
}

.rider .plate {
  --plate-size: var(--rider-size);
}

.portrait {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 212px;
  height: 212px;
  margin: -106px 0 0 -106px;
  transform: translateZ(0.5px);
  border-radius: 50%;
  padding: 3px;
  background: var(--gold-ring);
  box-shadow: 0 34px 70px -30px rgba(148, 120, 69, 0.7), 0 0 0 12px color-mix(in srgb, var(--paper) 50%, transparent);
}

.portraitSpacer {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  padding: 3px;
  background: var(--paper);
}

.portraitPhoto {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  overflow: hidden;
  background: linear-gradient(135deg, rgba(120, 53, 15, 0.3), rgba(146, 64, 14, 0.2));
  color: var(--gold-1);
  font-size: 48px;
  font-weight: 600;
}

.portraitImg {
  object-fit: cover;
}

@keyframes haloBreathe {
  from {
    transform: scale(0.94);
    opacity: 0.8;
  }
  to {
    transform: scale(1.06);
    opacity: 1;
  }
}

@keyframes spin {
  from {
    transform: rotateZ(0deg);
  }
  to {
    transform: rotateZ(360deg);
  }
}

@keyframes counter {
  from {
    transform: translate(-50%, -50%) rotateZ(0deg) rotateX(-66deg) rotateZ(8deg);
  }
  to {
    transform: translate(-50%, -50%) rotateZ(-360deg) rotateX(-66deg) rotateZ(8deg);
  }
}

@keyframes riderIn {
  from {
    opacity: 0;
    transform: scale(0.6);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes draw {
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes fadeIn {
  to {
    opacity: 1;
  }
}

/* ── Show plate: PodcastGradientBorder's recipe, sized by --plate-size ── */

/* Corners scale with the plate, so a small plate never reads as a circle (circles are people). */
.plate {
  display: inline-block;
  flex-shrink: 0;
  width: var(--plate-size, 48px);
  height: var(--plate-size, 48px);
  border-radius: calc(var(--plate-size, 48px) * 0.28);
  padding: 2px;
  background: var(--plate);
  box-shadow: 0 10px 26px -14px rgba(109, 40, 217, 0.55);
}

.plateSpacer {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: calc(var(--plate-size, 48px) * 0.24);
  padding: 2px;
  background: var(--paper);
}

.plateArt {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  border-radius: calc(var(--plate-size, 48px) * 0.2);
  overflow: hidden;
  background: linear-gradient(135deg, #ede9fe, #ddd6fe);
}

.plateInitials {
  font-size: 11px;
  font-weight: 700;
  color: #5b21b6;
}

.plateImg {
  object-fit: cover;
}

/* ── Identity, triad, call to action ────────────────────────────────── */

.identity {
  position: relative;
  margin-top: 4px;
  text-align: center;
}

.domains {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-bottom: 18px;
}

.domain {
  padding: 7px 12px;
  border-radius: 999px;
  font-size: 13px;
  line-height: 1;
  color: var(--body-c);
  border: 1px solid var(--hairline-strong);
  background: color-mix(in srgb, var(--raised) 72%, transparent);
}

.name {
  font-size: clamp(46px, 7.4vw, 104px);
  line-height: 0.95;
  letter-spacing: -0.042em;
  font-weight: 560;
  text-wrap: balance;
}

.role {
  max-width: 680px;
  margin: 20px auto 0;
  font-size: clamp(16px, 1.45vw, 19px);
  line-height: 1.5;
  color: var(--body-c);
  text-wrap: pretty;
}

.triad {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  max-width: 1060px;
  margin: 48px auto 0;
  border-top: 1px solid var(--hairline);
}

.triadItem {
  position: relative;
  display: block;
  padding: 26px 28px 10px;
  border-left: 1px solid var(--hairline);
  transition: background-color 0.3s var(--ease);
}

.triadItem:first-child {
  border-left: 0;
}

.triadItem::before {
  content: "";
  position: absolute;
  top: -1px;
  left: 28px;
  width: 30px;
  height: 2px;
  background: linear-gradient(90deg, var(--gold-1), var(--gold-2));
}

.triadItem:hover {
  background: color-mix(in srgb, var(--raised) 80%, transparent);
}

.triadLabel {
  display: block;
  font-size: 14px;
  color: var(--ink-muted);
}

.triadValue {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin-top: 10px;
  font-size: clamp(36px, 4.4vw, 58px);
  line-height: 1;
  letter-spacing: -0.035em;
  font-weight: 520;
  font-variant-numeric: tabular-nums;
}

.triadUnit {
  font-size: 16px;
  letter-spacing: 0;
  font-weight: 450;
  color: var(--ink-muted);
}

.triadCaption {
  display: block;
  margin-top: 12px;
  font-size: 14px;
  line-height: 1.45;
  color: var(--body-c);
}

.ctaRow {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-top: 36px;
}

.cta {
  min-width: 200px;
}

/* ── Section nav ────────────────────────────────────────────────────── */

.nav {
  position: sticky;
  top: var(--shell-top, 0px);
  z-index: 30;
  margin-top: 64px;
  border-block: 1px solid var(--hairline);
  background: var(--glass);
  -webkit-backdrop-filter: saturate(1.4) blur(14px);
  backdrop-filter: saturate(1.4) blur(14px);
}

.navInner {
  display: flex;
  gap: 4px;
  overflow-x: auto;
  padding-block: 10px;
  scrollbar-width: none;
}

.navInner::-webkit-scrollbar {
  display: none;
}

.navLink {
  flex: 0 0 auto;
  padding: 10px 14px;
  border-radius: 999px;
  font-size: 14px;
  line-height: 1;
  white-space: nowrap;
  color: var(--body-c);
  transition:
    color 0.2s var(--ease),
    background-color 0.2s var(--ease);
}

.navLink:hover {
  color: var(--ink);
  background: var(--surface);
}

/* ── Sections ───────────────────────────────────────────────────────── */

.section {
  padding-top: 112px;
  scroll-margin-top: calc(var(--shell-top, 0px) + 72px);
}

.section:last-of-type {
  padding-bottom: 128px;
}

.sectionHead {
  margin-bottom: 40px;
}

.h2 {
  max-width: 900px;
  font-size: clamp(30px, 4.1vw, 54px);
  line-height: 1.04;
  letter-spacing: -0.03em;
  font-weight: 560;
  text-wrap: balance;
}

.h2Muted {
  color: var(--ink-muted);
}

.subhead {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
  margin: 64px 0 20px;
}

.h3 {
  font-size: 21px;
  line-height: 1.2;
  letter-spacing: -0.012em;
  font-weight: 600;
}

.failed {
  padding: 22px;
  border-radius: 18px;
  border: 1px dashed var(--hairline-strong);
  font-size: 14px;
  color: var(--ink-muted);
}

/* ── Skeleton bones and the streamed entrance ───────────────────────── */

.bone {
  display: block;
  border-radius: 10px;
  background: linear-gradient(100deg, var(--bone) 30%, var(--bone-hi) 50%, var(--bone) 70%) 0 0 / 300% 100%;
  animation: shimmer 1.8s linear infinite;
}

.boneStack {
  display: grid;
  flex: 1;
  gap: 9px;
  min-width: 0;
}

.boneLineS {
  width: 30%;
  height: 12px;
  border-radius: 999px;
}

.boneLineM {
  width: 58%;
  height: 12px;
  border-radius: 999px;
}

.boneLineL {
  width: 92%;
  height: 12px;
  border-radius: 999px;
}

.boneTitle {
  width: 78%;
  height: 26px;
  border-radius: 8px;
}

/* A streamed section "focuses in" when it replaces its skeleton. */
.reveal {
  animation: focusIn 0.8s var(--ease) both;
}

@keyframes shimmer {
  from {
    background-position: 100% 0;
  }
  to {
    background-position: 0 0;
  }
}

@keyframes focusIn {
  from {
    opacity: 0;
    transform: translateY(14px);
    filter: blur(6px);
  }
  to {
    opacity: 1;
    transform: none;
    filter: none;
  }
}

/* ── Phone ──────────────────────────────────────────────────────────── */

@media (max-width: 720px) {
  .triad {
    margin-top: 32px;
  }

  .triadItem {
    padding: 18px 8px 4px;
    text-align: center;
  }

  .triadItem::before {
    left: 50%;
    width: 24px;
    margin-left: -12px;
  }

  .triadLabel {
    font-size: 12px;
  }

  .triadValue {
    flex-direction: column;
    align-items: center;
    gap: 2px;
    font-size: 27px;
  }

  .triadUnit {
    font-size: 12px;
  }

  .triadCaption {
    display: none;
  }
}

@media (max-width: 640px) {
  .container {
    padding: 0 16px;
  }

  .stage {
    --rider-size: 40px;
    height: 290px;
    perspective: 1000px;
  }

  .plane {
    width: 360px;
    height: 360px;
    margin: -180px 0 0 -180px;
  }

  .halo {
    width: 270px;
    height: 270px;
    margin: -135px 0 0 -135px;
  }

  .portrait {
    width: 150px;
    height: 150px;
    margin: -75px 0 0 -75px;
  }

  .portraitPhoto {
    font-size: 34px;
  }

  /* Two rings on a phone (spec §4): the inner ring would ride under the portrait. */
  .ringLine:nth-of-type(3),
  .rider[data-ring="2"] {
    display: none;
  }

  .cta {
    flex: 1 1 100%;
  }

  .section {
    padding-top: 72px;
  }

  .section:last-of-type {
    padding-bottom: 88px;
  }
}

/* ── Reduced motion: everything lands in its finished state, delays included (g109) ── */

@media (prefers-reduced-motion: reduce) {
  .root *,
  .root *::before,
  .root *::after {
    animation-duration: 0.001ms !important;
    animation-delay: 0s !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    transition-delay: 0s !important;
  }

  .spin,
  .rider,
  .halo {
    animation: none !important;
  }
}
```

- [ ] **Step 4: Write `_components/Bone.tsx`**

```tsx
import { cn } from "@/utils/utils";
import s from "./endgame.module.css";

/** A shimmering placeholder shaped by its class. Every section skeleton is built from these. */
export function Bone({ className }: { className?: string }) {
  return <span className={cn(s.bone, className)} aria-hidden />;
}
```

- [ ] **Step 5: Write `_components/ShowPlate.tsx`**

```tsx
import type { CSSProperties } from "react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { resolveAvatarSrc, twoInitials } from "@/app/_shared/primitives/avatars";
import { cn } from "@/utils/utils";
import type { ShowRef } from "../_lib/schema";
import s from "./endgame.module.css";

/**
 * A show's artwork in the house violet plate (PodcastGradientBorder's recipe), sized by
 * --plate-size. The initials are always drawn underneath, so a failed image shows them.
 */
export function ShowPlate({
  show,
  size,
  sizes = "96px",
  alt = "",
  className,
}: {
  show: ShowRef;
  size?: number;
  sizes?: string;
  alt?: string;
  className?: string;
}) {
  const src = resolveAvatarSrc(show.artworkUrl);
  const style = size ? ({ "--plate-size": `${size}px` } as CSSProperties) : undefined;
  return (
    <span className={cn(s.plate, className)} style={style}>
      <span className={s.plateSpacer}>
        <span className={s.plateArt}>
          <span className={s.plateInitials} aria-hidden>
            {twoInitials(show.name)}
          </span>
          {src ? <AvatarPhoto src={src} alt={alt} fill sizes={sizes} className={s.plateImg} /> : null}
        </span>
      </span>
    </span>
  );
}
```

- [ ] **Step 6: Run the ShowPlate test to see it pass**

Same command as Step 2. Expected: `Tests: 2 passed`.

- [ ] **Step 7: Write `_components/PrototypeMark.tsx`**

```tsx
import s from "./endgame.module.css";

/** Ankit's ruling (2026-10-06): one very subtle mark covers the mock dLogos layer on these pages. */
export function PrototypeMark() {
  return (
    <span className={s.prototypeMark} data-prototype-mark>
      Prototype
    </span>
  );
}
```

- [ ] **Step 8: Write `_components/Orbit.tsx`**

```tsx
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { resolveAvatarSrc, twoInitials } from "@/app/_shared/primitives/avatars";
import { ORBIT_RINGS, orbitRiders } from "../_lib/orbit";
import type { ShowRef } from "../_lib/schema";
import { ShowPlate } from "./ShowPlate";
import s from "./endgame.module.css";

/**
 * The hero's signature (spec §4): the gold-ring portrait at the centre of a tilted orbital
 * plane, the shows of recent appearances riding three rings. Pure CSS 3D: the plane turns
 * (.spin) and every rider counter-turns (.rider), so plates face the viewer and the far side of
 * each ring passes behind the portrait. Decorative: Conversations lists the same shows.
 */
export function Orbit({ name, portraitUrl, shows }: { name: string; portraitUrl: string; shows: ShowRef[] }) {
  const riders = orbitRiders(shows);
  const photo = resolveAvatarSrc(portraitUrl);
  return (
    <div className={s.stage}>
      <div className={s.halo} aria-hidden />
      <div className={s.plane} aria-hidden>
        <div className={s.spin} data-orbit-spin>
          <svg className={s.rings} viewBox="0 0 100 100" focusable="false">
            {ORBIT_RINGS.map((r) => (
              <circle key={r} className={s.ringLine} cx="50" cy="50" r={r * 100} pathLength={1} />
            ))}
            <circle className={`${s.ticks} ${s.ticksMinor}`} cx="50" cy="50" r="50" />
            <circle className={`${s.ticks} ${s.ticksMajor}`} cx="50" cy="50" r="50" />
          </svg>
          {riders.map((rider) => (
            <span key={rider.key} className={s.rider} data-ring={rider.ring} style={{ left: rider.left, top: rider.top }}>
              <span className={s.riderIn} style={{ animationDelay: `${rider.delayMs}ms` }}>
                <ShowPlate show={rider.show} sizes="56px" />
              </span>
            </span>
          ))}
        </div>
      </div>
      <div className={s.portrait}>
        <div className={s.portraitSpacer}>
          <div className={s.portraitPhoto}>
            <span aria-hidden>{twoInitials(name)}</span>
            {photo ? (
              <AvatarPhoto
                src={photo}
                alt={name}
                fill
                sizes="(max-width: 640px) 150px, 212px"
                fetchPriority="high"
                loading="eager"
                className={s.portraitImg}
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 9: Write `_components/SharePreview.tsx`**

```tsx
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { resolveAvatarSrc } from "@/app/_shared/primitives/avatars";

/**
 * The share sheet's 1.91:1 card. Inline styles on purpose: the sheet portals to <body>, outside
 * this page's .root, where module tokens would not resolve (gotchas g106, g216).
 */
export function SharePreview({ name, role, portraitUrl }: { name: string; role: string; portraitUrl: string }) {
  const photo = resolveAvatarSrc(portraitUrl);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 22,
        width: "100%",
        height: "100%",
        padding: "24px 28px",
        background: "radial-gradient(70% 90% at 20% 30%, rgba(255, 204, 95, 0.35), transparent 70%), #fbf6f0",
        color: "#251633",
        fontFamily: 'var(--font-author, "Author"), sans-serif',
      }}
    >
      <div
        style={{
          flexShrink: 0,
          width: 104,
          height: 104,
          borderRadius: "50%",
          padding: 3,
          background: "linear-gradient(90deg, #947845, #ffcc5f, #e0c995)",
        }}
      >
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            borderRadius: "50%",
            overflow: "hidden",
            border: "3px solid #fbf6f0",
            background: "#f3ece3",
          }}
        >
          {photo ? <AvatarPhoto src={photo} alt="" fill sizes="104px" style={{ objectFit: "cover" }} /> : null}
        </div>
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.1 }}>{name}</div>
        <div style={{ marginTop: 8, fontSize: 14, lineHeight: 1.45, color: "#5f566b" }}>{role}</div>
      </div>
    </div>
  );
}
```

- [ ] **Step 10: Write `_components/islands/ShareButton.tsx`**

```tsx
"use client";

import { useCallback, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Share2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { cn } from "@/utils/utils";
import type { ShareSheetSpec } from "@/app/_shared/share/ShareSheet";

// The sheet, and useShare behind it, load on the first click, not with the page.
const ShareSheet = dynamic(() => import("@/app/_shared/share/ShareSheet").then((m) => m.ShareSheet), { ssr: false });

/**
 * Share through the app's one chokepoint: ShareSheet → useShare → the share_v1:* capture. The link
 * is the speaker's live profile on dlogos.xyz, since this prototype route 404s there.
 */
export function ShareButton({
  spec,
  preview,
  previewTitle,
  previewDescription,
  className,
}: {
  spec: ShareSheetSpec;
  preview: ReactNode;
  previewTitle: string;
  previewDescription: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" onClick={show} className={cn(buttonVariants({ variant: "secondary", size: "lg" }), className)}>
        <Share2 className="h-4 w-4" aria-hidden />
        Share
      </button>
      {open ? (
        <ShareSheet
          label="Share speaker"
          spec={spec}
          preview={preview}
          previewTitle={previewTitle}
          previewDescription={previewDescription}
          onClose={hide}
        />
      ) : null}
    </>
  );
}
```

- [ ] **Step 11: Write `_components/Hero.tsx`**

```tsx
import Link from "next/link";
import { ChevronUp } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { cn } from "@/utils/utils";
import { formatDate, formatInt, formatUsdCompact } from "../_lib/format";
import type { PageModel } from "../_lib/model";
import { Orbit } from "./Orbit";
import { PrototypeMark } from "./PrototypeMark";
import { SharePreview } from "./SharePreview";
import { ShareButton } from "./islands/ShareButton";
import s from "./endgame.module.css";

/**
 * The hero (spec §3): the gold-ring portrait in its orbit, who they are, and the triad (what they
 * have said, where fans want them, what they back), each a jump to its section. It renders from
 * the dossier at once; nothing here waits on a section.
 */
export function Hero({ model }: { model: PageModel }) {
  const { identity, appearances } = model.research;
  const { triad } = model;
  return (
    <section id="overview" className={s.hero} aria-labelledby="speaker-name">
      <div className={s.heroGrid} aria-hidden />
      <div className={s.heroLight} aria-hidden />
      <PrototypeMark />
      <div className={s.container}>
        <Orbit name={identity.name} portraitUrl={identity.portraitUrl} shows={appearances.map((a) => a.show)} />
        <div className={s.identity}>
          <ul className={s.domains} aria-label="Domains">
            {identity.domains.map((domain) => (
              <li key={domain} className={s.domain}>
                {domain}
              </li>
            ))}
          </ul>
          <h1 id="speaker-name" className={s.name}>
            {identity.name}
          </h1>
          <p className={s.role}>{identity.role}</p>
        </div>
        <nav className={s.triad} aria-label="At a glance">
          <a href="#conversations" className={s.triadItem}>
            <span className={s.triadLabel}>Conversations</span>
            <span className={s.triadValue}>
              {triad.conversations.count}
              <span className={s.triadUnit}>appearances</span>
            </span>
            <span className={s.triadCaption}>
              Latest: {triad.conversations.latestShow}, {formatDate(triad.conversations.latestDate)}
            </span>
          </a>
          <a href="#requested" className={s.triadItem}>
            <span className={s.triadLabel}>Requested</span>
            <span className={s.triadValue}>
              {formatInt(triad.requested.votes)}
              <span className={s.triadUnit}>votes</span>
            </span>
            <span className={s.triadCaption}>
              On {triad.requested.shows} shows. Most wanted on {triad.requested.topShow}.
            </span>
          </a>
          <a href="#causes" className={s.triadItem}>
            <span className={s.triadLabel}>Causes</span>
            <span className={s.triadValue}>
              {formatUsdCompact(triad.causes.raisedUsd)}
              <span className={s.triadUnit}>raised</span>
            </span>
            <span className={s.triadCaption}>
              For {triad.causes.count} causes, through {triad.causes.campaigns} dLogos campaigns.
            </span>
          </a>
        </nav>
        <div className={s.ctaRow}>
          <Link href={model.voteHref} prefetch={false} className={cn(buttonVariants({ variant: "primary", size: "lg" }), s.cta)}>
            <ChevronUp className="h-4 w-4" aria-hidden />
            Vote for {identity.firstName}
          </Link>
          <ShareButton
            className={s.cta}
            spec={{
              url: model.shareUrl,
              text: `${identity.name} on dLogos: the conversations, the causes, and where fans want ${identity.firstName} next.`,
              title: identity.name,
              target: { kind: "profile", profileType: "speaker", profileSlug: identity.dlogosSlug.prod, xHandle: identity.xHandle ?? undefined },
              surface: "speaker_endgame_prototype",
            }}
            preview={<SharePreview name={identity.name} role={identity.role} portraitUrl={identity.portraitUrl} />}
            previewTitle={identity.name}
            previewDescription={identity.role}
          />
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 12: Write `_components/SpeakerNav.tsx` and `_components/SectionHead.tsx`**

`SpeakerNav.tsx`:

```tsx
import { cn } from "@/utils/utils";
import { SECTIONS } from "../_lib/sections";
import s from "./endgame.module.css";

/** The sticky section nav: plain anchors under the shell's top bar (--shell-top). */
export function SpeakerNav() {
  return (
    <nav className={s.nav} aria-label="Sections">
      <div className={cn(s.container, s.navInner)}>
        {SECTIONS.map(({ id, nav }) => (
          <a key={id} href={`#${id}`} className={s.navLink}>
            {nav}
          </a>
        ))}
      </div>
    </nav>
  );
}
```

`SectionHead.tsx`:

```tsx
import s from "./endgame.module.css";

/** A section's two-tone head; its id labels the section. Rendered outside Suspense, so it never waits. */
export function SectionHead({ id, title, muted }: { id: string; title: string; muted: string }) {
  return (
    <div className={s.sectionHead}>
      <h2 id={`${id}-title`} className={s.h2}>
        {title} <span className={s.h2Muted}>{muted}</span>
      </h2>
    </div>
  );
}
```

- [ ] **Step 13: Write `_components/sections/Slots.tsx`**

```tsx
import { Suspense, type JSX } from "react";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import { sectionHeads } from "../../_lib/copy";
import type { PageModel } from "../../_lib/model";
import { SECTIONS, type SectionId } from "../../_lib/sections";
import { SectionHead } from "../SectionHead";
import s from "../endgame.module.css";

type Entry = {
  Body: (props: { model: PageModel }) => Promise<JSX.Element>;
  Skeleton: (props: { model: PageModel }) => JSX.Element;
  label: string;
};

/** Section id → body and skeleton. Each section task adds its entry; an id without one renders nothing yet. */
const REGISTRY: Partial<Record<SectionId, Entry>> = {};

/**
 * Every section in page order: its anchor, its head (at once, from the dossier), and its body
 * behind an error boundary and a Suspense boundary whose fallback is shaped like the body.
 */
export function SectionSlots({ model }: { model: PageModel }) {
  const heads = sectionHeads(model.research, model.mock);
  return (
    <>
      {SECTIONS.map(({ id }) => {
        const entry = REGISTRY[id];
        if (!entry) return null;
        const { Body, Skeleton, label } = entry;
        return (
          <section key={id} id={id} className={s.section} aria-labelledby={`${id}-title`}>
            <div className={s.container}>
              <SectionHead id={id} {...heads[id]} />
              <SectionErrorBoundary
                sectionId={id}
                fallback={<p className={s.failed}>{label} could not load. The rest of the page is unaffected.</p>}
              >
                <Suspense fallback={<Skeleton model={model} />}>
                  <Body model={model} />
                </Suspense>
              </SectionErrorBoundary>
            </div>
          </section>
        );
      })}
    </>
  );
}
```

- [ ] **Step 14: Write `[speaker]/page.tsx`**

```tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { JsonLd } from "@/app/_shared/primitives/JsonLd";
import { HexagonGradientDefs } from "@/app/_shared/primitives/avatars";
import { previewRoutesEnabled } from "../_lib/gate";
import { buildSpeakerJsonLd } from "../_lib/jsonld";
import { buildPageModel } from "../_lib/model";
import { isSpeakerKey, speakerEntry } from "../_lib/registry";
import { Hero } from "../_components/Hero";
import { SpeakerNav } from "../_components/SpeakerNav";
import { SectionSlots } from "../_components/sections/Slots";
import s from "../_components/endgame.module.css";

/**
 * SPEAKER ENDGAME PROTOTYPE (spec: docs/superpowers/specs/2026-10-06-speaker-endgame-prototype-design.md).
 * The endgame of the speaker page, for investor demos: the real external record (sourced) and a
 * mock dLogos layer, covered by one Prototype mark. Preview-gated (a real 404 on dlogos.xyz) and
 * noindex. The hero renders at once; each section streams behind a skeleton shaped like it, staged
 * by ?stream=off|normal|slow. The gate is a lookup in code, so an unknown key is a real HTTP 404
 * and the route needs no loading.tsx (gotcha g240).
 */

export const dynamic = "force-dynamic";

type RouteProps = {
  params: Promise<{ speaker: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { speaker } = await params;
  if (!previewRoutesEnabled() || !isSpeakerKey(speaker)) return { title: "Not found" };
  const { identity } = speakerEntry(speaker).research;
  return pageMetadata({
    title: `${identity.name}: conversations, causes and fan demand | dLogos`,
    // The role goes last: the schema does not require it to end in a full stop, and here that is harmless.
    description: `Recent conversations, the latest briefing, where fans want ${identity.firstName} next, and the causes ${identity.firstName} backs. ${identity.role}`,
    url: `${SITE_URL}/prototypes/speakers/${speaker}`,
    image: identity.portraitUrl,
    robots: "noindex, nofollow",
  });
}

export default async function SpeakerEndgamePage({ params, searchParams }: RouteProps) {
  if (!previewRoutesEnabled()) notFound();
  const [{ speaker }, query] = await Promise.all([params, searchParams]);
  if (!isSpeakerKey(speaker)) notFound();
  const model = buildPageModel(speaker, query);
  return (
    <main className={s.root} data-speaker={speaker}>
      <HexagonGradientDefs />
      <JsonLd graph={buildSpeakerJsonLd(model.research, `${SITE_URL}${model.pagePath}`)} />
      <Hero model={model} />
      <SpeakerNav />
      <SectionSlots model={model} />
    </main>
  );
}
```

- [ ] **Step 15: Type-check**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx tsc --noEmit -p tsconfig.json 2>&1 | tail -5
```

Expected: no output.

- [ ] **Step 16: Add a dev-server entry and look at the hero**

Read `/Users/ankit/code/dLogos/.claude/launch.json` (the main checkout's; the Browser pane only reads that one, gotcha g251), then add this entry to its `configurations` array, matching the existing entries' format:

```json
{
  "name": "speaker-endgame",
  "runtimeExecutable": "/Users/ankit/.nvm/versions/node/v22.19.0/bin/node",
  "runtimeArgs": [
    "/Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame/node_modules/next/dist/bin/next",
    "dev",
    "/Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame",
    "-p",
    "3264"
  ],
  "env": { "NEXT_DIST_DIR": ".next-endgame-dev" },
  "port": 3264
}
```

Start it with `preview_start { name: "speaker-endgame" }`, then check the gate and the 404 (the site password gate needs the `site-access=granted` cookie):

```bash
curl -s -o /dev/null -w "%{http_code}\n" -b "site-access=granted" "http://localhost:3264/prototypes/speakers/obama"; curl -s -b "site-access=granted" "http://localhost:3264/prototypes/speakers/hassabis?stream=off" | grep -o 'data-prototype-mark\|<h1[^>]*>[^<]*\|noindex' | sort -u
```

Expected: `404`, then the `h1` with "Demis Hassabis", `data-prototype-mark` and `noindex`. Then navigate the pane to `http://localhost:3264/prototypes/speakers/hassabis`, take a screenshot, and check the console has no errors (`read_console_messages`, fresh tab per gotcha g83). The orbit, portrait, name, role, triad, Vote and Share must render; the sections are not wired yet.

- [ ] **Step 17: Checkpoint**

No commit. The page shell renders; every following task adds one section to `REGISTRY`.

---

### Task 9: Conversations

**Files:**
- Create: `_components/sections/Conversations.tsx`, `_components/islands/ClipPlayer.tsx`
- Modify: `_components/endgame.module.css` (append the block below)
- Modify: `_components/sections/Slots.tsx` (one import, one registry entry)
- Test: `_components/__tests__/Conversations.test.tsx`

**Interfaces:**
- Consumes: `loadSection` (Task 7); `topMoments`, `rankClips` (Task 4); format helpers (Task 3); `ShowPlate`, `Bone` (Task 8).
- Produces: `ConversationsBody({ model }): Promise<JSX.Element>`, `ConversationsSkeleton(): JSX.Element`, `ClipPlayer({ youtubeId, startSec, title, thumbSrc, featured? })`.

- [ ] **Step 1: Write the failing test**

Create `app/(app)/prototypes/speakers/_components/__tests__/Conversations.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { buildPageModel } from "../../_lib/model";
import { youtubeWatchUrl } from "../../_lib/format";
import { ConversationsBody } from "../sections/Conversations";
import { ClipPlayer } from "../islands/ClipPlayer";

const STAGING = "https://nlwezarmekvpiyifvudk.supabase.co";

describe("ConversationsBody", () => {
  it("gives every clip and the featured episode a plain link out, beside the player", async () => {
    const model = buildPageModel("musk", { stream: "off" }, STAGING);
    render(await ConversationsBody({ model }));
    for (const clip of model.research.clips) {
      const hrefs = screen.getAllByRole("link", { name: clip.title }).map((a) => a.getAttribute("href"));
      expect(hrefs).toContain(youtubeWatchUrl(clip.youtubeId, clip.startSec));
    }
    const featured = model.research.appearances[0];
    const featuredHrefs = screen.getAllByRole("link", { name: featured.title }).map((a) => a.getAttribute("href"));
    expect(featuredHrefs).toContain(featured.url);
  });

  it("lists every appearance in the rail", async () => {
    const model = buildPageModel("hassabis", { stream: "off" }, STAGING);
    render(await ConversationsBody({ model }));
    expect(screen.getByRole("list", { name: "Recent appearances" }).children).toHaveLength(model.research.appearances.length);
  });
});

describe("ClipPlayer", () => {
  it("loads the player only when asked, from youtube-nocookie, at the given second", () => {
    render(<ClipPlayer youtubeId="abcdefghijk" startSec={95} title="A clip" thumbSrc={null} />);
    expect(document.querySelector("iframe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Play: A clip" }));
    expect(document.querySelector("iframe")?.getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1&rel=0&start=95",
    );
  });
});
```

- [ ] **Step 2: Run it to see it fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_components/__tests__/Conversations' 2>&1 | tail -6
```

Expected: FAIL, `Cannot find module '../sections/Conversations'`.

- [ ] **Step 3: Write `_components/islands/ClipPlayer.tsx`**

```tsx
"use client";

import { useCallback, useState } from "react";
import { Play } from "lucide-react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { cn } from "@/utils/utils";
import s from "../endgame.module.css";

/**
 * A YouTube video as a still until someone asks for it (spec §5): the iframe, and all of YouTube's
 * player, loads only on click, from youtube-nocookie.com, at the given second.
 */
export function ClipPlayer({
  youtubeId,
  startSec,
  title,
  thumbSrc,
  featured = false,
}: {
  youtubeId: string;
  startSec: number;
  title: string;
  thumbSrc: string | null;
  featured?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const play = useCallback(() => setPlaying(true), []);
  return (
    <div className={cn(s.player, featured && s.playerFeatured)}>
      {playing ? (
        <iframe
          className={s.playerFrame}
          src={`https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&rel=0&start=${startSec}`}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      ) : (
        <button type="button" className={s.playerButton} onClick={play} aria-label={`Play: ${title}`}>
          {thumbSrc ? (
            <AvatarPhoto
              src={thumbSrc}
              alt=""
              fill
              sizes={featured ? "(max-width: 900px) 100vw, 700px" : "(max-width: 640px) 100vw, 340px"}
              className={s.playerThumb}
            />
          ) : null}
          <span className={s.playerShade} aria-hidden />
          <span className={s.playerGlyph} aria-hidden>
            <Play className="h-7 w-7" fill="currentColor" />
          </span>
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Write `_components/sections/Conversations.tsx`**

```tsx
import { ArrowUpRight, Play } from "lucide-react";
import { resolveAvatarSrc } from "@/app/_shared/primitives/avatars";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { rankClips, topMoments } from "../../_lib/derive";
import {
  formatClock,
  formatDate,
  formatDuration,
  formatInt,
  numberWord,
  youtubeThumbUrl,
  youtubeWatchUrl,
} from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import type { Appearance } from "../../_lib/schema";
import { Bone } from "../Bone";
import { ShowPlate } from "../ShowPlate";
import { ClipPlayer } from "../islands/ClipPlayer";
import s from "../endgame.module.css";

const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

/** The appearance on YouTube at a second when it has a video there, else its episode page. */
function watchUrl(a: Appearance, atSec = 0): string {
  return a.youtubeId ? youtubeWatchUrl(a.youtubeId, atSec) : a.url;
}

function Featured({ appearance: a }: { appearance: Appearance }) {
  return (
    <article className={cn(s.featured, s.card)} aria-labelledby="featured-title">
      <div className={s.featuredMedia}>
        {a.youtubeId ? (
          <ClipPlayer
            youtubeId={a.youtubeId}
            startSec={0}
            title={a.title}
            thumbSrc={resolveAvatarSrc(youtubeThumbUrl(a.youtubeId))}
            featured
          />
        ) : (
          <a className={s.featuredArt} href={a.url} {...EXTERNAL} aria-label={`Listen to ${a.title}`}>
            <ShowPlate show={a.show} size={160} sizes="160px" />
          </a>
        )}
      </div>
      <div className={s.featuredBody}>
        <div className={s.showLine}>
          <ShowPlate show={a.show} size={48} sizes="48px" />
          <div className={s.showText}>
            <p className={s.showName}>{a.show.name}</p>
            <p className={s.meta}>
              <time dateTime={a.date}>{formatDate(a.date)}</time> · {formatDuration(a.durationSec)}
            </p>
          </div>
        </div>
        <h3 id="featured-title" className={s.epTitle}>
          <a href={a.url} {...EXTERNAL}>
            {a.title}
          </a>
        </h3>
        <ol className={s.takeaways}>
          {a.takeaways.map((takeaway, i) => (
            <li key={takeaway} className={s.takeaway}>
              <span className={s.takeawayNum}>{String(i + 1).padStart(2, "0")}</span>
              <span>{takeaway}</span>
            </li>
          ))}
        </ol>
        {a.moments.length > 0 ? (
          <div className={s.momentChips}>
            {a.moments.map((m) => (
              <a key={m.atSec} className={s.momentChip} href={watchUrl(a, m.atSec)} {...EXTERNAL}>
                <span className={s.momentChipTime}>{formatClock(m.atSec)}</span>
                {m.label}
              </a>
            ))}
          </div>
        ) : null}
        <p className={s.source}>
          Source:{" "}
          <a href={a.source.url} {...EXTERNAL}>
            {a.source.publisher}
          </a>
        </p>
      </div>
    </article>
  );
}

function RailCard({ appearance: a }: { appearance: Appearance }) {
  return (
    <li className={s.railCard}>
      <div className={s.showLine}>
        <ShowPlate show={a.show} size={44} sizes="44px" />
        <div className={s.showText}>
          <p className={s.showName}>{a.show.name}</p>
          <p className={s.meta}>
            <time dateTime={a.date}>{formatDate(a.date)}</time> · {formatDuration(a.durationSec)}
          </p>
        </div>
      </div>
      <h4 className={s.railTitle}>{a.title}</h4>
      <details className={s.details}>
        <summary className={s.summary}>Three takeaways</summary>
        <ol className={s.takeawaysSmall}>
          {a.takeaways.map((takeaway) => (
            <li key={takeaway}>{takeaway}</li>
          ))}
        </ol>
      </details>
      <a className={s.watch} href={watchUrl(a)} {...EXTERNAL} aria-label={`${a.youtubeId ? "Watch" : "Listen to"} ${a.title}`}>
        {a.youtubeId ? "Watch" : "Listen"} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
      </a>
    </li>
  );
}

/** Conversations (spec §3): the latest appearance in depth, the last ten on a timeline, the moments, the clips. */
export async function ConversationsBody({ model }: { model: PageModel }) {
  const { appearances, clips, clipShares } = await loadSection(model, "conversations");
  const moments = topMoments(appearances);
  const ranked = rankClips(clips, clipShares);
  return (
    <div className={s.reveal} data-section-body>
      <Featured appearance={appearances[0]} />

      <div className={s.subhead}>
        <h3 className={s.h3}>The last {numberWord(appearances.length)}</h3>
        <p className={s.note}>Newest first. Takeaways written by our research agent from each episode.</p>
      </div>
      <ol className={s.rail} aria-label="Recent appearances">
        {appearances.map((a) => (
          <RailCard key={a.id} appearance={a} />
        ))}
      </ol>

      {moments.length > 0 ? (
        <>
          <div className={s.subhead}>
            <h3 className={s.h3}>Top moments</h3>
            <p className={s.note}>Each one opens at the second it happens.</p>
          </div>
          <ul className={s.moments}>
            {moments.map(({ appearance, moment }) => (
              <li key={`${appearance.id}-${moment.atSec}`} className={cn(s.momentCard, s.card)}>
                <span className={s.momentTime}>{formatClock(moment.atSec)}</span>
                {moment.quote ? <blockquote className={s.momentQuote}>{moment.quote}</blockquote> : null}
                <p className={moment.quote ? s.momentContext : s.momentLabel}>{moment.label}</p>
                <div className={s.momentFoot}>
                  <span>
                    {appearance.show.name}, {formatDate(appearance.date)}
                  </span>
                  <a
                    className={s.playFrom}
                    href={watchUrl(appearance, moment.atSec)}
                    {...EXTERNAL}
                    aria-label={`Play ${appearance.show.name} from ${formatClock(moment.atSec)}`}
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden /> Play from here
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <div className={s.subhead}>
        <h3 className={s.h3}>Most shared clips</h3>
        <p className={s.note}>Shares on dLogos this month.</p>
      </div>
      <ul className={s.clips}>
        {ranked.map(({ clip, shares }) => (
          <li key={clip.id} className={cn(s.clipCard, s.card)}>
            <ClipPlayer
              youtubeId={clip.youtubeId}
              startSec={clip.startSec}
              title={clip.title}
              thumbSrc={resolveAvatarSrc(youtubeThumbUrl(clip.youtubeId))}
            />
            <div className={s.clipBody}>
              <h4 className={s.clipTitle}>
                <a href={youtubeWatchUrl(clip.youtubeId, clip.startSec)} {...EXTERNAL}>
                  {clip.title}
                </a>
              </h4>
              <p className={s.clipMeta}>
                <span>
                  {clip.showName} · {formatClock(clip.durationSec)}
                </span>
                <span className={s.clipShares}>{formatInt(shares)} shares</span>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The streaming fallback, shaped like the featured card and the rail. */
export function ConversationsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading conversations">
      <div className={cn(s.featured, s.card)}>
        <Bone className={s.bonePlayer} />
        <div className={s.featuredBody}>
          <div className={s.showLine}>
            <Bone className={s.bonePlate} />
            <div className={s.boneStack}>
              <Bone className={s.boneLineM} />
              <Bone className={s.boneLineS} />
            </div>
          </div>
          <Bone className={s.boneTitle} />
          <div className={s.boneStack}>
            <Bone className={s.boneLineL} />
            <Bone className={s.boneLineL} />
            <Bone className={s.boneLineM} />
          </div>
        </div>
      </div>
      <div className={s.railBones}>
        {[0, 1, 2, 3].map((i) => (
          <Bone key={i} className={s.boneRailCard} />
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Append the Conversations CSS block to `endgame.module.css`**

```css
/* ── Conversations ──────────────────────────────────────────────────── */

.featured {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  overflow: hidden;
}

.featuredMedia {
  position: relative;
  min-height: 360px;
  background: #0f0b18;
}

.featuredArt {
  display: grid;
  place-items: center;
  height: 100%;
  min-height: 260px;
  background: radial-gradient(60% 60% at 50% 40%, rgba(130, 107, 255, 0.35), #0f0b18);
}

.featuredBody {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 32px 34px 30px;
}

.showLine {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.showText {
  min-width: 0;
}

.showName {
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.epTitle {
  font-size: clamp(22px, 2.2vw, 28px);
  line-height: 1.18;
  letter-spacing: -0.016em;
  font-weight: 580;
}

.epTitle a:hover {
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 4px;
}

.takeaways {
  display: grid;
  gap: 14px;
}

.takeaway {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr);
  gap: 8px;
  font-size: 16px;
  line-height: 1.5;
  color: var(--body-c);
}

.takeawayNum {
  padding-top: 1px;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}

.momentChips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.momentChip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  padding: 6px 12px 6px 6px;
  border-radius: 999px;
  font-size: 13px;
  line-height: 1.25;
  background: var(--surface);
  border: 1px solid var(--hairline);
  transition: border-color 0.2s var(--ease);
}

.momentChip:hover {
  border-color: var(--hairline-strong);
}

.momentChipTime {
  flex-shrink: 0;
  padding: 3px 7px;
  border-radius: 999px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, var(--gold-2) 34%, transparent);
}

.player {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  background: #0f0b18;
}

.playerFeatured {
  height: 100%;
}

.playerButton {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.playerThumb {
  object-fit: cover;
  transition: transform 0.6s var(--ease);
}

.playerButton:hover .playerThumb {
  transform: scale(1.03);
}

.playerShade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, transparent 50%, rgba(15, 11, 24, 0.45));
}

.playerGlyph {
  position: absolute;
  left: 50%;
  top: 50%;
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  margin: -36px 0 0 -36px;
  border-radius: 50%;
  color: #251633;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.35), 0 0 0 8px rgba(255, 255, 255, 0.18);
  transition: transform 0.3s var(--ease);
}

.playerButton:hover .playerGlyph {
  transform: scale(1.08);
}

.playerFrame {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}

/* Scroll-snap with matching scroll-padding, or the snap eats the padding (gotcha g112). */
.rail {
  display: flex;
  gap: 18px;
  margin: 0 -24px;
  padding: 30px 24px 26px;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scroll-padding-inline: 24px;
  scrollbar-width: thin;
  scrollbar-color: var(--hairline-strong) transparent;
}

/* The timeline spine: each card draws its own segment and dot, so the line scrolls with the cards. */
.railCard {
  position: relative;
  flex: 0 0 300px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  scroll-snap-align: start;
  border-radius: 22px;
  background: var(--raised);
  border: 1px solid var(--hairline);
  box-shadow: var(--shadow);
  transition:
    transform 0.35s var(--ease),
    box-shadow 0.35s var(--ease);
}

.railCard:hover {
  transform: translateY(-4px);
  box-shadow: var(--shadow-lift);
}

.railCard::before {
  content: "";
  position: absolute;
  top: -16px;
  left: -19px;
  right: 0;
  height: 1px;
  background: var(--gold-line);
}

.railCard:first-child::before {
  left: 24px;
}

.railCard::after {
  content: "";
  position: absolute;
  top: -20px;
  left: 20px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--paper);
  border: 1.5px solid var(--gold-1);
}

.railTitle {
  display: -webkit-box;
  overflow: hidden;
  font-size: 17px;
  line-height: 1.3;
  letter-spacing: -0.01em;
  font-weight: 580;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
}

.details {
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--hairline);
}

.summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  list-style: none;
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  color: var(--body-c);
}

.summary::-webkit-details-marker {
  display: none;
}

.summary::after {
  content: "+";
  font-size: 16px;
  color: var(--ink-muted);
}

.details[open] .summary::after {
  content: "\2212";
}

.takeawaysSmall {
  display: grid;
  gap: 8px;
  margin-top: 10px;
  padding-left: 18px;
  list-style: decimal;
  font-size: 14px;
  line-height: 1.45;
  color: var(--body-c);
}

.watch {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--accent-ink);
}

.moments {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 18px;
}

.momentCard {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 24px;
}

.momentTime {
  align-self: flex-start;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, var(--gold-2) 30%, transparent);
}

.momentQuote {
  margin: 0;
  font-size: 20px;
  line-height: 1.35;
  letter-spacing: -0.01em;
  font-style: italic;
}

.momentQuote::before {
  content: "\201C";
  margin-right: 2px;
  color: var(--gold-1);
}

.momentQuote::after {
  content: "\201D";
  margin-left: 2px;
  color: var(--gold-1);
}

.momentContext {
  font-size: 14px;
  line-height: 1.5;
  color: var(--body-c);
}

.momentLabel {
  font-size: 17px;
  line-height: 1.4;
}

.momentFoot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-top: auto;
  font-size: 13px;
  color: var(--ink-muted);
}

.playFrom {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  color: var(--accent-ink);
}

.clips {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 18px;
}

.clipCard {
  overflow: hidden;
}

.clipBody {
  display: grid;
  gap: 6px;
  padding: 14px 16px 16px;
}

.clipTitle {
  display: -webkit-box;
  overflow: hidden;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.clipTitle a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.clipMeta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
  color: var(--ink-muted);
}

.clipShares {
  font-weight: 600;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.bonePlayer {
  height: 100%;
  min-height: 300px;
  border-radius: 0;
}

.bonePlate {
  flex-shrink: 0;
  width: 48px;
  height: 48px;
  border-radius: 14px;
}

.railBones {
  display: flex;
  gap: 18px;
  padding-top: 94px;
  overflow: hidden;
}

.boneRailCard {
  flex: 0 0 300px;
  height: 236px;
  border-radius: 22px;
}

@media (max-width: 900px) {
  .featured {
    grid-template-columns: 1fr;
  }

  .featuredMedia {
    min-height: 0;
  }

  .playerFeatured {
    height: auto;
  }

  .bonePlayer {
    min-height: 0;
    aspect-ratio: 16 / 9;
  }
}

@media (max-width: 640px) {
  .featuredBody {
    padding: 22px 20px 24px;
  }

  .rail {
    margin: 0 -16px;
    padding-inline: 16px;
    scroll-padding-inline: 16px;
  }

  .railCard {
    flex-basis: 82%;
  }
}
```

- [ ] **Step 6: Register the section in `Slots.tsx`**

Add the import below the `SectionHead` import:

```tsx
import { ConversationsBody, ConversationsSkeleton } from "./Conversations";
```

Replace `const REGISTRY: Partial<Record<SectionId, Entry>> = {};` with:

```tsx
const REGISTRY: Partial<Record<SectionId, Entry>> = {
  conversations: { Body: ConversationsBody, Skeleton: ConversationsSkeleton, label: "Conversations" },
};
```

- [ ] **Step 7: Run the tests to see them pass**

Same command as Step 2. Expected: `Tests: 3 passed`.

- [ ] **Step 8: Look at it**

In the Browser pane: `http://localhost:3264/prototypes/speakers/musk?stream=slow`. Screenshot during the first second (the Conversations skeleton under its head), then after it lands. Click a clip's play button: the YouTube player replaces the still. Expand a rail card's takeaways. Check the console for errors in a fresh tab (gotcha g83).

- [ ] **Step 9: Checkpoint**

No commit.

---

### Task 10: Intelligence

**Files:**
- Create: `_components/sections/Intelligence.tsx`, `_components/AgentGlyph.tsx`
- Modify: `_components/endgame.module.css` (append the block below)
- Modify: `_components/sections/Slots.tsx` (one import, one registry entry)

**Interfaces:**
- Consumes: `loadSection` (Task 7); `sourceCount` (Task 4); `formatDate` (Task 3); `BRIEF_KINDS` (Task 1); `Bone` (Task 8).
- Produces: `IntelligenceBody({ model })`, `IntelligenceSkeleton({ model })`, `AgentGlyph({ working? })`.

- [ ] **Step 1: Write `_components/AgentGlyph.tsx`**

```tsx
import { cn } from "@/utils/utils";
import s from "./endgame.module.css";

/** The research agent's mark: a small gold orbit. It turns while the agent works. */
export function AgentGlyph({ working = false }: { working?: boolean }) {
  return (
    <svg className={cn(s.agentGlyph, working && s.agentGlyphWorking)} viewBox="0 0 32 32" aria-hidden focusable="false">
      <circle cx="16" cy="16" r="14.5" className={s.agentRing} />
      <ellipse cx="16" cy="16" rx="14.5" ry="6" className={s.agentOrbit} />
      <circle cx="16" cy="16" r="3.2" className={s.agentCore} />
      <circle cx="28.5" cy="16" r="1.8" className={s.agentMoon} />
    </svg>
  );
}
```

- [ ] **Step 2: Write `_components/sections/Intelligence.tsx`**

```tsx
import { Fragment } from "react";
import { ArrowUpRight, BookOpen, FlaskConical, Mic, Newspaper, Presentation, type LucideIcon } from "lucide-react";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { sourceCount } from "../../_lib/derive";
import { formatDate } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import { BRIEF_KINDS, type BriefKind } from "../../_lib/schema";
import { AgentGlyph } from "../AgentGlyph";
import { Bone } from "../Bone";
import s from "../endgame.module.css";

const KIND: Record<BriefKind, { one: string; many: string; Icon: LucideIcon }> = {
  news: { one: "News", many: "News", Icon: Newspaper },
  paper: { one: "Paper", many: "Papers", Icon: FlaskConical },
  book: { one: "Book", many: "Books", Icon: BookOpen },
  podcast: { one: "Podcast", many: "Podcasts", Icon: Mic },
  talk: { one: "Talk", many: "Talks", Icon: Presentation },
};

/** How many entries show under "All" before "Show all" (endgame.module.css carries the same number). */
const VISIBLE = 8;

/**
 * Intelligence (spec §3): the research agent's briefing. Every entry is server markup with its
 * source; the filter is CSS only (radio inputs + :has()), so crawlers read every entry.
 */
export async function IntelligenceBody({ model }: { model: PageModel }) {
  const { briefing, sources, researchedAt } = await loadSection(model, "intelligence");
  const items = [...briefing.items].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const kinds = BRIEF_KINDS.filter((k) => items.some((item) => item.kind === k));
  return (
    <div className={cn(s.sheet, s.card, s.reveal)} data-section-body>
      <div className={s.sheetHead}>
        <div className={s.agent}>
          <AgentGlyph />
          <div>
            <p className={s.agentName}>dLogos research agent</p>
            <p className={s.meta}>
              Compiled from {sources} sources, as of {formatDate(researchedAt)}
            </p>
          </div>
        </div>
        <fieldset className={s.filters}>
          <legend className={s.srOnly}>Filter the briefing</legend>
          <input type="radio" name="brief-filter" id="brief-all" value="all" defaultChecked className={s.filterInput} />
          <label htmlFor="brief-all" className={s.filterLabel}>
            All
          </label>
          {kinds.map((k) => (
            <Fragment key={k}>
              <input type="radio" name="brief-filter" id={`brief-${k}`} value={k} className={s.filterInput} />
              <label htmlFor={`brief-${k}`} className={s.filterLabel}>
                {KIND[k].many}
              </label>
            </Fragment>
          ))}
        </fieldset>
      </div>

      <div className={s.synthesis}>
        <p className={s.synthesisLabel}>This month</p>
        <ul className={s.synthesisList}>
          {briefing.synthesis.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>

      <ol className={s.entries}>
        {items.map((item) => {
          const { one, Icon } = KIND[item.kind];
          return (
            <li key={item.id} className={s.entry} data-kind={item.kind}>
              <div className={s.entryWhen}>
                <time dateTime={item.date}>{formatDate(item.date)}</time>
                <span className={s.kind}>
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                  {one}
                </span>
              </div>
              <article>
                <h3 className={s.entryTitle}>
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.title}
                  </a>
                </h3>
                <p className={s.entrySummary}>{item.summary}</p>
                <p className={s.entryWhy}>{item.whyItMatters}</p>
                <p className={s.entrySource}>
                  {item.publisher}
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                </p>
              </article>
            </li>
          );
        })}
      </ol>

      {items.length > VISIBLE ? (
        <div className={s.moreRow}>
          <input type="checkbox" id="brief-more" className={s.filterInput} />
          <label htmlFor="brief-more" className={s.moreLabel}>
            Show all {items.length}
          </label>
        </div>
      ) : null}
    </div>
  );
}

/** The streaming fallback, and the agentic moment: status lines cycle while a scan line crosses ghost rows. */
export function IntelligenceSkeleton({ model }: { model: PageModel }) {
  const sources = sourceCount(model.research);
  return (
    <div className={cn(s.sheet, s.card)} aria-busy="true" aria-label="The research agent is compiling the briefing">
      <div className={s.sheetHead}>
        <div className={s.agent}>
          <AgentGlyph working />
          <div>
            <p className={s.agentName}>dLogos research agent</p>
            <p className={s.agentStatus}>
              <span>Reading {sources} sources</span>
              <span>Cross-checking dates and figures</span>
              <span>Writing the briefing</span>
            </p>
          </div>
        </div>
      </div>
      <div className={s.agentWork}>
        <span className={s.scan} aria-hidden />
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={s.ghostRow}>
            <Bone className={s.boneLineS} />
            <div className={s.boneStack}>
              <Bone className={s.boneLineM} />
              <Bone className={s.boneLineL} />
              <Bone className={s.boneLineL} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Append the Intelligence CSS block**

```css
/* ── Intelligence ───────────────────────────────────────────────────── */

.sheet {
  position: relative;
  overflow: hidden;
}

.sheetHead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 32px;
  border-bottom: 1px solid var(--hairline);
}

.agent {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.agentName {
  font-size: 15px;
  font-weight: 600;
}

.agentGlyph {
  flex-shrink: 0;
  width: 34px;
  height: 34px;
}

.agentRing {
  fill: none;
  stroke: var(--gold-line);
  stroke-width: 1;
}

.agentOrbit {
  fill: none;
  stroke: var(--gold-1);
  stroke-width: 1;
}

.agentCore {
  fill: var(--gold-2);
}

.agentMoon {
  fill: var(--accent);
}

.agentGlyphWorking {
  transform-box: fill-box;
  transform-origin: center;
  animation: spinFlat 3.6s linear infinite;
}

.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.srOnly {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.filterInput {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.filterLabel {
  padding: 7px 12px;
  border-radius: 999px;
  font-size: 13px;
  color: var(--body-c);
  border: 1px solid transparent;
  cursor: pointer;
  transition:
    color 0.2s var(--ease),
    background-color 0.2s var(--ease);
}

.filterLabel:hover {
  color: var(--ink);
}

.filterInput:checked + .filterLabel {
  color: var(--ink);
  background: var(--surface);
  border-color: var(--hairline-strong);
}

.synthesis {
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr);
  gap: 24px;
  padding: 28px 32px 8px;
}

.synthesisLabel {
  padding-top: 4px;
  font-size: 14px;
  color: var(--ink-muted);
}

.synthesisList {
  display: grid;
  gap: 10px;
  padding-left: 20px;
  border-left: 2px solid var(--gold-2);
}

.synthesisList li {
  font-size: 18px;
  line-height: 1.45;
}

.entries {
  padding: 12px 32px 20px;
}

.entry {
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr);
  gap: 24px;
  padding: 22px 0;
  border-top: 1px solid var(--hairline);
}

.entry:first-child {
  border-top: 0;
}

.entryWhen {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  color: var(--ink-muted);
}

.kind {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px 3px 7px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--ink);
  background: var(--surface);
  border: 1px solid var(--hairline);
}

.entryTitle {
  margin-bottom: 6px;
  font-size: 18px;
  line-height: 1.3;
  letter-spacing: -0.01em;
  font-weight: 600;
}

.entryTitle a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.entrySummary {
  font-size: 15px;
  line-height: 1.55;
  color: var(--body-c);
}

.entryWhy {
  display: flex;
  gap: 10px;
  margin-top: 10px;
  font-size: 14px;
  line-height: 1.5;
}

.entryWhy::before {
  content: "";
  flex: 0 0 6px;
  height: 6px;
  margin-top: 7px;
  border-radius: 50%;
  background: var(--gold-2);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--gold-2) 25%, transparent);
}

.entrySource {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 10px;
  font-size: 13px;
  color: var(--ink-muted);
}

.moreRow {
  padding: 0 32px 26px;
}

.moreLabel {
  display: inline-flex;
  padding: 9px 16px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
  border: 1px solid var(--hairline-strong);
  cursor: pointer;
}

.moreLabel:hover {
  background: var(--surface);
}

/* The filter is CSS only (spec §5): every entry stays in the HTML for crawlers. */
.sheet:has(#brief-news:checked) .entry:not([data-kind="news"]),
.sheet:has(#brief-paper:checked) .entry:not([data-kind="paper"]),
.sheet:has(#brief-book:checked) .entry:not([data-kind="book"]),
.sheet:has(#brief-podcast:checked) .entry:not([data-kind="podcast"]),
.sheet:has(#brief-talk:checked) .entry:not([data-kind="talk"]) {
  display: none;
}

/* Under "All", the newest eight (VISIBLE in Intelligence.tsx) until "Show all" is ticked. */
.sheet:has(#brief-all:checked):not(:has(#brief-more:checked)) .entry:nth-child(n + 9) {
  display: none;
}

.sheet:has(#brief-more:checked) .moreRow,
.sheet:not(:has(#brief-all:checked)) .moreRow {
  display: none;
}

/* The skeleton: the agent at work. */
.agentStatus {
  position: relative;
  height: 20px;
  overflow: hidden;
  font-size: 13px;
  color: var(--body-c);
}

.agentStatus span {
  position: absolute;
  inset: 0;
  opacity: 0;
  animation: statusCycle 4.5s var(--ease) infinite;
}

.agentStatus span:nth-child(2) {
  animation-delay: 1.5s;
}

.agentStatus span:nth-child(3) {
  animation-delay: 3s;
}

.agentWork {
  position: relative;
  display: grid;
  gap: 24px;
  padding: 28px 32px 34px;
}

.ghostRow {
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr);
  gap: 24px;
}

.scan {
  position: absolute;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent, var(--gold-2), transparent);
  box-shadow: 0 0 18px 2px var(--gold-glow);
  animation: scan 2.4s var(--ease) infinite;
}

@keyframes spinFlat {
  to {
    transform: rotate(360deg);
  }
}

@keyframes statusCycle {
  0% {
    opacity: 0;
    transform: translateY(8px);
  }
  8%,
  30% {
    opacity: 1;
    transform: none;
  }
  38%,
  100% {
    opacity: 0;
    transform: translateY(-8px);
  }
}

@keyframes scan {
  from {
    top: 0;
    opacity: 0;
  }
  12% {
    opacity: 1;
  }
  88% {
    opacity: 1;
  }
  to {
    top: 100%;
    opacity: 0;
  }
}

@media (max-width: 720px) {
  .sheetHead,
  .synthesis,
  .entries,
  .agentWork {
    padding-inline: 20px;
  }

  .moreRow {
    padding: 0 20px 22px;
  }

  .synthesis,
  .entry,
  .ghostRow {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .entryWhen {
    flex-direction: row;
    align-items: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .agentStatus span:first-child {
    opacity: 1;
    animation: none !important;
  }

  .scan {
    display: none;
  }
}
```

- [ ] **Step 4: Register the section in `Slots.tsx`**

Add the import below the Conversations import:

```tsx
import { IntelligenceBody, IntelligenceSkeleton } from "./Intelligence";
```

Add the entry after `conversations` in `REGISTRY`:

```tsx
  intelligence: { Body: IntelligenceBody, Skeleton: IntelligenceSkeleton, label: "The briefing" },
```

- [ ] **Step 5: Type-check and look at it**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx tsc --noEmit -p tsconfig.json 2>&1 | tail -5
```

Expected: no output. In the Browser pane open `http://localhost:3264/prototypes/speakers/hassabis?stream=slow`: the agent skeleton shows its cycling status for about five seconds, then the sheet focuses in. Click "Papers" (or another kind present): only that kind remains; "All" returns the newest eight and "Show all" reveals the rest. Screenshot both states.

- [ ] **Step 6: Checkpoint**

No commit.

---

### Task 11: Requested and Topics

**Files:**
- Create: `_components/Sparkline.tsx`, `_components/sections/Requested.tsx`, `_components/sections/Topics.tsx`
- Modify: `_components/endgame.module.css` (append the block below)
- Modify: `_components/sections/Slots.tsx` (two imports, two registry entries)
- Test: `_components/__tests__/Requested.test.tsx`

**Interfaces:**
- Consumes: `loadSection` (Task 7: `requested` → `{ shows, fans }`, `topics` → `{ topics, shows }`); `PageModel.voteHref`, `PageModel.showVoteHref` (Task 7); `rankShows`, `rankTopics`, `sparklinePoints` (Task 4); `formatInt` (Task 3); `ShowPlate`, `Bone` (Task 8); `RankBadge` (`@/app/_shared/primitives/RankBadge`, props `rank`, `size: "sm" | "md" | "lg"`, `className`); `HexagonVoterAvatar` (props `initials`, `src?`, `size: "xs" | "sm" | "md" | "lg" | "xl"`, `className?`) and `twoInitials` (`@/app/_shared/primitives/avatars`); CSS classes `srOnly` (Task 10), `showName`, `meta`, `note` (Tasks 8, 9).
- Produces: `Sparkline({ series, label, width?, height? })`; `RequestedBody({ model })`, `RequestedSkeleton()`; `TopicsBody({ model })`, `TopicsSkeleton()`. CSS classes later tasks reuse: `reqRank` (a row's rank cell, `grid-area: rank`), `reqVotesUnit`, `reqNote`, `boneReqRow`, `bonePlateSm`.

- [ ] **Step 1: Write the failing test**

Create `app/(app)/prototypes/speakers/_components/__tests__/Requested.test.tsx`:

```tsx
import { render, screen, within } from "@testing-library/react";
import { rankShows, rankTopics } from "../../_lib/derive";
import { buildPageModel } from "../../_lib/model";
import { RequestedBody } from "../sections/Requested";
import { TopicsBody } from "../sections/Topics";

const STAGING = "https://nlwezarmekvpiyifvudk.supabase.co";

describe("RequestedBody", () => {
  it("stands the top three on the podium in rank order and ranks every show below", async () => {
    const model = buildPageModel("hassabis", { stream: "off" }, STAGING);
    render(await RequestedBody({ model }));
    const ranked = rankShows(model.mock.requested);
    const podium = Array.from(screen.getByRole("list", { name: "Top three" }).children);
    expect(podium.map((li) => li.getAttribute("data-rank"))).toEqual(["1", "2", "3"]);
    expect(podium[0].textContent).toContain(ranked[0].show.name);
    expect(screen.getByRole("list", { name: "Every requested show" }).children).toHaveLength(ranked.length);
  });

  it("gives every show a Vote link that opens the flow with the pair locked", async () => {
    const model = buildPageModel("hassabis", { stream: "off" }, STAGING);
    render(await RequestedBody({ model }));
    const first = model.research.identity.firstName;
    for (const show of model.mock.requested) {
      const link = screen.getByRole("link", { name: `Vote for ${first} on ${show.show.name}` });
      expect(link.getAttribute("href")).toBe(model.showVoteHref[show.id]);
    }
  });
});

describe("TopicsBody", () => {
  it("splits questions from themes, most upvoted first, each with its show", async () => {
    const model = buildPageModel("musk", { stream: "off" }, STAGING);
    render(await TopicsBody({ model }));
    const questions = within(screen.getByRole("list", { name: "Questions" })).getAllByRole("listitem");
    const ranked = rankTopics(model.mock.topics).filter((t) => t.kind === "question");
    expect(questions).toHaveLength(ranked.length);
    expect(questions[0].textContent).toContain(ranked[0].text);
    expect(questions[0].textContent).toContain("For Lex Fridman Podcast");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_components/__tests__/Requested' 2>&1 | tail -6
```

Expected: FAIL, `Cannot find module '../sections/Requested'`.

- [ ] **Step 3: Write `_components/Sparkline.tsx`**

```tsx
import { sparklinePoints } from "../_lib/derive";
import s from "./endgame.module.css";

/**
 * An eight-week series as an inline SVG line, its area, and a dot on the latest week (spec §4:
 * the Requested instrument). Server markup; the label carries the numbers for a screen reader.
 */
export function Sparkline({
  series,
  label,
  width = 96,
  height = 30,
}: {
  series: number[];
  label: string;
  width?: number;
  height?: number;
}) {
  const points = sparklinePoints(series, width, height);
  const coords = points.split(" ");
  const [lastX, lastY] = coords[coords.length - 1].split(",").map(Number);
  const floor = height - 2;
  return (
    <svg className={s.spark} viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={label}>
      <polygon className={s.sparkArea} points={`2,${floor} ${points} ${lastX},${floor}`} />
      <polyline className={s.sparkLine} points={points} />
      <circle className={s.sparkDot} cx={lastX} cy={lastY} r={2.6} />
    </svg>
  );
}
```

- [ ] **Step 4: Write `_components/sections/Requested.tsx`**

```tsx
import Link from "next/link";
import { ChevronUp } from "lucide-react";
import { HexagonVoterAvatar, twoInitials } from "@/app/_shared/primitives/avatars";
import { RankBadge } from "@/app/_shared/primitives/RankBadge";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { rankShows } from "../../_lib/derive";
import { formatInt } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import type { Fan, RequestedShow } from "../../_lib/schema";
import { Bone } from "../Bone";
import { ShowPlate } from "../ShowPlate";
import { Sparkline } from "../Sparkline";
import s from "../endgame.module.css";

function lastWeek(show: RequestedShow): number {
  return show.weekly[show.weekly.length - 1];
}

function trendLabel(show: RequestedShow): string {
  return `Votes per week over the last 8 weeks, from ${formatInt(show.weekly[0])} to ${formatInt(lastWeek(show))}`;
}

/** The top three as a podium: rank 1 in the middle and tallest (CSS order), the votes on each step. */
function Podium({ top }: { top: RequestedShow[] }) {
  return (
    <ol className={s.podium} aria-label="Top three">
      {top.map((show, i) => (
        <li key={show.id} className={s.podiumSlot} data-rank={i + 1}>
          <div className={s.podiumMark}>
            <ShowPlate show={show.show} sizes="96px" className={s.podiumPlate} />
            <RankBadge rank={i + 1} size="lg" className={s.podiumBadge} />
          </div>
          <p className={s.podiumName}>{show.show.name}</p>
          <p className={s.podiumWeek}>+{formatInt(lastWeek(show))} this week</p>
          <div className={s.podiumStep}>
            <p className={s.podiumVotes}>{formatInt(show.votes)}</p>
            <p className={s.podiumUnit}>votes</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Backers({ show, fans }: { show: RequestedShow; fans: Map<string, Fan> }) {
  const backers = show.backerIds.flatMap((id) => {
    const fan = fans.get(id);
    return fan ? [fan] : [];
  });
  return (
    <ul className={s.backers} aria-label="Recent backers">
      {backers.map((fan) => (
        <li key={fan.id} title={fan.name}>
          <HexagonVoterAvatar initials={twoInitials(fan.name)} size="xs" />
          <span className={s.srOnly}>{fan.name}</span>
        </li>
      ))}
    </ul>
  );
}

function Row({ show, rank, fans, first, href }: { show: RequestedShow; rank: number; fans: Map<string, Fan>; first: string; href: string }) {
  return (
    <li className={s.reqRow}>
      <span className={s.reqRank}>{rank}</span>
      <ShowPlate show={show.show} sizes="44px" className={s.reqPlate} />
      <div className={s.reqName}>
        <p className={s.showName}>{show.show.name}</p>
        <p className={s.meta}>+{formatInt(lastWeek(show))} this week</p>
      </div>
      <Backers show={show} fans={fans} />
      <Sparkline series={show.weekly} label={trendLabel(show)} />
      <p className={s.reqVotes}>
        {formatInt(show.votes)} <span className={s.reqVotesUnit}>votes</span>
      </p>
      <Link href={href} prefetch={false} className={s.voteLink} aria-label={`Vote for ${first} on ${show.show.name}`}>
        <ChevronUp className="h-4 w-4" aria-hidden />
        Vote
      </Link>
    </li>
  );
}

/** Requested (spec §3): where fans want the speaker next, as a podium and a ranked list with a Vote per show. */
export async function RequestedBody({ model }: { model: PageModel }) {
  const { shows, fans } = await loadSection(model, "requested");
  const ranked = rankShows(shows);
  const byId = new Map(fans.map((fan) => [fan.id, fan]));
  const first = model.research.identity.firstName;
  return (
    <div className={s.reveal} data-section-body>
      <div className={cn(s.podiumCard, s.card)}>
        <Podium top={ranked.slice(0, 3)} />
      </div>
      <ol className={cn(s.reqRows, s.card)} aria-label="Every requested show">
        {ranked.map((show, i) => (
          <Row key={show.id} show={show} rank={i + 1} fans={byId} first={first} href={model.showVoteHref[show.id] ?? model.voteHref} />
        ))}
      </ol>
      <p className={cn(s.note, s.reqNote)}>Each Vote opens the nominate flow with {first} and the show already chosen.</p>
    </div>
  );
}

/** The streaming fallback: the podium's three steps and five rows. */
export function RequestedSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading where fans want this speaker next">
      <div className={cn(s.podiumCard, s.card)}>
        <div className={s.podium}>
          {[1, 2, 3].map((rank) => (
            <div key={rank} className={s.podiumSlot} data-rank={rank}>
              <Bone className={s.bonePodiumPlate} />
              <Bone className={s.boneLineM} />
              <Bone className={s.bonePodiumStep} />
            </div>
          ))}
        </div>
      </div>
      <div className={cn(s.reqRows, s.card)}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={s.boneReqRow}>
            <Bone className={s.bonePlateSm} />
            <div className={s.boneStack}>
              <Bone className={s.boneLineM} />
              <Bone className={s.boneLineS} />
            </div>
            <Bone className={s.boneSpark} />
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Write `_components/sections/Topics.tsx`**

```tsx
import { ChevronUp } from "lucide-react";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { rankTopics } from "../../_lib/derive";
import { formatInt } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import type { RequestedShow, Topic } from "../../_lib/schema";
import { Bone } from "../Bone";
import { ShowPlate } from "../ShowPlate";
import s from "../endgame.module.css";

function TopicRow({ topic, show }: { topic: Topic; show: RequestedShow | undefined }) {
  return (
    <li className={s.topicRow}>
      <span className={s.upvote}>
        <ChevronUp className="h-4 w-4" aria-hidden />
        <span className={s.upvoteCount}>{formatInt(topic.upvotes)}</span>
        <span className={s.srOnly}> upvotes</span>
      </span>
      <div className={s.topicBody}>
        <p className={s.topicText}>{topic.text}</p>
        <p className={s.topicShow}>
          {show ? (
            <>
              <ShowPlate show={show.show} sizes="24px" className={s.topicPlate} />
              <span>For {show.show.name}</span>
            </>
          ) : (
            <span>For any show</span>
          )}
        </p>
      </div>
    </li>
  );
}

function Column({ title, topics, shows }: { title: string; topics: Topic[]; shows: Map<string, RequestedShow> }) {
  if (topics.length === 0) return null;
  return (
    <div className={cn(s.topicColumn, s.card)}>
      <h3 className={s.h3}>{title}</h3>
      <ol className={s.topicList} aria-label={title}>
        {topics.map((topic) => (
          <TopicRow key={topic.id} topic={topic} show={topic.showId ? shows.get(topic.showId) : undefined} />
        ))}
      </ol>
    </div>
  );
}

/** Topics (spec §3): the questions and themes fans want covered, most upvoted first, each tied to a show where it has one. */
export async function TopicsBody({ model }: { model: PageModel }) {
  const { topics, shows } = await loadSection(model, "topics");
  const ranked = rankTopics(topics);
  const byId = new Map(shows.map((show) => [show.id, show]));
  return (
    <div className={cn(s.topics, s.reveal)} data-section-body>
      <Column title="Questions" topics={ranked.filter((t) => t.kind === "question")} shows={byId} />
      <Column title="Themes" topics={ranked.filter((t) => t.kind === "theme")} shows={byId} />
    </div>
  );
}

/** The streaming fallback: two columns of upvoted rows. */
export function TopicsSkeleton() {
  return (
    <div className={s.topics} aria-busy="true" aria-label="Loading the topics">
      {[0, 1].map((column) => (
        <div key={column} className={cn(s.topicColumn, s.card)}>
          <Bone className={s.boneLineS} />
          <div className={s.topicList}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={s.topicRow}>
                <Bone className={s.boneUpvote} />
                <div className={s.boneStack}>
                  <Bone className={s.boneLineL} />
                  <Bone className={s.boneLineS} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 6: Append the Requested and Topics CSS block**

```css
/* ── Requested: the podium ──────────────────────────────────────────── */

.podiumCard {
  position: relative;
  overflow: hidden;
  padding: 40px 32px 0;
  background:
    radial-gradient(46% 70% at 50% 0%, var(--gold-glow), transparent 70%),
    var(--raised);
}

.podium {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: end;
  gap: 18px;
  max-width: 820px;
  margin: 0 auto;
}

.podiumSlot {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
  text-align: center;
}

/* DOM order is rank order (1, 2, 3); the eye reads the podium 2, 1, 3. */
.podiumSlot[data-rank="1"] {
  order: 2;
}

.podiumSlot[data-rank="2"] {
  order: 1;
}

.podiumSlot[data-rank="3"] {
  order: 3;
}

.podiumMark {
  position: relative;
  margin-bottom: 14px;
}

.podiumPlate {
  --plate-size: 72px;
}

.podiumSlot[data-rank="1"] .podiumPlate {
  --plate-size: 96px;
}

.podiumBadge {
  position: absolute;
  top: -6px;
  left: -6px;
  box-shadow: 0 0 0 2px var(--raised);
}

.podiumName {
  display: -webkit-box;
  max-width: 100%;
  overflow: hidden;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.3;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.podiumWeek {
  margin-top: 4px;
  font-size: 13px;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}

.podiumStep {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  height: 112px;
  margin-top: 16px;
  padding-top: 16px;
  border: 1px solid var(--hairline);
  border-top: 2px solid var(--gold-1);
  border-bottom: 0;
  border-radius: 14px 14px 0 0;
  background: linear-gradient(180deg, color-mix(in srgb, var(--gold-3) 24%, var(--raised)), var(--raised));
}

.podiumSlot[data-rank="1"] .podiumStep {
  height: 150px;
}

.podiumSlot[data-rank="3"] .podiumStep {
  height: 84px;
}

.podiumVotes {
  font-size: clamp(24px, 2.6vw, 34px);
  line-height: 1;
  letter-spacing: -0.03em;
  font-weight: 560;
  font-variant-numeric: tabular-nums;
}

.podiumUnit {
  margin-top: 4px;
  font-size: 13px;
  color: var(--ink-muted);
}

/* ── Requested: the ranked rows ─────────────────────────────────────── */

.reqRows {
  margin-top: 18px;
  padding: 6px 24px;
}

.reqRow {
  display: grid;
  grid-template-columns: 28px 44px minmax(0, 1fr) 92px 96px 104px auto;
  grid-template-areas: "rank plate name backers spark votes vote";
  align-items: center;
  gap: 16px;
  padding: 14px 0;
  border-top: 1px solid var(--hairline);
}

.reqRow:first-child {
  border-top: 0;
}

.reqRank {
  grid-area: rank;
  font-size: 15px;
  font-weight: 600;
  text-align: center;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}

.reqPlate {
  grid-area: plate;
  --plate-size: 44px;
}

.reqName {
  grid-area: name;
  min-width: 0;
}

.backers {
  grid-area: backers;
  display: flex;
  justify-content: flex-end;
}

.backers li + li {
  margin-left: -6px;
}

.spark {
  grid-area: spark;
  overflow: visible;
}

.sparkArea {
  fill: var(--gold-glow);
}

.sparkLine {
  fill: none;
  stroke: var(--gold-1);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.sparkDot {
  fill: var(--gold-1);
}

.reqVotes {
  grid-area: votes;
  font-size: 18px;
  font-weight: 600;
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.reqVotesUnit {
  font-size: 13px;
  font-weight: 450;
  color: var(--ink-muted);
}

.voteLink {
  grid-area: vote;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 8px 14px 8px 10px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  color: var(--accent-ink);
  border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
  transition:
    color 0.2s var(--ease),
    background-color 0.2s var(--ease);
}

.voteLink:hover {
  color: #fff;
  background: var(--accent);
}

.reqNote {
  margin-top: 14px;
}

.bonePodiumPlate {
  width: 72px;
  height: 72px;
  margin-bottom: 14px;
  border-radius: 20px;
}

.bonePodiumStep {
  width: 100%;
  height: 112px;
  margin-top: 16px;
  border-radius: 14px 14px 0 0;
}

.podiumSlot[data-rank="1"] .bonePodiumStep {
  height: 150px;
}

.podiumSlot[data-rank="3"] .bonePodiumStep {
  height: 84px;
}

.boneReqRow {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 0;
}

.bonePlateSm {
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border-radius: 12px;
}

.boneSpark {
  flex-shrink: 0;
  width: 96px;
  height: 30px;
}

/* ── Topics ─────────────────────────────────────────────────────────── */

.topics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  align-items: start;
}

.topicColumn {
  padding: 26px 28px 10px;
}

.topicList {
  margin-top: 14px;
}

.topicRow {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr);
  gap: 16px;
  padding: 16px 0;
  border-top: 1px solid var(--hairline);
}

.topicRow:first-child {
  border-top: 0;
}

.upvote {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  height: 56px;
  border-radius: 14px;
  border: 1px solid var(--hairline-strong);
  background: var(--paper);
}

.upvoteCount {
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.topicBody {
  min-width: 0;
}

.topicText {
  font-size: 17px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

/* The most upvoted of each kind leads, larger, in a gold-framed vote box. */
.topicList > li:first-child .topicText {
  font-size: 20px;
  line-height: 1.35;
  letter-spacing: -0.005em;
}

.topicList > li:first-child .upvote {
  border-color: var(--gold-1);
  background: color-mix(in srgb, var(--gold-2) 18%, var(--paper));
}

.topicShow {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin-top: 8px;
  font-size: 13px;
  color: var(--ink-muted);
}

.topicPlate {
  --plate-size: 24px;
}

.boneUpvote {
  width: 56px;
  height: 56px;
  border-radius: 14px;
}

@media (max-width: 720px) {
  .podiumCard {
    padding: 28px 12px 0;
  }

  .podium {
    gap: 8px;
  }

  .podiumPlate {
    --plate-size: 52px;
  }

  .podiumSlot[data-rank="1"] .podiumPlate {
    --plate-size: 66px;
  }

  .podiumName {
    font-size: 13px;
  }

  .podiumWeek {
    font-size: 12px;
  }

  .podiumStep {
    height: 84px;
    padding-top: 12px;
  }

  .podiumSlot[data-rank="1"] .podiumStep {
    height: 112px;
  }

  .podiumSlot[data-rank="3"] .podiumStep {
    height: 64px;
  }

  .podiumVotes {
    font-size: 20px;
  }

  .reqRows {
    padding: 4px 16px;
  }

  .reqRow {
    grid-template-columns: 22px 40px minmax(0, 1fr) auto;
    grid-template-areas:
      "rank plate name vote"
      "rank plate spark votes";
    gap: 6px 12px;
  }

  .reqPlate {
    --plate-size: 40px;
  }

  .reqVotes {
    font-size: 15px;
  }

  .backers {
    display: none;
  }

  .topics {
    grid-template-columns: 1fr;
  }

  .topicColumn {
    padding: 20px 18px 6px;
  }

  .topicRow {
    grid-template-columns: 48px minmax(0, 1fr);
    gap: 12px;
  }

  .upvote {
    height: 48px;
  }

  .topicText {
    font-size: 16px;
  }

  .topicList > li:first-child .topicText {
    font-size: 18px;
  }
}
```

- [ ] **Step 7: Register both sections in `Slots.tsx`**

Add the imports below the Intelligence import:

```tsx
import { RequestedBody, RequestedSkeleton } from "./Requested";
import { TopicsBody, TopicsSkeleton } from "./Topics";
```

Add the entries after `intelligence` in `REGISTRY`:

```tsx
  requested: { Body: RequestedBody, Skeleton: RequestedSkeleton, label: "Requested" },
  topics: { Body: TopicsBody, Skeleton: TopicsSkeleton, label: "Topics" },
```

- [ ] **Step 8: Run the tests to see them pass**

Same command as Step 2. Expected: `Tests: 3 passed`.

- [ ] **Step 9: Look at it, and follow one Vote**

In the Browser pane open `http://localhost:3264/prototypes/speakers/lebron?stream=slow`. Screenshot the podium skeleton, then the landed section at desktop width and at 390px (`resize_window` 390×844). Click a row's Vote: the nominate flow must open with LeBron and that show both placed (both slugs are staging's). Go back. Check the console in a fresh tab (gotcha g83).

- [ ] **Step 10: Checkpoint**

No commit.

---

### Task 12: Causes

**Files:**
- Create: `_components/sections/Causes.tsx`
- Modify: `_components/endgame.module.css` (append the block below)
- Modify: `_components/sections/Slots.tsx` (one import, one registry entry)
- Test: `_components/__tests__/Causes.test.tsx`

**Interfaces:**
- Consumes: `loadSection` (Task 7: `causes` → `{ causes, campaigns, shows }`); `PageModel.voteHref` (Task 7); `fundingForCause`, `type CauseFunding` (Task 4); `formatUsd`, `plural` (Task 3); `ShowPlate`, `Bone` (Task 8); `AvatarPhoto`, `resolveAvatarSrc`, `twoInitials`; CSS classes `source`, `meta`, `note`, `boneStack`, `boneLine*` (Task 8).
- Produces: `CausesBody({ model })`, `CausesSkeleton()`.

- [ ] **Step 1: Write the failing test**

Create `app/(app)/prototypes/speakers/_components/__tests__/Causes.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { fundingForCause } from "../../_lib/derive";
import { formatUsd } from "../../_lib/format";
import { buildPageModel } from "../../_lib/model";
import { CausesBody } from "../sections/Causes";

const STAGING = "https://nlwezarmekvpiyifvudk.supabase.co";

describe("CausesBody", () => {
  it("states each cause's real record with its sources", async () => {
    const model = buildPageModel("lebron", { stream: "off" }, STAGING);
    render(await CausesBody({ model }));
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    for (const cause of model.research.causes) {
      expect(screen.getByRole("heading", { name: cause.name })).toBeTruthy();
      expect(hrefs).toContain(cause.org.url);
      expect(hrefs).toContain(cause.why.source.url);
      for (const g of cause.giving) expect(hrefs).toContain(g.source.url);
    }
  });

  it("shows what the dLogos campaigns have raised toward their goals", async () => {
    const model = buildPageModel("lebron", { stream: "off" }, STAGING);
    const { container } = render(await CausesBody({ model }));
    const funding = fundingForCause(model.mock.campaigns, 0);
    expect(container.textContent).toContain(`${formatUsd(funding.raisedUsd)} raised of ${formatUsd(funding.goalUsd)}`);
  });

  it("says plainly when no campaign funds a cause yet", async () => {
    const model = buildPageModel("lebron", { stream: "off" }, STAGING);
    const bare = { ...model, mock: { ...model.mock, campaigns: model.mock.campaigns.filter((c) => c.causeIndex === 0) } };
    render(await CausesBody({ model: bare }));
    // Every cause but the first now has no campaign.
    expect(screen.getAllByText(/No dLogos campaign funds this cause yet/)).toHaveLength(model.research.causes.length - 1);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_components/__tests__/Causes' 2>&1 | tail -6
```

Expected: FAIL, `Cannot find module '../sections/Causes'`.

- [ ] **Step 3: Write `_components/sections/Causes.tsx`**

```tsx
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { resolveAvatarSrc, twoInitials } from "@/app/_shared/primitives/avatars";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { fundingForCause, type CauseFunding } from "../../_lib/derive";
import { formatUsd, plural } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import type { Campaign, Cause, RequestedShow } from "../../_lib/schema";
import { Bone } from "../Bone";
import { ShowPlate } from "../ShowPlate";
import s from "../endgame.module.css";

const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

/** A share of a goal as a CSS width; at least a sliver, so a small sum still shows. */
function percent(raised: number, goal: number): string {
  if (goal <= 0) return "0%";
  return `${Math.max(2, Math.min(100, Math.round((raised / goal) * 100)))}%`;
}

/** Gold on a hairline track with quarter ticks (spec §4: the Causes instrument). */
function Meter({ raised, goal, small = false }: { raised: number; goal: number; small?: boolean }) {
  return (
    <div
      className={cn(s.meter, small && s.meterSmall)}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={goal}
      aria-valuenow={raised}
      aria-valuetext={`${formatUsd(raised)} of ${formatUsd(goal)}`}
    >
      <span className={s.meterFill} style={{ width: percent(raised, goal) }} />
    </div>
  );
}

function CampaignRow({ campaign, show, first }: { campaign: Campaign; show: RequestedShow | undefined; first: string }) {
  return (
    <li className={s.campaignRow}>
      {show ? <ShowPlate show={show.show} sizes="32px" className={s.campaignPlate} /> : null}
      <div className={s.campaignBody}>
        <p className={s.campaignName}>
          {first} on {show ? show.show.name : "a show"}
        </p>
        <Meter raised={campaign.pledgedUsd} goal={campaign.goalUsd} small />
        <p className={s.meta}>
          {formatUsd(campaign.pledgedUsd)} of {formatUsd(campaign.goalUsd)} · {plural(campaign.backers, "backer", "backers")}
        </p>
      </div>
    </li>
  );
}

function CausePanel({
  cause,
  funding,
  shows,
  first,
  voteHref,
}: {
  cause: Cause;
  funding: CauseFunding;
  shows: Map<string, RequestedShow>;
  first: string;
  voteHref: string;
}) {
  const logo = resolveAvatarSrc(cause.org.logoUrl);
  return (
    <article className={s.cause} aria-labelledby={`cause-${cause.id}`}>
      {/* A beneficiary wears the green ring (the house mark from pledging: people gold, shows violet, fans teal). */}
      <div className={s.causeLogo}>
        <span className={s.causeLogoSpacer}>
          <span className={s.causeLogoArt}>
            <span aria-hidden>{twoInitials(cause.org.name)}</span>
            {logo ? <AvatarPhoto src={logo} alt="" fill sizes="92px" className={s.causeLogoImg} /> : null}
          </span>
        </span>
      </div>
      <h3 id={`cause-${cause.id}`} className={s.causeName}>
        {cause.name}
      </h3>
      <a className={s.causeOrg} href={cause.org.url} {...EXTERNAL}>
        {cause.org.name} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
      </a>

      <div className={s.causeBlock}>
        <p className={s.causeLabel}>Why it matters to {first}</p>
        {cause.why.quote ? <blockquote className={s.causeQuote}>{cause.why.quote}</blockquote> : null}
        <p className={s.causeWhy}>{cause.why.context}</p>
        <p className={s.source}>
          Source:{" "}
          <a href={cause.why.source.url} {...EXTERNAL}>
            {cause.why.source.publisher}
          </a>
        </p>
      </div>

      <div className={s.causeBlock}>
        <p className={s.causeLabel}>On the public record</p>
        <ul className={s.giving}>
          {cause.giving.map((g) => (
            <li key={`${g.label}-${g.source.url}`} className={s.givingRow}>
              {g.amountUsd ? <span className={s.givingAmount}>{formatUsd(g.amountUsd)}</span> : null}
              <span className={s.givingLabel}>
                {g.label}
                {g.year ? ` (${g.year})` : ""}
              </span>
              <span className={s.source}>
                <a href={g.source.url} {...EXTERNAL}>
                  {g.source.publisher}
                </a>
              </span>
            </li>
          ))}
        </ul>
        {cause.initiatives.length > 0 ? (
          <ul className={s.initiatives} aria-label="Named initiatives">
            {cause.initiatives.map((name) => (
              <li key={name} className={s.initiative}>
                {name}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className={cn(s.causeBlock, s.causeDlogos)}>
        <p className={s.causeLabel}>On dLogos</p>
        {funding.campaigns.length > 0 ? (
          <>
            <p className={s.causeRaised}>
              <span className={s.causeRaisedValue}>{formatUsd(funding.raisedUsd)}</span> raised of {formatUsd(funding.goalUsd)}
            </p>
            <Meter raised={funding.raisedUsd} goal={funding.goalUsd} />
            <p className={s.meta}>
              {plural(funding.backers, "backer", "backers")} across {plural(funding.campaigns.length, "campaign", "campaigns")}
            </p>
            <ul className={s.campaigns}>
              {funding.campaigns.map((c) => (
                <CampaignRow key={c.id} campaign={c} show={shows.get(c.showId)} first={first} />
              ))}
            </ul>
          </>
        ) : (
          <p className={s.note}>
            No dLogos campaign funds this cause yet. The first one starts with a nomination.{" "}
            <Link href={voteHref} prefetch={false} className={s.inlineLink}>
              Nominate {first}
            </Link>
          </p>
        )}
      </div>
    </article>
  );
}

/** Causes (spec §3): arch-topped windows, each the real record and the mock dLogos campaigns funding it now. */
export async function CausesBody({ model }: { model: PageModel }) {
  const { causes, campaigns, shows } = await loadSection(model, "causes");
  const byId = new Map(shows.map((show) => [show.id, show]));
  const first = model.research.identity.firstName;
  return (
    <div className={cn(s.causes, s.reveal)} data-section-body>
      {causes.map((cause, i) => (
        <CausePanel
          key={cause.id}
          cause={cause}
          funding={fundingForCause(campaigns, i)}
          shows={byId}
          first={first}
          voteHref={model.voteHref}
        />
      ))}
    </div>
  );
}

/** The streaming fallback: three empty windows. */
export function CausesSkeleton() {
  return (
    <div className={s.causes} aria-busy="true" aria-label="Loading the causes">
      {[0, 1, 2].map((i) => (
        <div key={i} className={cn(s.cause, s.causeBones)}>
          <Bone className={s.boneLogo} />
          <Bone className={s.boneLineM} />
          <div className={s.boneStack}>
            <Bone className={s.boneLineL} />
            <Bone className={s.boneLineL} />
            <Bone className={s.boneLineM} />
          </div>
          <Bone className={s.boneMeter} />
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Append the Causes CSS block**

```css
/* ── Causes: arch-topped windows ────────────────────────────────────── */

.causes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 22px;
  align-items: start;
}

.cause {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  min-width: 0;
  padding: 44px 30px 30px;
  text-align: center;
  border-radius: 190px 190px 26px 26px;
  border: 1px solid var(--hairline);
  background:
    radial-gradient(70% 30% at 50% 0%, var(--gold-glow), transparent 75%),
    var(--raised);
  box-shadow: var(--shadow);
}

/* The window's inner frame: a second arch in gold hairline. */
.cause::before {
  content: "";
  position: absolute;
  inset: 10px;
  border-radius: 180px 180px 18px 18px;
  border: 1px solid var(--gold-line-soft);
  pointer-events: none;
}

.causeLogo {
  position: relative;
  width: 92px;
  height: 92px;
  padding: 3px;
  border-radius: 50%;
  background: linear-gradient(90deg, #6ee7b7, #34d399, #059669);
  box-shadow: 0 18px 40px -22px rgba(5, 150, 105, 0.7);
}

.causeLogoSpacer {
  display: block;
  width: 100%;
  height: 100%;
  padding: 3px;
  border-radius: 50%;
  background: var(--paper);
}

/* Logos are drawn for white, so the disc stays white in both themes. */
.causeLogoArt {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: 50%;
  background: #fff;
  color: #047857;
  font-size: 22px;
  font-weight: 600;
}

.causeLogoImg {
  object-fit: contain;
  padding: 12px;
  background: #fff;
}

.causeName {
  font-size: 22px;
  line-height: 1.2;
  letter-spacing: -0.015em;
  font-weight: 600;
  text-wrap: balance;
}

.causeOrg {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: -8px;
  font-size: 14px;
  color: var(--accent-ink);
}

.causeOrg:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.causeBlock {
  display: grid;
  gap: 8px;
  width: 100%;
  padding-top: 16px;
  border-top: 1px solid var(--hairline);
  text-align: left;
}

/*
 * The dLogos layer sits in its own inset, so the public record above it and the platform's campaigns
 * never read as one ledger. Paper, not --surface: the meter track inside is --surface and would vanish.
 * Declared after .causeBlock on purpose: equal specificity, so source order decides padding and border.
 */
.causeDlogos {
  margin-top: 4px;
  padding: 16px 18px 18px;
  border-top: 0;
  border-radius: 18px;
  background: var(--paper);
  box-shadow: inset 0 0 0 1px var(--hairline);
}

.causeLabel {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-muted);
}

.causeQuote {
  margin: 0;
  font-size: 18px;
  line-height: 1.4;
  font-style: italic;
}

.causeQuote::before {
  content: "\201C";
  margin-right: 2px;
  color: var(--gold-1);
}

.causeQuote::after {
  content: "\201D";
  margin-left: 2px;
  color: var(--gold-1);
}

.causeWhy {
  font-size: 15px;
  line-height: 1.55;
  color: var(--body-c);
}

.giving {
  display: grid;
  gap: 12px;
}

.givingRow {
  display: grid;
  gap: 2px;
}

/* A large numeral may wear gold (3.9:1 on paper passes at this size and weight). */
.givingAmount {
  font-size: 24px;
  line-height: 1.1;
  letter-spacing: -0.02em;
  font-weight: 600;
  color: var(--gold-1);
  font-variant-numeric: tabular-nums;
}

.givingLabel {
  font-size: 15px;
  line-height: 1.45;
}

.initiatives {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.initiative {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--body-c);
  border: 1px solid var(--hairline-strong);
}

.causeRaised {
  font-size: 15px;
  color: var(--body-c);
}

.causeRaisedValue {
  font-size: 30px;
  line-height: 1;
  letter-spacing: -0.03em;
  font-weight: 560;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.meter {
  position: relative;
  height: 10px;
  overflow: hidden;
  border-radius: 999px;
  background:
    linear-gradient(90deg, transparent calc(25% - 1px), var(--hairline-strong) calc(25% - 1px), var(--hairline-strong) 25%, transparent 25%),
    linear-gradient(90deg, transparent calc(50% - 1px), var(--hairline-strong) calc(50% - 1px), var(--hairline-strong) 50%, transparent 50%),
    linear-gradient(90deg, transparent calc(75% - 1px), var(--hairline-strong) calc(75% - 1px), var(--hairline-strong) 75%, transparent 75%),
    var(--surface);
}

.meterSmall {
  height: 6px;
}

.meterFill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--gold-1), var(--gold-2));
  box-shadow: 0 0 12px var(--gold-glow);
}

.campaigns {
  display: grid;
  gap: 12px;
  margin-top: 6px;
}

.campaignRow {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.campaignPlate {
  --plate-size: 32px;
}

.campaignBody {
  display: grid;
  flex: 1;
  gap: 6px;
  min-width: 0;
}

.campaignName {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
}

.inlineLink {
  font-weight: 600;
  color: var(--accent-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.causeBones {
  min-height: 520px;
}

.boneLogo {
  width: 92px;
  height: 92px;
  border-radius: 50%;
}

.boneMeter {
  width: 100%;
  height: 10px;
  margin-top: auto;
  border-radius: 999px;
}

@media (max-width: 640px) {
  .cause {
    padding: 38px 20px 24px;
    border-radius: 160px 160px 22px 22px;
  }

  .cause::before {
    border-radius: 150px 150px 14px 14px;
  }

  .causeBones {
    min-height: 420px;
  }
}
```

- [ ] **Step 5: Register the section in `Slots.tsx`**

Add the import below the Topics import:

```tsx
import { CausesBody, CausesSkeleton } from "./Causes";
```

Add the entry after `topics` in `REGISTRY`:

```tsx
  causes: { Body: CausesBody, Skeleton: CausesSkeleton, label: "Causes" },
```

- [ ] **Step 6: Run the tests to see them pass**

Same command as Step 2. Expected: `Tests: 3 passed`.

- [ ] **Step 7: Look at it**

In the Browser pane open `http://localhost:3264/prototypes/speakers/mamdani?stream=slow`: three (or two) windows, each logo inside its green ring (or the org's initials when the logo is null), the giving list with sources, the meter. Screenshot at desktop and 390px. A cause without a campaign must read "No dLogos campaign funds this cause yet." Check the console in a fresh tab.

- [ ] **Step 8: Checkpoint**

No commit.

---

### Task 13: Biggest fans and Live

**Files:**
- Create: `_components/sections/Fans.tsx`, `_components/sections/Live.tsx`, `_components/islands/LiveFeed.tsx`
- Modify: `_components/endgame.module.css` (append the block below)
- Modify: `_components/sections/Slots.tsx` (two imports, two registry entries)
- Test: `_components/__tests__/Fans.test.tsx`, `_components/__tests__/LiveFeed.test.tsx`

**Interfaces:**
- Consumes: `loadSection` (Task 7: `fans` → `{ fans, fanCount }`, `live` → `{ lines, lastHour }`); `rankFans`, `fanStatuses`, `FAN_STATUSES`, `type FanStatus`, `type LiveLine`, `type LastHour` (Task 4); `formatInt`, `formatUsd`, `plural`, `relativeMinutes` (Task 3); `Bone` (Task 8); `RankBadge`, `HexagonVoterAvatar`, `twoInitials`; CSS classes `reqRank`, `reqVotesUnit`, `reqNote`, `boneReqRow` (Task 11).
- Produces: `FansBody({ model })`, `FansSkeleton()`; `LiveBody({ model })`, `LiveSkeleton()`; `LiveFeed({ lines, speaker })`, the third and last client island. Its rows carry `data-live-key` (Task 15 reads it).

- [ ] **Step 1: Write the failing tests**

Create `app/(app)/prototypes/speakers/_components/__tests__/Fans.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { FAN_STATUSES, rankFans } from "../../_lib/derive";
import { formatInt } from "../../_lib/format";
import { buildPageModel } from "../../_lib/model";
import { FansBody } from "../sections/Fans";

const STAGING = "https://nlwezarmekvpiyifvudk.supabase.co";

describe("FansBody", () => {
  it("stands the top three on the podium and gives each status to exactly one fan", async () => {
    const model = buildPageModel("lebron", { stream: "off" }, STAGING);
    render(await FansBody({ model }));
    const podium = Array.from(screen.getByRole("list", { name: "Top three fans" }).children);
    expect(podium.map((li) => li.getAttribute("data-rank"))).toEqual(["1", "2", "3"]);
    expect(podium[0].textContent).toContain(rankFans(model.mock.fans)[0].name);
    for (const status of FAN_STATUSES) expect(screen.getAllByText(status)).toHaveLength(1);
  });

  it("counts the fans beyond the leaderboard", async () => {
    const model = buildPageModel("lebron", { stream: "off" }, STAGING);
    const { container } = render(await FansBody({ model }));
    const more = formatInt(model.mock.fanCount - model.mock.fans.length);
    expect(container.textContent).toContain(`${more} more fans back ${model.research.identity.firstName}.`);
  });
});
```

Create `app/(app)/prototypes/speakers/_components/__tests__/LiveFeed.test.tsx`:

```tsx
import { act, render, screen } from "@testing-library/react";
import { liveLines } from "../../_lib/derive";
import { MockLayerSchema } from "../../_lib/schema";
import { hassabisMock } from "../../_data/mock/hassabis";
import { LiveFeed } from "../islands/LiveFeed";

const lines = liveLines(MockLayerSchema.parse(hassabisMock));

function rows(): HTMLElement[] {
  return Array.from(screen.getByRole("list", { name: "Live activity" }).children) as HTMLElement[];
}

describe("LiveFeed", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("starts on the newest seven, with the times the server printed", () => {
    render(<LiveFeed lines={lines} speaker="Demis" />);
    expect(rows()).toHaveLength(7);
    expect(rows()[0].textContent).toContain("Felix Wagner voted for Demis on Dwarkesh Podcast");
    expect(rows()[0].textContent).toContain("1 min ago");
  });

  it("brings in the next line on its cadence and keeps seven", () => {
    jest.useFakeTimers();
    render(<LiveFeed lines={lines} speaker="Demis" />);
    act(() => {
      jest.advanceTimersByTime(4200);
    });
    expect(rows()).toHaveLength(7);
    expect(rows()[0].getAttribute("data-live-key")).toBe(`${lines[7].id}:1`);
    expect(rows()[0].textContent).toContain("just now");
  });

  it("holds still under reduced motion", () => {
    jest.useFakeTimers();
    const original = window.matchMedia;
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }));
    try {
      render(<LiveFeed lines={lines} speaker="Demis" />);
      act(() => {
        jest.advanceTimersByTime(20_000);
      });
      expect(rows()[0].getAttribute("data-live-key")).toBe(`${lines[0].id}:0`);
    } finally {
      window.matchMedia = original;
    }
  });
});
```

- [ ] **Step 2: Run them to see them fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_components/__tests__/(Fans|LiveFeed)' 2>&1 | tail -6
```

Expected: FAIL, `Cannot find module '../sections/Fans'` and `Cannot find module '../islands/LiveFeed'`.

- [ ] **Step 3: Write `_components/sections/Fans.tsx`**

```tsx
import { HexagonVoterAvatar, twoInitials } from "@/app/_shared/primitives/avatars";
import { RankBadge } from "@/app/_shared/primitives/RankBadge";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { fanStatuses, rankFans, type FanStatus } from "../../_lib/derive";
import { formatInt, formatUsd, plural } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import type { Fan } from "../../_lib/schema";
import { Bone } from "../Bone";
import s from "../endgame.module.css";

/** "Backs 7 shows · 3 questions · $400 pledged": what the fan has done, and nothing they have not. */
function fanLine(fan: Fan): string {
  const parts = [`Backs ${plural(fan.votes, "show", "shows")}`];
  if (fan.questions > 0) parts.push(plural(fan.questions, "question", "questions"));
  if (fan.pledgedUsd > 0) parts.push(`${formatUsd(fan.pledgedUsd)} pledged`);
  return parts.join(" · ");
}

function Statuses({ statuses }: { statuses: FanStatus[] }) {
  if (statuses.length === 0) return null;
  return (
    <ul className={s.statuses} aria-label="Status">
      {statuses.map((status) => (
        <li key={status} className={s.status}>
          {status}
        </li>
      ))}
    </ul>
  );
}

function PodiumFan({ fan, rank, statuses }: { fan: Fan; rank: number; statuses: FanStatus[] }) {
  return (
    <li className={s.fanSlot} data-rank={rank}>
      <div className={s.fanMark}>
        <HexagonVoterAvatar initials={twoInitials(fan.name)} size={rank === 1 ? "xl" : "lg"} />
        <RankBadge rank={rank} size="lg" className={s.fanBadge} />
      </div>
      <p className={s.fanName}>{fan.name}</p>
      <p className={s.fanBrought}>
        <span className={s.fanBroughtValue}>{formatInt(fan.recruited)}</span> voters brought
      </p>
      <p className={s.fanLine}>{fanLine(fan)}</p>
      <Statuses statuses={statuses} />
    </li>
  );
}

function FanRow({ fan, rank, statuses }: { fan: Fan; rank: number; statuses: FanStatus[] }) {
  return (
    <li className={s.fanRow}>
      <span className={s.reqRank}>{rank}</span>
      <HexagonVoterAvatar initials={twoInitials(fan.name)} size="md" className={s.fanRowHex} />
      <div className={s.fanRowBody}>
        <p className={s.fanRowName}>{fan.name}</p>
        <p className={s.meta}>{fanLine(fan)}</p>
      </div>
      <Statuses statuses={statuses} />
      <p className={s.fanRowBrought}>
        {formatInt(fan.recruited)} <span className={s.reqVotesUnit}>voters brought</span>
      </p>
    </li>
  );
}

/** Biggest fans (spec §3): a podium and a leaderboard, every status computed from the numbers. */
export async function FansBody({ model }: { model: PageModel }) {
  const { fans, fanCount } = await loadSection(model, "fans");
  const ranked = rankFans(fans);
  const statuses = fanStatuses(fans);
  return (
    <div className={s.reveal} data-section-body>
      <ol className={cn(s.fanPodium, s.card)} aria-label="Top three fans">
        {ranked.slice(0, 3).map((fan, i) => (
          <PodiumFan key={fan.id} fan={fan} rank={i + 1} statuses={statuses.get(fan.id) ?? []} />
        ))}
      </ol>
      <ol className={cn(s.fanRows, s.card)} aria-label="The leaderboard" start={4}>
        {ranked.slice(3).map((fan, i) => (
          <FanRow key={fan.id} fan={fan} rank={i + 4} statuses={statuses.get(fan.id) ?? []} />
        ))}
      </ol>
      <p className={cn(s.note, s.reqNote)}>
        {formatInt(fanCount - fans.length)} more fans back {model.research.identity.firstName}.
      </p>
    </div>
  );
}

/** The streaming fallback: three hexagon cards and four rows. */
export function FansSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the biggest fans">
      <div className={cn(s.fanPodium, s.card)}>
        {[1, 2, 3].map((rank) => (
          <div key={rank} className={s.fanSlot} data-rank={rank}>
            <Bone className={s.boneHex} />
            <Bone className={s.boneLineM} />
            <Bone className={s.boneLineS} />
          </div>
        ))}
      </div>
      <div className={cn(s.fanRows, s.card)}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={s.boneReqRow}>
            <Bone className={s.boneIcon} />
            <div className={s.boneStack}>
              <Bone className={s.boneLineM} />
              <Bone className={s.boneLineS} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Write `_components/islands/LiveFeed.tsx`**

```tsx
"use client";

import { useEffect, useState } from "react";
import { ChevronUp, CircleDollarSign, MessageCircle, Share2, Star, type LucideIcon } from "lucide-react";
import type { LiveLine } from "../../_lib/derive";
import { formatUsd, relativeMinutes } from "../../_lib/format";
import type { LiveKind } from "../../_lib/schema";
import s from "../endgame.module.css";

/** How many lines show at once. */
const VISIBLE = 7;
/** The gaps between arrivals, cycled, so the feed never ticks like a metronome. */
const CADENCE_MS = [4200, 5600, 3800, 6400] as const;
/** How often the relative times move on. */
const CLOCK_MS = 30_000;

const ICON: Record<LiveKind, LucideIcon> = {
  vote: ChevronUp,
  pledge: CircleDollarSign,
  question: MessageCircle,
  share: Share2,
  follow: Star,
};

type Row = { key: string; line: LiveLine; arrivedAt: number | null };

function Sentence({ line, speaker }: { line: LiveLine; speaker: string }) {
  const fan = <b className={s.liveName}>{line.fan}</b>;
  const show = line.show ? <b className={s.liveName}>{line.show}</b> : null;
  switch (line.kind) {
    case "vote":
      return (
        <>
          {fan} voted for {speaker}
          {show ? <> on {show}</> : null}
        </>
      );
    case "pledge":
      return (
        <>
          {fan} pledged {formatUsd(line.amountUsd ?? 0)} to bring {speaker}
          {show ? <> to {show}</> : null}
        </>
      );
    case "question":
      return (
        <>
          {fan} asked: &ldquo;{line.text}&rdquo;
        </>
      );
    case "share":
      return (
        <>
          {fan} shared {speaker}&rsquo;s page
        </>
      );
    case "follow":
      return (
        <>
          {fan} started following {speaker}
        </>
      );
  }
}

/**
 * The live feed (spec §5), the page's only continuous motion below the hero. The first render
 * prints each line's fixed minutesAgo, so the server and the client agree; after mount the
 * queued lines arrive on a varied cadence (a hidden tab holds them back), and the times move on.
 * Under reduced motion nothing arrives. Every event is mock, covered by the Prototype mark.
 */
export function LiveFeed({ lines, speaker }: { lines: LiveLine[]; speaker: string }) {
  const [rows, setRows] = useState<Row[]>(() =>
    lines.slice(0, VISIBLE).map((line) => ({ key: `${line.id}:0`, line, arrivedAt: null })),
  );
  // Null until the first tick or arrival, so nothing before then can differ from the server's text.
  const [clock, setClock] = useState<{ start: number; now: number } | null>(null);

  useEffect(() => {
    const start = Date.now();
    const tick = setInterval(() => setClock({ start, now: Date.now() }), CLOCK_MS);
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (lines.length > VISIBLE && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      let next = VISIBLE;
      let arrivals = 0;
      const arrive = () => {
        if (!document.hidden) {
          arrivals += 1;
          const line = lines[next % lines.length];
          next += 1;
          const now = Date.now();
          const key = `${line.id}:${arrivals}`;
          setRows((current) => [{ key, line, arrivedAt: now }, ...current].slice(0, VISIBLE));
          setClock({ start, now });
        }
        timer = setTimeout(arrive, CADENCE_MS[arrivals % CADENCE_MS.length]);
      };
      timer = setTimeout(arrive, CADENCE_MS[0]);
    }
    return () => {
      clearInterval(tick);
      clearTimeout(timer);
    };
  }, [lines]);

  return (
    <ol className={s.liveList} aria-label="Live activity">
      {rows.map(({ key, line, arrivedAt }) => {
        const Icon = ICON[line.kind];
        const minutes = !clock
          ? line.minutesAgo
          : arrivedAt !== null
            ? Math.floor((clock.now - arrivedAt) / 60_000)
            : line.minutesAgo + Math.floor((clock.now - clock.start) / 60_000);
        return (
          <li key={key} className={arrivedAt !== null ? `${s.liveRow} ${s.liveIn}` : s.liveRow} data-live-key={key} data-kind={line.kind}>
            <span className={s.liveIcon} aria-hidden>
              <Icon className="h-4 w-4" />
            </span>
            <p className={s.liveText}>
              <Sentence line={line} speaker={speaker} />
            </p>
            <span className={s.liveWhen}>{relativeMinutes(minutes)}</span>
          </li>
        );
      })}
    </ol>
  );
}
```

- [ ] **Step 5: Write `_components/sections/Live.tsx`**

```tsx
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import type { LastHour } from "../../_lib/derive";
import { formatUsd, plural } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import { Bone } from "../Bone";
import { LiveFeed } from "../islands/LiveFeed";
import s from "../endgame.module.css";

/** "13 actions in the last hour: 6 votes, 2 pledges worth $600, 2 questions." */
function summary(h: LastHour): string {
  const pledges = h.pledges > 0 ? `${plural(h.pledges, "pledge", "pledges")} worth ${formatUsd(h.pledgedUsd)}` : "no pledges";
  return `${plural(h.total, "action", "actions")} in the last hour: ${plural(h.votes, "vote", "votes")}, ${pledges}, ${plural(h.questions, "question", "questions")}.`;
}

/** Live (spec §3): the last hour in one line, then the feed. */
export async function LiveBody({ model }: { model: PageModel }) {
  const { lines, lastHour } = await loadSection(model, "live");
  return (
    <div className={cn(s.liveCard, s.card, s.reveal)} data-section-body>
      <div className={s.liveHead}>
        <span className={s.pulse} aria-hidden />
        <p className={s.liveSummary}>{summary(lastHour)}</p>
      </div>
      <LiveFeed lines={lines} speaker={model.research.identity.firstName} />
    </div>
  );
}

/** The streaming fallback: the summary line and seven rows. */
export function LiveSkeleton() {
  return (
    <div className={cn(s.liveCard, s.card)} aria-busy="true" aria-label="Loading live activity">
      <div className={s.liveHead}>
        <Bone className={s.boneLineM} />
      </div>
      <div className={s.liveBones}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className={s.boneLiveRow}>
            <Bone className={s.boneIcon} />
            <Bone className={s.boneLineL} />
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Append the Fans and Live CSS block**

```css
/* ── Biggest fans ───────────────────────────────────────────────────── */

.fanPodium {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: end;
  gap: 18px;
  padding: 36px 28px 30px;
  background:
    radial-gradient(40% 60% at 50% 0%, rgba(20, 184, 166, 0.12), transparent 72%),
    var(--raised);
}

.fanSlot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 22px 16px 20px;
  text-align: center;
  border-radius: 22px;
  border: 1px solid var(--hairline);
  background: var(--paper);
}

.fanSlot[data-rank="1"] {
  order: 2;
  padding-top: 34px;
  padding-bottom: 30px;
  border-color: var(--gold-line);
  box-shadow: var(--shadow-lift);
}

.fanSlot[data-rank="2"] {
  order: 1;
}

.fanSlot[data-rank="3"] {
  order: 3;
}

.fanMark {
  position: relative;
  margin-bottom: 6px;
}

.fanBadge {
  position: absolute;
  top: -4px;
  left: -8px;
  box-shadow: 0 0 0 2px var(--paper);
}

.fanName {
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
}

.fanBrought {
  font-size: 14px;
  color: var(--body-c);
}

.fanBroughtValue {
  display: block;
  font-size: 30px;
  line-height: 1.1;
  letter-spacing: -0.02em;
  font-weight: 560;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.fanSlot[data-rank="1"] .fanBroughtValue {
  font-size: 38px;
}

.fanLine {
  font-size: 13px;
  line-height: 1.45;
  color: var(--ink-muted);
}

.statuses {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 4px;
}

.status {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  color: var(--ink);
  background: color-mix(in srgb, var(--gold-2) 26%, transparent);
  border: 1px solid var(--gold-line-soft);
}

.fanRows {
  margin-top: 18px;
  padding: 6px 24px;
}

.fanRow {
  display: grid;
  grid-template-columns: 28px 40px minmax(0, 1fr) auto auto;
  grid-template-areas: "rank hex body statuses brought";
  align-items: center;
  gap: 16px;
  padding: 14px 0;
  border-top: 1px solid var(--hairline);
}

.fanRow:first-child {
  border-top: 0;
}

.fanRowHex {
  grid-area: hex;
}

.fanRowBody {
  grid-area: body;
  min-width: 0;
}

.fanRowName {
  font-size: 15px;
  font-weight: 600;
}

.fanRow .statuses {
  grid-area: statuses;
  justify-content: flex-end;
  margin-top: 0;
}

.fanRowBrought {
  grid-area: brought;
  font-size: 17px;
  font-weight: 600;
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.boneHex {
  width: 56px;
  height: 64px;
  border-radius: 0;
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
}

.boneIcon {
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  border-radius: 50%;
}

/* ── Live ───────────────────────────────────────────────────────────── */

.liveCard {
  overflow: hidden;
}

.liveHead {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 28px;
  border-bottom: 1px solid var(--hairline);
}

.pulse {
  position: relative;
  flex-shrink: 0;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #10b981;
}

.pulse::after {
  content: "";
  position: absolute;
  inset: -5px;
  border-radius: 50%;
  border: 2px solid #10b981;
  opacity: 0;
  animation: pulse 2.4s var(--ease) infinite;
}

.liveSummary {
  font-size: 15px;
  line-height: 1.45;
  color: var(--body-c);
}

.liveList {
  padding: 4px 28px 10px;
}

.liveRow {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto;
  grid-template-areas: "icon text when";
  align-items: center;
  gap: 14px;
  padding: 13px 0;
  border-top: 1px solid var(--hairline);
}

.liveRow:first-child {
  border-top: 0;
}

.liveIcon {
  grid-area: icon;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  color: var(--accent-ink);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
}

.liveRow[data-kind="pledge"] .liveIcon {
  color: var(--gold-1);
  background: color-mix(in srgb, var(--gold-2) 22%, transparent);
}

.liveRow[data-kind="question"] .liveIcon {
  color: var(--ink);
  background: var(--surface);
}

.liveText {
  grid-area: text;
  min-width: 0;
  font-size: 15px;
  line-height: 1.45;
  color: var(--body-c);
  overflow-wrap: anywhere;
}

.liveName {
  font-weight: 600;
  color: var(--ink);
}

.liveWhen {
  grid-area: when;
  font-size: 13px;
  white-space: nowrap;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}

/* A new line slides in from the top with a brief gold flash (spec §4). */
.liveIn {
  animation:
    liveIn 0.7s var(--ease) both,
    liveFlash 1.6s var(--ease) both;
}

.liveBones {
  display: grid;
  gap: 22px;
  padding: 18px 28px 22px;
}

.boneLiveRow {
  display: flex;
  align-items: center;
  gap: 14px;
}

@keyframes liveIn {
  from {
    opacity: 0;
    transform: translateY(-12px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes liveFlash {
  from {
    background-color: color-mix(in srgb, var(--gold-2) 30%, transparent);
  }
  to {
    background-color: transparent;
  }
}

@keyframes pulse {
  from {
    opacity: 0.8;
    transform: scale(0.6);
  }
  to {
    opacity: 0;
    transform: scale(1.6);
  }
}

@media (max-width: 720px) {
  /* On a phone the podium stacks in rank order: a status chip is wider than a third of 390px. */
  .fanPodium {
    grid-template-columns: 1fr;
    gap: 10px;
    padding: 16px;
  }

  .fanSlot[data-rank] {
    order: 0;
  }

  .fanRows {
    padding: 4px 16px;
  }

  .fanRow {
    grid-template-columns: 22px 40px minmax(0, 1fr) auto;
    grid-template-areas:
      "rank hex body brought"
      "rank hex statuses statuses";
    gap: 6px 12px;
  }

  .fanRow .statuses {
    justify-content: flex-start;
  }

  .fanRowBrought {
    font-size: 15px;
  }

  .liveHead {
    padding: 14px 18px;
  }

  .liveList {
    padding: 2px 18px 8px;
  }

  .liveRow {
    grid-template-columns: 30px minmax(0, 1fr);
    grid-template-areas:
      "icon text"
      "icon when";
    gap: 2px 12px;
  }

  .liveIcon {
    width: 30px;
    height: 30px;
  }

  .liveBones {
    padding: 14px 18px 18px;
  }
}
```

- [ ] **Step 7: Register both sections in `Slots.tsx`**

Add the imports below the Causes import:

```tsx
import { FansBody, FansSkeleton } from "./Fans";
import { LiveBody, LiveSkeleton } from "./Live";
```

Add the entries after `causes` in `REGISTRY`:

```tsx
  fans: { Body: FansBody, Skeleton: FansSkeleton, label: "Biggest fans" },
  live: { Body: LiveBody, Skeleton: LiveSkeleton, label: "Live" },
```

Every section id in `SECTIONS` now has an entry.

- [ ] **Step 8: Run the tests to see them pass**

Same command as Step 2. Expected: `Tests: 5 passed` (2 Fans, 3 LiveFeed).

- [ ] **Step 9: Look at it**

In the Browser pane open `http://localhost:3264/prototypes/speakers/musk`. Scroll to Biggest fans: three hexagon cards, rank 1 in the middle (stacked in rank order at 390px), status chips, the leaderboard from 4. Scroll to Live and front the tab with a `computer` screenshot (a hidden tab holds the feed, by design): within about six seconds a line slides in at the top with a gold flash. Screenshot both sections at desktop and 390px; check the console in a fresh tab.

- [ ] **Step 10: Checkpoint**

No commit.

---

### Task 14: The index

**Files:**
- Create: `page.tsx` (the index route), `_components/SpeakerCard.tsx`
- Modify: `_components/endgame.module.css` (append the block below)
- Test: `_components/__tests__/SpeakerCard.test.tsx`

**Interfaces:**
- Consumes: `SPEAKER_KEYS`, `type SpeakerKey` (Task 1); `speakerEntry`, `type SpeakerEntry` (Task 7); `deriveTriad` (Task 4); `formatInt`, `formatUsdCompact`, `plural` (Task 3); `previewRoutesEnabled` (Task 6); `PrototypeMark` (Task 8); CSS classes `root`, `container`, `heroGrid`, `heroLight`, `h2Muted`, `portraitSpacer`, `portraitPhoto`, `portraitImg`, `note` (Task 8).
- Produces: `SpeakerCard({ speakerKey, entry })`; the `/prototypes/speakers` route.

- [ ] **Step 1: Write the failing test**

Create `app/(app)/prototypes/speakers/_components/__tests__/SpeakerCard.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { speakerEntry } from "../../_lib/registry";
import { SpeakerCard } from "../SpeakerCard";

describe("SpeakerCard", () => {
  it("links to the speaker's page and names them in a heading", () => {
    const entry = speakerEntry("mamdani");
    render(
      <ul>
        <SpeakerCard speakerKey="mamdani" entry={entry} />
      </ul>,
    );
    expect(screen.getByRole("link").getAttribute("href")).toBe("/prototypes/speakers/mamdani");
    expect(screen.getByRole("heading", { name: entry.research.identity.name })).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers/_components/__tests__/SpeakerCard' 2>&1 | tail -6
```

Expected: FAIL, `Cannot find module '../SpeakerCard'`.

- [ ] **Step 3: Write `_components/SpeakerCard.tsx`**

```tsx
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { resolveAvatarSrc, twoInitials } from "@/app/_shared/primitives/avatars";
import { deriveTriad } from "../_lib/derive";
import { formatInt, formatUsdCompact, plural } from "../_lib/format";
import type { SpeakerEntry } from "../_lib/registry";
import type { SpeakerKey } from "../_lib/schema";
import s from "./endgame.module.css";

/** One speaker on the index: the gold-ring portrait, who they are, and the triad in one line. */
export function SpeakerCard({ speakerKey, entry }: { speakerKey: SpeakerKey; entry: SpeakerEntry }) {
  const { identity } = entry.research;
  const triad = deriveTriad(entry.research, entry.mock);
  const photo = resolveAvatarSrc(identity.portraitUrl);
  return (
    <li>
      {/* A link may hold block content (its parent li allows flow content), so the name can be a real h2. */}
      <Link href={`/prototypes/speakers/${speakerKey}`} prefetch={false} className={s.speakerCard}>
        <div className={s.cardPortrait}>
          <div className={s.portraitSpacer}>
            <div className={s.portraitPhoto}>
              <span aria-hidden>{twoInitials(identity.name)}</span>
              {photo ? <AvatarPhoto src={photo} alt="" fill sizes="120px" className={s.portraitImg} /> : null}
            </div>
          </div>
        </div>
        <div className={s.cardBody}>
          <p className={s.cardDomains}>{identity.domains.join(" · ")}</p>
          <h2 className={s.cardName}>{identity.name}</h2>
          <p className={s.cardRole}>{identity.role}</p>
          <p className={s.cardTriad}>
            {plural(triad.conversations.count, "conversation", "conversations")} · {formatInt(triad.requested.votes)} votes ·{" "}
            {formatUsdCompact(triad.causes.raisedUsd)} raised
          </p>
          <p className={s.cardGo}>
            Open the page <ArrowRight className="h-4 w-4" aria-hidden />
          </p>
        </div>
      </Link>
    </li>
  );
}
```

- [ ] **Step 4: Run the test to see it pass**

Same command as Step 2. Expected: `Tests: 1 passed`.

- [ ] **Step 5: Write the index route, `page.tsx`**

```tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE_URL } from "@/lib/seo";
import { cn } from "@/utils/utils";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { previewRoutesEnabled } from "./_lib/gate";
import { speakerEntry } from "./_lib/registry";
import { SPEAKER_KEYS } from "./_lib/schema";
import { PrototypeMark } from "./_components/PrototypeMark";
import { SpeakerCard } from "./_components/SpeakerCard";
import s from "./_components/endgame.module.css";

/**
 * SPEAKER ENDGAME PROTOTYPE, the index (spec: docs/superpowers/specs/2026-10-06-speaker-endgame-prototype-design.md §3):
 * the four demo speakers, for picking one in a meeting. Preview-gated (a real 404 on dlogos.xyz) and noindex.
 */
export async function generateMetadata(): Promise<Metadata> {
  if (!previewRoutesEnabled()) return { title: "Not found" };
  return pageMetadata({
    title: "Speaker pages, the endgame | dLogos",
    description:
      "Four speakers on the public record: their recent conversations, the latest briefing, where fans want them next and the causes they back.",
    url: `${SITE_URL}/prototypes/speakers`,
    robots: "noindex, nofollow",
  });
}

export default function SpeakerEndgameIndex() {
  if (!previewRoutesEnabled()) notFound();
  return (
    <main className={s.root}>
      <section className={s.indexHero} aria-labelledby="index-title">
        <div className={s.heroGrid} aria-hidden />
        <div className={s.heroLight} aria-hidden />
        <PrototypeMark />
        <div className={s.container}>
          <h1 id="index-title" className={s.indexTitle}>
            Four speakers.{" "}
            <span className={s.h2Muted}>
              The speaker page as it will be: the public record, read by our research agent, and the fans behind every pairing.
            </span>
          </h1>
          <ul className={s.speakerGrid}>
            {SPEAKER_KEYS.map((key) => (
              <SpeakerCard key={key} speakerKey={key} entry={speakerEntry(key)} />
            ))}
          </ul>
          <p className={cn(s.note, s.indexNote)}>
            Add ?stream=slow to a page to stage its loading for a room, or ?stream=off to show it all at once.
          </p>
        </div>
      </section>
    </main>
  );
}
```

- [ ] **Step 6: Append the index CSS block**

```css
/* ── Index ──────────────────────────────────────────────────────────── */

.indexHero {
  position: relative;
  overflow: hidden;
  isolation: isolate;
  padding: 88px 0 120px;
}

.indexTitle {
  max-width: 980px;
  font-size: clamp(34px, 5vw, 64px);
  line-height: 1.02;
  letter-spacing: -0.035em;
  font-weight: 560;
  text-wrap: balance;
}

.speakerGrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
  margin-top: 48px;
}

.speakerCard {
  display: flex;
  align-items: center;
  gap: 24px;
  height: 100%;
  padding: 26px;
  border-radius: var(--radius-card);
  background: var(--raised);
  border: 1px solid var(--hairline);
  box-shadow: var(--shadow);
  transition:
    transform 0.35s var(--ease),
    box-shadow 0.35s var(--ease);
}

.speakerCard:hover {
  transform: translateY(-4px);
  box-shadow: var(--shadow-lift);
}

.cardPortrait {
  position: relative;
  display: block;
  flex-shrink: 0;
  width: 120px;
  height: 120px;
  padding: 3px;
  border-radius: 50%;
  background: var(--gold-ring);
  box-shadow: 0 22px 46px -26px rgba(148, 120, 69, 0.75);
}

.cardPortrait .portraitPhoto {
  font-size: 30px;
}

.cardBody {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.cardDomains {
  font-size: 13px;
  color: var(--ink-muted);
}

.cardName {
  font-size: 26px;
  line-height: 1.1;
  letter-spacing: -0.02em;
  font-weight: 600;
}

.cardRole {
  display: -webkit-box;
  overflow: hidden;
  font-size: 15px;
  line-height: 1.45;
  color: var(--body-c);
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
}

.cardTriad {
  margin-top: 4px;
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.cardGo {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--accent-ink);
}

.indexNote {
  margin-top: 28px;
}

@media (max-width: 860px) {
  .speakerGrid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .indexHero {
    padding: 64px 0 88px;
  }

  .speakerCard {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
    padding: 20px;
  }

  .cardPortrait {
    width: 92px;
    height: 92px;
  }
}
```

- [ ] **Step 7: Type-check and look at it**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx tsc --noEmit -p tsconfig.json 2>&1 | tail -5
```

Expected: no output. In the Browser pane open `http://localhost:3264/prototypes/speakers`: four cards, two per row at desktop, one per row at 390px, the Prototype mark top right. Click one: its page opens.

- [ ] **Step 8: Checkpoint**

No commit. The prototype is feature-complete; Task 15 verifies it.

---

### Task 15: Verify on a production build, and hand over

**Files:**
- Create: `scripts/prototypes/verify-speaker-endgame.mjs`
- Run: everything else; no source edits unless a check fails (then fix at the source and re-run from Step 4).

**Interfaces:**
- Consumes: the whole route. DOM hooks it reads: `[data-section-body]` (every section body, Tasks 9 to 13), `[data-prototype-mark]` (Task 8), `[data-orbit-spin]` (Task 8), `[data-live-key]` (Task 13), `#intelligence input[name="brief-filter"]` and its labels (Task 10), `button[aria-label^="Play: "]` (Task 9), `#requested a[aria-label^="Vote for "]` (Task 11), the hero's "Share" button and the `Share speaker` dialog (Task 8).
- Produces: a pass/fail report and screenshots for Ankit.

- [ ] **Step 1: Run every prototype test**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx jest --testPathPatterns 'prototypes/speakers' 2>&1 | tail -6
```

Expected: `Test Suites: 13 passed, 13 total` and `Tests: 88 passed, 88 total` (71 in `_lib`, 17 in `_components`).

- [ ] **Step 2: Type-check and lint, once**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && npx tsc --noEmit -p tsconfig.json 2>&1 | tail -5; npx eslint "app/(app)/prototypes/speakers" scripts/prototypes; echo "eslint exit=$?"
```

Expected: tsc prints nothing; eslint prints no problems and `eslint exit=0`. Read the exit code, never a grep of the output (gotcha g213). Fix every warning in these files too.

- [ ] **Step 3: Write `scripts/prototypes/verify-speaker-endgame.mjs`**

```js
/**
 * Verifies the speaker endgame prototype against a running PRODUCTION build (spec §8;
 * docs/superpowers/plans/2026-10-06-speaker-endgame-prototype.md, Task 15). A dev server cannot
 * stand in: it neither minifies nor bundles the way production does (gotcha g115).
 * Usage, from the worktree root, with `next start` on BASE:
 *   BASE=http://localhost:3266 OUT=<dir> node scripts/prototypes/verify-speaker-endgame.mjs
 * Prints one line per check, then a total; exits 1 if any check failed. Screenshots land in OUT.
 */
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import jwt from "jsonwebtoken";
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:3266";
const OUT = process.env.OUT ?? path.join(process.cwd(), ".next-endgame-shots");
const HOST = new URL(BASE).host;
const SPEAKERS = ["hassabis", "mamdani", "lebron", "musk"];
const SECTIONS = ["conversations", "intelligence", "requested", "topics", "causes", "fans", "live"];
const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "390", width: 390, height: 844 },
];
const BACKGROUND = { light: "rgb(251, 246, 240)", dark: "rgb(14, 11, 22)" };

mkdirSync(OUT, { recursive: true });

const results = [];
function check(label, ok, detail = "") {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail && !ok ? `: ${detail}` : ""}`);
}

/** The identity cookie's secret, read from .env.local and never printed (gotcha g35). */
function cookieSecret() {
  const line = readFileSync(path.join(process.cwd(), ".env.local"), "utf8")
    .split("\n")
    .find((l) => l.startsWith("DLOGOS_USER_COOKIE_SECRET="));
  if (!line) throw new Error("DLOGOS_USER_COOKIE_SECRET is not in .env.local");
  return line
    .slice("DLOGOS_USER_COOKIE_SECRET=".length)
    .trim()
    .replace(/^["']|["']$/g, "");
}

async function newContext(browser, { theme, viewport, reducedMotion = "no-preference" }) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, reducedMotion });
  context.setDefaultTimeout(90_000);
  const domain = new URL(BASE).hostname;
  const cookies = [{ name: "site-access", value: "granted", domain, path: "/" }];
  if (theme === "dark") {
    // Dark exists only for a signed-in visitor (gotchas g137, g170): the shell verifies this JWT.
    // The profile does not exist, which the shell's viewer read treats as an empty viewer.
    const token = jwt.sign(
      { profile_id: "00000000-0000-4000-8000-000000000001", email: "endgame-verify@example.com", x_handle: null },
      cookieSecret(),
      { expiresIn: 3600 },
    );
    cookies.push({ name: "dlogos_user", value: token, domain, path: "/" });
    await context.addInitScript(() => window.localStorage.setItem("theme", "dark"));
  }
  await context.addCookies(cookies);
  return context;
}

/**
 * Page errors, failed images, and images fetched from anywhere but our own host. Every image on these
 * pages renders through AvatarPhoto (next/image, optimized), so even a trusted-CDN source that
 * resolveAvatarSrc passes through unproxied arrives via /_next/image on our host. A request to another
 * host therefore means a raw external <img> slipped in. Only the speaker pages assert this: they hold
 * no iframes until a click.
 */
function watch(page) {
  const seen = { errors: [], broken: [], unproxied: [] };
  page.on("pageerror", (error) => seen.errors.push(error.message));
  page.on("response", (response) => {
    if (response.request().resourceType() !== "image") return;
    const url = response.url();
    if (url.startsWith("data:")) return;
    if (response.status() >= 400) seen.broken.push(`${response.status()} ${url}`);
    if (new URL(url).host !== HOST) seen.unproxied.push(url);
  });
  return seen;
}

async function waitForSections(page) {
  for (const id of SECTIONS) await page.waitForSelector(`#${id} [data-section-body]`);
}

/** Top to bottom so lazy images load, then back to the top. */
async function scrollThrough(page) {
  await page.evaluate(async () => {
    const step = Math.max(400, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(800);
}

async function speakerPage(browser, { theme, viewport, key }) {
  const tag = `${theme} ${viewport.name} ${key}`;
  const context = await newContext(browser, { theme, viewport });
  const page = await context.newPage();
  const seen = watch(page);
  const response = await page.goto(`${BASE}/prototypes/speakers/${key}?stream=off`, { waitUntil: "domcontentloaded" });
  check(`${tag}: status 200`, response?.status() === 200, String(response?.status()));
  await waitForSections(page);
  await scrollThrough(page);
  const facts = await page.evaluate(() => {
    const root = document.documentElement;
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((el) => el.textContent ?? "");
    let ldParses = ld.length > 0;
    for (const text of ld) {
      try {
        JSON.parse(text);
      } catch {
        ldParses = false;
      }
    }
    const mark = document.querySelector("[data-prototype-mark]")?.getBoundingClientRect();
    return {
      h1: document.querySelectorAll("h1").length,
      overflow: root.scrollWidth - root.clientWidth,
      width: root.clientWidth,
      ldParses,
      ldProfile: ld.some((text) => text.includes('"ProfilePage"')),
      robots: document.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "",
      mark: Boolean(mark && mark.width > 0 && mark.top >= 0 && mark.top < 240),
      dark: root.classList.contains("dark"),
      background: getComputedStyle(document.querySelector("main")).backgroundColor,
    };
  });
  check(`${tag}: one h1`, facts.h1 === 1, String(facts.h1));
  check(`${tag}: no horizontal overflow`, facts.width > 0 && facts.overflow <= 1, `${facts.overflow}px past ${facts.width}px`);
  check(`${tag}: JSON-LD parses`, facts.ldParses && facts.ldProfile);
  check(`${tag}: robots noindex`, facts.robots.includes("noindex"), facts.robots);
  check(`${tag}: Prototype mark in the hero`, facts.mark);
  check(`${tag}: ${theme} theme`, facts.dark === (theme === "dark") && facts.background === BACKGROUND[theme], `${facts.dark} ${facts.background}`);
  check(`${tag}: zero page errors`, seen.errors.length === 0, seen.errors.join(" | "));
  check(`${tag}: every image loaded`, seen.broken.length === 0, seen.broken.join(" | "));
  check(`${tag}: every image through our host`, seen.unproxied.length === 0, seen.unproxied.join(" | "));
  await page.screenshot({ path: path.join(OUT, `${theme}-${viewport.name}-${key}-hero.png`) });
  if (theme === "light" || viewport.name === "390") {
    await page.screenshot({ path: path.join(OUT, `${theme}-${viewport.name}-${key}-full.png`), fullPage: true });
  }
  await context.close();
}

async function streamingCheck(browser) {
  const context = await newContext(browser, { theme: "light", viewport: VIEWPORTS[0] });
  const page = await context.newPage();
  await page.goto(`${BASE}/prototypes/speakers/musk?stream=slow`, { waitUntil: "commit" });
  const skeleton = await page
    .waitForSelector("#intelligence [aria-busy='true']", { timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  check("stream=slow: the briefing's skeleton shows first", skeleton);
  await waitForSections(page);
  const left = await page.locator("main [aria-busy='true']").count();
  check("stream=slow: every skeleton gives way to its section", left === 0, `${left} left`);
  await context.close();
}

async function reducedMotionCheck(browser) {
  const context = await newContext(browser, { theme: "light", viewport: VIEWPORTS[0], reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(`${BASE}/prototypes/speakers/hassabis?stream=off`, { waitUntil: "domcontentloaded" });
  await waitForSections(page);
  await page.waitForTimeout(500);
  const state = await page.evaluate(() => ({
    faded: [...document.querySelectorAll("[data-section-body]")].filter((el) => getComputedStyle(el).opacity !== "1").length,
    orbit: getComputedStyle(document.querySelector("[data-orbit-spin]")).animationName,
  }));
  check("reduced motion: every section ends fully visible", state.faded === 0, `${state.faded} below opacity 1`);
  check("reduced motion: the orbit stands still", state.orbit === "none", state.orbit);
  await context.close();
}

async function gateAndIndexChecks(browser) {
  const context = await newContext(browser, { theme: "light", viewport: VIEWPORTS[0] });
  const page = await context.newPage();
  const missing = await page.goto(`${BASE}/prototypes/speakers/obama`, { waitUntil: "domcontentloaded" });
  check("an unknown speaker is a real 404", missing?.status() === 404, String(missing?.status()));
  const seen = watch(page);
  const index = await page.goto(`${BASE}/prototypes/speakers`, { waitUntil: "domcontentloaded" });
  check("index: status 200", index?.status() === 200, String(index?.status()));
  const cards = await page.locator('main a[href^="/prototypes/speakers/"]').count();
  check("index: four speaker cards", cards === 4, String(cards));
  const robots = (await page.locator('meta[name="robots"]').getAttribute("content")) ?? "";
  check("index: robots noindex", robots.includes("noindex"), robots);
  check("index: Prototype mark", (await page.locator("[data-prototype-mark]").count()) === 1);
  check("index: zero page errors", seen.errors.length === 0, seen.errors.join(" | "));
  await page.screenshot({ path: path.join(OUT, "light-1440-index.png"), fullPage: true });
  await context.close();
}

async function interactionChecks(browser) {
  const context = await newContext(browser, { theme: "light", viewport: VIEWPORTS[0] });
  const page = await context.newPage();
  const seen = watch(page);
  await page.goto(`${BASE}/prototypes/speakers/hassabis?stream=off`, { waitUntil: "domcontentloaded" });
  await waitForSections(page);

  // The briefing's CSS-only filter: one kind remains.
  const kind = await page.locator("#intelligence input[name='brief-filter']:not([value='all'])").first().getAttribute("value");
  await page.locator(`#intelligence label[for='brief-${kind}']`).click();
  const shown = await page.evaluate(() =>
    [...document.querySelectorAll("#intelligence [data-kind]")]
      .filter((el) => getComputedStyle(el).display !== "none")
      .map((el) => el.getAttribute("data-kind")),
  );
  check(`the briefing filter shows only ${kind}`, shown.length > 0 && shown.every((k) => k === kind), shown.join(","));

  // The live feed moves.
  const before = await page.locator("#live [data-live-key]").first().getAttribute("data-live-key");
  await page.waitForTimeout(7_000);
  const after = await page.locator("#live [data-live-key]").first().getAttribute("data-live-key");
  check("the live feed brings in new lines", before !== after, `${before} then ${after}`);

  // Share opens the app's share sheet (the useShare chokepoint) and Escape closes it.
  await page.getByRole("button", { name: "Share", exact: true }).first().click();
  const sheet = page.getByRole("dialog", { name: "Share speaker" });
  check("Share opens the share sheet", await sheet.waitFor().then(() => true, () => false));
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" }).catch(() => {});
  check("Escape closes the share sheet", (await sheet.count()) === 0);

  // Asserted BEFORE the clip click: the YouTube player is a cross-origin iframe, and Playwright reports
  // an uncaught exception inside it as a pageerror of this page. Our own code is covered up to here.
  check("interactions: zero page errors", seen.errors.length === 0, seen.errors.join(" | "));

  // A clip's player loads on click, from youtube-nocookie. Only the iframe's src is asserted.
  await page.locator("#conversations button[aria-label^='Play: ']").first().click();
  const src = (await page.locator("#conversations iframe").first().getAttribute("src")) ?? "";
  check("a clip loads its player on click", src.startsWith("https://www.youtube-nocookie.com/embed/"), src || "no iframe");

  // A row's Vote opens the real flow with both the speaker and the show placed.
  const votes = page.locator("#requested a[aria-label^='Vote for ']");
  const hrefs = await votes.evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  check("every requested show's Vote names the pair", hrefs.length > 0 && hrefs.every((h) => h.includes("podcast=") && h.includes("guest=")), `${hrefs.length} links`);
  const label = (await votes.first().getAttribute("aria-label")) ?? "";
  const [, first = "", show = ""] = /^Vote for (.+?) on (.+)$/.exec(label) ?? [];
  const flow = await page.goto(`${BASE}${hrefs[0]}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1_500);
  const text = await page.locator("body").innerText();
  check("the nominate flow opens with the pair placed", flow?.status() === 200 && text.includes(first) && text.includes(show), `${first} on ${show}`);
  await page.screenshot({ path: path.join(OUT, "light-1440-vote-flow.png") });
  await context.close();
}

const browser = await chromium.launch();
try {
  for (const theme of ["light", "dark"]) {
    for (const viewport of VIEWPORTS) {
      for (const key of SPEAKERS) await speakerPage(browser, { theme, viewport, key });
    }
  }
  await streamingCheck(browser);
  await reducedMotionCheck(browser);
  await gateAndIndexChecks(browser);
  await interactionChecks(browser);
} finally {
  await browser.close();
}

const failed = results.filter((ok) => !ok).length;
console.log(failed ? `${failed} of ${results.length} checks FAILED` : `ALL ${results.length} CHECKS PASSED`);
process.exit(failed ? 1 : 0);
```

- [ ] **Step 4: Build for production**

The build runs the CSS-coverage guard first (`prebuild`). Run it with the Bash tool's `run_in_background: true` and a plain foreground command, never `nohup … &` (gotcha g166):

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && rm -rf .next-endgame-build && NEXT_DIST_DIR=.next-endgame-build npm run build > /private/tmp/claude-501/-Users-ankit-code-dLogos/e7148e6d-2605-46af-a55c-212fdc5960ce/scratchpad/endgame-build.log 2>&1; echo "build exit=$?"
```

When it finishes, judge it by content (gotcha g166):

```bash
grep -n "Generating static pages\|/prototypes/speakers\|dropped\|Error\|Failed to compile" /private/tmp/claude-501/-Users-ankit-code-dLogos/e7148e6d-2605-46af-a55c-212fdc5960ce/scratchpad/endgame-build.log | head -20
```

Expected: `build exit=0`, `✓ Generating static pages (N/N)`, both `/prototypes/speakers` and `/prototypes/speakers/[speaker]` in the route table, the guard reporting nothing dropped, no `Error`.

- [ ] **Step 5: Serve the build**

Start it with `run_in_background: true`:

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && NEXT_DIST_DIR=.next-endgame-build npx next start -p 3266
```

Wait for it with the Monitor tool (an until-loop, not a foreground sleep): `until curl -s -o /dev/null -w '%{http_code}' -b 'site-access=granted' http://localhost:3266/prototypes/speakers | grep -q 200; do sleep 2; done`.

- [ ] **Step 6: Check every image and video through the server, and every slug**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && PROXY_BASE=http://localhost:3266 npx tsx scripts/prototypes/check-speaker-media.ts
```

Expected: `all media OK`. A `proxy 429` is the proxy's per-instance rate limit (gotcha g25): wait a minute and re-run.

- [ ] **Step 7: Run the browser verification**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/speaker-endgame && export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" && BASE=http://localhost:3266 OUT=/private/tmp/claude-501/-Users-ankit-code-dLogos/e7148e6d-2605-46af-a55c-212fdc5960ce/scratchpad/endgame-shots node scripts/prototypes/verify-speaker-endgame.mjs 2>&1 | tail -40
```

Expected: no `FAIL` line and a last line of `ALL 178 CHECKS PASSED` (16 pages × 10 checks, 2 streaming, 2 reduced motion, 6 gate and index, 8 interactions). If Playwright reports a missing browser, run `npx playwright install chromium` once. For any FAIL: fix at the source, then repeat from Step 4 (the build is what is being verified).

- [ ] **Step 8: Look at the screenshots**

Open with the Read tool, at least: `light-1440-<key>-hero.png` for all four, `dark-390-musk-hero.png`, `light-390-lebron-full.png`, `dark-390-hassabis-full.png`, `light-1440-index.png`, `light-1440-vote-flow.png`. Look for: plates riding the rings with the far ones behind the portrait; nothing clipped or overlapping (the g175 class: content overflowing upward into the row above); the Prototype mark faint but present; every section in page order with its head; the dark twin legible. A defect found here is fixed at the source and re-verified from Step 4.

- [ ] **Step 9: Hand over**

1. Send Ankit the screenshots with `SendUserFile` (`status: "normal"`): the four light 1440 heroes, one dark 390 hero, one full page, the index.
2. Stop the `next start` task (TaskStop on its background task). If port 3266 is still held, free it by its listening socket only (`lsof -tiTCP:3266 -sTCP:LISTEN`), never a bare `lsof -ti:3266`, which also returns clients.
3. Tell him how to click through: `preview_start { name: "speaker-endgame" }` serves the worktree on port 3264 (Task 8's launch entry), index at `/prototypes/speakers`, `?stream=slow` for a room.
4. Update claudestate: t219's text (built, verified, uncommitted, the review URL) and one `journal_log` SUCCESS entry with the verification numbers (tests, checks, build).

- [ ] **Step 10: Checkpoint**

No commit and no push until Ankit asks. When he does: one commit of the whole route directory, the scripts and the plan, on `feature/speaker-endgame`, then a PR to `develop` on his word.
