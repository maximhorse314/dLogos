# Host Studio Frontend Prototype — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task in one session. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A frontend-only, fully interactive Host Studio prototype at `/prototypes/host-studio` — everything a podcaster needs to manage their dLogos presence (overview stats, guest-request CRM, fan CRM, pledges & beneficiaries, topics, public-page management, grow/activation kit) — built on the house design system, following the debate/match/conversation/pledge prototype pattern.

**Architecture:** One `.preview.tsx` page composing `prototypes/host-studio/components/` — types + mock dataset + pure logic module (TDD'd) + one `useStudio` state hook + a StudioShell (header + tab bar) + seven tab components. All state is client-side; zero API calls, zero writes, zero shared-file edits (fully additive to the working tree on `feature/pledge-flow-redesign`).

**Tech Stack:** Next.js Pages Router, TypeScript, TailwindCSS, existing design-system primitives (`GoldRingAvatar`, `PodcastGradientBorder`, `HexagonVoterAvatar`, `BlinkerArrow`, `Button`, `V3ResponsiveModal`), sonner toasts, lucide icons, jest for the pure-logic tests, Playwright (headless, `channel: "chrome"`) for browser verification.

**Sources this plan encodes:** the approved Host Studio spec (D1–D5, studio IA — `.claude/worktrees/eager-pascal-f29fd4/docs/superpowers/specs/2026-07-02-host-studio-design.md`) + the Jul-29-2026 "Host Studio Brainstorming Pod" meeting notes (V1 = pledging/capital flow, 1–3 beneficiary orgs + impact reporting, custom share templates, top-fan engagement, votes/shares/pledges tracking, page-views/nominations analytics, **flexible host-defined milestones**, host onboarding/activation kit, medium "Goldilocks" pods focus). Ankit's `~/Downloads/host studio.txt` was unreadable (macOS TCC) — if it materially differs, revise on his feedback.

## Global Constraints

- **Frontend only.** No fetches at runtime, no Supabase, no new API routes, no SWR/TanStack. All data ships baked into `data.ts`.
- **Fully additive.** Create files only. Do NOT modify `components/LeftSidebar.tsx`, `next.config.js`, or any shared file. The route is reached by URL.
- **Do not commit.** Leave everything uncommitted in the working tree (house no-auto-commit rule). Do not touch the pre-existing dirty/untracked files (other sessions' work).
- **`.preview` guard is mandatory:** `getStaticProps` returns `{ notFound: true }` unless `process.env.NEXT_PUBLIC_PREVIEW_ROUTES === "true"` (the `.preview.tsx` extension alone does NOT exclude a page from prod — see docs/tech-debt.md on the `.preview` route leak).
- **Images:** store RAW external URLs in `data.ts`; components wrap them with `getProxiedImageUrl(url, { fallback: "" })` at render — EXCEPT `HexagonVoterAvatar`, which owns its whole image chain and must be handed the RAW url (pre-proxying makes it proxy a proxy → 404 → silent initials; team gotcha g66).
- **Sticky elements** inside the app shell take `top-0`, never `md:top-14` — `<main>` is the scroll container and its `md:pt-14` already clears the navbar (team gotcha g58).
- **Fonts/colors:** Author (`font-author`) is both display and body face — no Playfair. Gold = people, violet = shows/CTAs, teal hexagons = fans. Buttons are the `Button` atom (`variant="primary"` = violet + gleam), never hand-rolled pills.
- **Both themes.** Every surface must read correctly in light AND dark (`bg-white dark:bg-gray-900` cards, `border-gray-200 dark:border-white/10`, gold-as-text flips `#947845` light / `#FFCC5F` dark). Never use the CSS `background` shorthand inline where a `dark:bg-*` class must win (use `backgroundImage`).
- **Pledge vocabulary** (locked copy rules from the pot redesign): "pledged"/"committed", never "raised"; "charged only if the episode happens", never "escrowed"/"held"; "released to ⟨org⟩", never "we donate"; the 5% platform fee always listed separately; ZERO tax-deductibility claims.
- **Data ethics:** real public data is welcome (podcast identity, real nominated guests + vote counts from prod); ALL fan-level data (names, emails, amounts, timelines) is FICTIONAL and labeled as such in `data.ts`; guest pipeline statuses / dossiers / fictional filler guests are labeled too.
- **Every user action gets feedback** — sonner toast or visible state change. No dead buttons.
- **jest invocation** must be `./node_modules/.bin/jest --testPathPatterns "^/Users/ankit/code/dLogos/prototypes/host-studio"` (anchored absolute path; bare `npx jest` scans `.claude/worktrees/**` and reports hundreds of phantom failures).

## File Structure

```
prototypes/host-studio/components/
  types.ts            — all prototype types (below, verbatim)
  data.ts             — the mock dataset (real Dwarkesh identity + real guests; fictional fans/pipeline)
  studioLogic.ts      — pure functions, no React/DOM imports (unit-tested)
  useStudio.ts        — the one state hook (cross-tab state + actions)
  index.ts            — barrel
  StudioShell.tsx     — sticky studio header (podcast identity, switcher, View public page) + tab bar
  StatCard.tsx        — stat number + label + delta chip (shared by Overview/Pledges)
  Sparkline.tsx       — tiny inline SVG line (guest vote trends)
  OverviewTab.tsx
  GuestsTab.tsx
  GuestDrawer.tsx     — V3ResponsiveModal: voters, fan questions, dossier, outreach composer
  FansTab.tsx
  FanDrawer.tsx       — V3ResponsiveModal: profile, email, lifetime $, activity timeline
  PledgesTab.tsx      — capital summary, beneficiary picker (1–3), milestone editor, impact report
  TopicsTab.tsx
  PageTab.tsx         — section visibility/order editor + hero copy + socials + live mini-preview
  GrowTab.tsx         — activation checklist, share kit, widget snippet, booking
  __tests__/studioLogic.test.ts
pages/prototypes/host-studio.preview.tsx   — thin composition page, ?tab= deep-linking
```

---

### Task 1: Types + dataset

**Files:**
- Create: `prototypes/host-studio/components/types.ts`
- Create: `prototypes/host-studio/components/data.ts`

**Interfaces — `types.ts` verbatim (later tasks depend on these exact names):**

```ts
/**
 * Host Studio prototype types. Frontend-only mock — see data.ts for
 * provenance labels (what's real prod data vs fictional).
 */

export type StudioTabId =
  | "overview" | "guests" | "fans" | "pledges" | "topics" | "page" | "grow";

export type StatPeriod = "7d" | "30d" | "90d";

export interface StudioPodcast {
  name: string;
  slug: string;              // real prod slug — publicUrl derives from it
  imageUrl: string | null;   // RAW url; render through getProxiedImageUrl
  hostName: string;
  category: string;
  tagline: string;           // one line under the name in the shell header
}

export interface PeriodStats {
  votes: number;        votesDelta: number;      // delta vs the previous equal window, signed
  newFans: number;      newFansDelta: number;
  pageViews: number;    pageViewsDelta: number;
  pledgedCents: number; pledgedCentsDelta: number;
}

export type GuestStatus = "new" | "contacted" | "scheduled" | "appeared";

export interface GuestDossier {
  summary: string;       // 2-3 sentence who-they-are
  whyNow: string;        // the timely hook
  angles: string[];      // 3-4 conversation angles
  recentWork: string[];  // 2-3 recent items (book/paper/appearance)
}

export interface GuestRequest {
  id: string;
  name: string;
  handle: string | null;      // @lowercase or null (X-less nominees exist)
  imageUrl: string | null;    // RAW
  bio: string;                // one line
  votes: number;
  votesThisWeek: number;
  votesTrend: number[];       // 8 points, weekly buckets, for the sparkline
  status: GuestStatus;
  topQuestions: string[];     // what fans want asked (2-4)
  topVoters: string[];        // FICTIONAL fan display names (3-5)
  dossier: GuestDossier | null; // null = "Generate dossier" empty state
  nominationUrl: string;      // real public page URL when isReal
  isReal: boolean;            // true = real prod nomination (name/votes/image real)
}

export interface FanEvent { dateLabel: string; text: string; }

export interface FanRow {
  id: string;
  name: string;               // FICTIONAL
  handle: string | null;
  email: string;              // FICTIONAL — @example.com style domains only
  imageUrl: string | null;    // null → hexagon initials
  votes: number;
  topics: number;
  comments: number;
  shares: number;
  referrals: number;
  boostsCents: number;        // charged-now support
  pledgesCents: number;       // committed, conditional
  firstSeen: string;          // "Mar 2026"
  timeline: FanEvent[];       // newest first, 4-6 entries
  isAnonymous?: boolean;      // aggregate-only row, no email/name exposure
}

export interface Cause {
  id: string;
  name: string;               // real dLogos pledge-causes where possible
  mission: string;            // one clause
}

export interface Milestone {
  id: string;
  thresholdCents: number;
  reward: string;             // host-defined bespoke reward ("I'll record a...")
}

export interface PledgeSummary {
  committedCents: number;     // conditional pledges — charged only if the episode happens
  chargedCents: number;       // boosts already charged
  releasedCents: number;      // released to beneficiaries to date
  backers: number;
}

export interface TopicRow {
  id: string;
  type: "question" | "statement";
  text: string;
  guestName: string | null;   // null = podcast-level topic
  upvotes: number;
  comments: number;
  voters: string[];           // FICTIONAL fan names (subset shown)
  state: "normal" | "featured" | "hidden" | "answered";
}

export interface PageSection { id: string; label: string; visible: boolean; }
export interface SocialLink  { id: string; platform: string; url: string; }

export interface ChecklistItem {
  id: string;
  label: string;
  detail: string;             // one explanatory line
  done: boolean;
}

export type OutreachTone = "warm" | "direct" | "playful";

export interface OutreachTemplate {
  tone: OutreachTone;
  label: string;
  /** Tokens: {{guest}} {{podcast}} {{host}} {{votes}} {{topQuestion}} */
  body: string;
}

export interface ActivityItem {
  id: string;
  dateLabel: string;          // "2h ago", "Jul 28"
  kind: "vote" | "topic" | "pledge" | "share" | "follow";
  text: string;               // "Maya R. voted for Patrick Collison"
}

export interface ShareAsset {
  id: string;
  label: string;              // "Bio line", "Show-notes blurb", "X post — vote push"
  body: string;               // the copyable text
}

export interface StudioData {
  podcast: StudioPodcast;
  otherPodcasts: StudioPodcast[];   // 1 extra entry so the switcher is demonstrable
  stats: Record<StatPeriod, PeriodStats>;
  activity: ActivityItem[];         // 8-10 rows
  guests: GuestRequest[];           // 8-10 rows, mixed statuses
  fans: FanRow[];                   // 10-12 rows incl. 1 anonymous aggregate
  causes: Cause[];                  // 6 available causes
  selectedCauseIds: string[];       // initial selection (1-3)
  milestones: Milestone[];          // initial ladder (3 rungs)
  pledges: PledgeSummary;
  topics: TopicRow[];               // 8-10 rows, both types
  pageSections: PageSection[];      // mirrors the real podcast page sections
  socialLinks: SocialLink[];
  heroTitle: string;
  heroDescription: string;
  boostEnabled: boolean;
  pledgeEnabled: boolean;
  checklist: ChecklistItem[];       // 5 items, 2 pre-done
  outreachTemplates: OutreachTemplate[]; // exactly 3, one per tone
  shareAssets: ShareAsset[];        // 4-5
  widgetSnippet: string;            // the <script> embed block
}

export const STUDIO_TAB_IDS: StudioTabId[] = [
  "overview", "guests", "fans", "pledges", "topics", "page", "grow",
];

export const STUDIO_TAB_LABELS: Record<StudioTabId, string> = {
  overview: "Overview",
  guests: "Guest requests",
  fans: "Fans",
  pledges: "Pledges & causes",
  topics: "Topics",
  page: "Page",
  grow: "Grow",
};
```

**`data.ts` requirements:**

- Demo podcast = **Dwarkesh Podcast** (the "Goldilocks" medium-growth archetype from the meeting notes). Fetch real prod identity + nominations at build time (you, the implementer, run these once and bake the results in — the app never fetches):

```bash
# Prod API blocks bare curl UAs — always send a browser UA.
curl -s -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" \
  "https://dlogos.xyz/api/v2/nominations/hottest?limit=50" | head -c 4000
curl -s -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" \
  "https://dlogos.xyz/api/v2/search/nominations?q=dwarkesh"
```

  Take Dwarkesh's real slug, artwork URL, and every real nomination you can get (guest name, handle, slug, image, vote count, nomination URL `https://dlogos.xyz/podcasts/<podcastSlug>/guests/<guestSlug-or-handle>`) → those become `GuestRequest` rows with `isReal: true`. If prod yields fewer than 5 real rows for Dwarkesh, use whichever real Dwarkesh rows exist and fill the pipeline to ~8 with `isReal: false` rows (plausible public figures, labeled). **Statuses, trends, topQuestions, topVoters, dossiers are fictional for ALL rows** (they model host-private data that has no public source) — say so in one provenance comment block at the top of the file.
- `causes`: use the real dLogos pledge-causes names (from `https://dlogos.xyz/api/v2/pledge-causes`, same UA trick): Mental health access, AI safety research, Open source education + the other three returned. `selectedCauseIds` starts with exactly 1.
- `stats`: three coherent windows. Keep every derived figure arithmetically consistent (deltas plausible vs totals, 7d ≤ 30d ≤ 90d, pledged ties to `pledges` totals; a reviewer must not be able to falsify a number by eye — team gotcha g65). Suggested: 7d votes 214 (+31), 30d 892 (+118), 90d 2,410 (+512); pageViews 3.1k/11.4k/29k; pledged $1,150/$4,250/$9,800 with `pledges = { committedCents: 980000, chargedCents: 165000, releasedCents: 45000, backers: 47 }`.
- `milestones` initial ladder (host-defined rewards — the meeting-note decision that rewards are bespoke, host-authored): $1,000 → "I'll give the campaign a shout-out in the next episode's intro", $5,000 → "I'll record a video reply to the top 5 fan questions", $10,000 → "I'll personally invite the top-voted guest on camera".
- `pageSections`: mirror the real podcast page's section vocabulary: `hero` "Hero", `latest_episodes` "Latest episodes", `guest_requests` "Guest requests", `topics` "Topics & questions", `media` "Clips & highlights", `similar` "Similar podcasts", `supporters` "Supporters" — first five visible, last two hidden.
- `outreachTemplates` (exactly 3, one per tone; bodies use the tokens). Warm example body:
  `"Hi {{guest}} — I host {{podcast}}, and something unusual is happening: {{votes}} listeners have publicly asked me to get you on the show. The question they most want answered: \"{{topQuestion}}\". I'd love to make it happen — any interest?"`
  Direct and playful variants differ in register, same tokens.
- `widgetSnippet`:
  `'<script async src="https://dlogos.xyz/widget.js" data-podcast="<real-slug>"></script>'`
- `checklist` (5): Customize your page (done) · Pick your beneficiaries (done) · Add your dLogos link to your bio & show notes · Install the vote widget · Launch your first guest campaign.
- `shareAssets`: bio line, show-notes blurb, X post pushing votes, X post thanking fans, guest-announcement draft — each referencing the real podcast name + real page URL.
- `otherPodcasts`: one fictional small pod ("The Second Show" style, imageUrl null) so the switcher renders; switching shows a toast "Prototype: one studio per demo" rather than swapping datasets.

- [ ] **Step 1:** Fetch the prod data (commands above), write `types.ts` verbatim, then `data.ts` with the provenance comment block.
- [ ] **Step 2:** `npx tsc --noEmit` → 0 errors.

---

### Task 2: Pure logic (TDD)

**Files:**
- Create: `prototypes/host-studio/components/__tests__/studioLogic.test.ts` (FIRST)
- Create: `prototypes/host-studio/components/studioLogic.ts`

**Produces (exact signatures later tasks consume):**

```ts
export function formatUsd(cents: number): string;            // "$1,250" / "$12.50" (pad cents only when non-zero)
export function formatCount(n: number): string;              // en-US locale-pinned toLocaleString
export function fanScore(f: FanRow): number;                 // votes*10 + topics*15 + comments*5 + shares*8 + referrals*25 + boostsCents/100 + pledgesCents/100
export function rankFans(fans: FanRow[]): FanRow[];          // score desc, tie-break id asc; does not mutate
export function fansToCsv(fans: FanRow[]): string;           // header + rows, RFC-ish quoting
export function milestoneProgress(potCents: number, milestones: Milestone[]): {
  current: Milestone | null;   // highest rung crossed
  next: Milestone | null;      // null when ladder complete
  pctToNext: number;           // 0-100 within the current rung's span
};
export function renderTemplate(body: string, vars: Record<string, string>): string; // {{token}} replace; unknown tokens left literal
export function moveSection(sections: PageSection[], id: string, dir: -1 | 1): PageSection[]; // immutable reorder, no-op at bounds
export function deltaDirection(delta: number): "up" | "down" | "flat";
```

CSV columns exactly: `name,handle,email,votes,topics,comments,shares,referrals,boosts_usd,pledges_usd,score`. Anonymous rows (`isAnonymous`) export as `Anonymous supporter` with an empty email. Fields containing `,` `"` or newline are wrapped in double quotes with inner quotes doubled. USD columns are plain decimals (`16.50`), not `$`-formatted.

- [ ] **Step 1: Write the failing tests** — the full suite:

```ts
import {
  deltaDirection, fanScore, fansToCsv, formatUsd, milestoneProgress,
  moveSection, rankFans, renderTemplate,
} from "../studioLogic";
import type { FanRow, Milestone, PageSection } from "../types";

const fan = (over: Partial<FanRow>): FanRow => ({
  id: "f1", name: "Maya Reyes", handle: "@maya", email: "maya@example.com",
  imageUrl: null, votes: 0, topics: 0, comments: 0, shares: 0, referrals: 0,
  boostsCents: 0, pledgesCents: 0, firstSeen: "Mar 2026", timeline: [], ...over,
});

describe("fanScore", () => {
  it("weights each column as documented", () => {
    expect(fanScore(fan({ votes: 2 }))).toBe(20);
    expect(fanScore(fan({ topics: 1, comments: 2 }))).toBe(25);
    expect(fanScore(fan({ shares: 1, referrals: 1 }))).toBe(33);
    expect(fanScore(fan({ boostsCents: 2500, pledgesCents: 10000 }))).toBe(125);
  });
});

describe("rankFans", () => {
  it("sorts by score desc and tie-breaks by id so equal fans never reshuffle", () => {
    const a = fan({ id: "a", votes: 1 });
    const b = fan({ id: "b", votes: 1 });
    const c = fan({ id: "c", votes: 5 });
    expect(rankFans([b, c, a]).map((f) => f.id)).toEqual(["c", "a", "b"]);
  });
  it("does not mutate its input", () => {
    const input = [fan({ id: "a" }), fan({ id: "b", votes: 9 })];
    const before = input.map((f) => f.id);
    rankFans(input);
    expect(input.map((f) => f.id)).toEqual(before);
  });
});

describe("fansToCsv", () => {
  it("emits the exact header and quotes fields containing commas", () => {
    const rows = fansToCsv([fan({ name: 'Reyes, Maya "M"', votes: 3, boostsCents: 1650 })]).split("\n");
    expect(rows[0]).toBe("name,handle,email,votes,topics,comments,shares,referrals,boosts_usd,pledges_usd,score");
    expect(rows[1]).toContain('"Reyes, Maya ""M"""');
    expect(rows[1]).toContain("16.50");
  });
  it("masks anonymous rows", () => {
    const csv = fansToCsv([fan({ isAnonymous: true, name: "SHOULD NOT APPEAR", email: "no@example.com" })]);
    expect(csv).toContain("Anonymous supporter");
    expect(csv).not.toContain("SHOULD NOT APPEAR");
    expect(csv).not.toContain("no@example.com");
  });
});

describe("milestoneProgress", () => {
  const ladder: Milestone[] = [
    { id: "m1", thresholdCents: 100000, reward: "a" },
    { id: "m2", thresholdCents: 500000, reward: "b" },
  ];
  it("below the first rung: no current, pct measured from zero", () => {
    const p = milestoneProgress(50000, ladder);
    expect(p.current).toBeNull();
    expect(p.next?.id).toBe("m1");
    expect(p.pctToNext).toBe(50);
  });
  it("between rungs: pct measured within the span, not from zero", () => {
    const p = milestoneProgress(300000, ladder);
    expect(p.current?.id).toBe("m1");
    expect(p.next?.id).toBe("m2");
    expect(p.pctToNext).toBe(50); // (300k-100k)/(500k-100k)
  });
  it("past the ladder: complete", () => {
    const p = milestoneProgress(600000, ladder);
    expect(p.current?.id).toBe("m2");
    expect(p.next).toBeNull();
    expect(p.pctToNext).toBe(100);
  });
  it("empty ladder", () => {
    expect(milestoneProgress(100, [])).toEqual({ current: null, next: null, pctToNext: 0 });
  });
});

describe("renderTemplate", () => {
  it("replaces known tokens and leaves unknown tokens literal", () => {
    expect(renderTemplate("Hi {{guest}} from {{podcast}} {{nope}}", { guest: "Ada", podcast: "The Show" }))
      .toBe("Hi Ada from The Show {{nope}}");
  });
});

describe("moveSection", () => {
  const secs: PageSection[] = [
    { id: "a", label: "A", visible: true },
    { id: "b", label: "B", visible: true },
    { id: "c", label: "C", visible: false },
  ];
  it("moves a section and returns a new array", () => {
    const out = moveSection(secs, "b", -1);
    expect(out.map((s) => s.id)).toEqual(["b", "a", "c"]);
    expect(secs.map((s) => s.id)).toEqual(["a", "b", "c"]);
  });
  it("no-ops at the bounds", () => {
    expect(moveSection(secs, "a", -1).map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(moveSection(secs, "c", 1).map((s) => s.id)).toEqual(["a", "b", "c"]);
  });
});

describe("format + delta", () => {
  it("formatUsd pads cents only when needed", () => {
    expect(formatUsd(125000)).toBe("$1,250");
    expect(formatUsd(1250)).toBe("$12.50");
  });
  it("deltaDirection", () => {
    expect(deltaDirection(3)).toBe("up");
    expect(deltaDirection(-1)).toBe("down");
    expect(deltaDirection(0)).toBe("flat");
  });
});
```

- [ ] **Step 2:** Run `./node_modules/.bin/jest --testPathPatterns "^/Users/ankit/code/dLogos/prototypes/host-studio"` → FAIL (module not found).
- [ ] **Step 3:** Implement `studioLogic.ts` (pure, no React/DOM imports; `formatCount`/`formatUsd` pin `"en-US"` — an unpinned `toLocaleString` is an SSR/client hydration mismatch).
- [ ] **Step 4:** Re-run → ALL PASS. Then mutation-check at least two: flip a `fanScore` weight and drop the tie-break — both must fail a test; restore and re-green. (Untracked files can't be reverted with `git checkout` — re-apply the inverse edit and re-run the suite to prove restoration; team gotcha g57.)

---

### Task 3: State hook + barrel

**Files:**
- Create: `prototypes/host-studio/components/useStudio.ts`
- Create: `prototypes/host-studio/components/index.ts`

**Produces:**

```ts
export interface StudioState {
  data: StudioData;
  period: StatPeriod;                 setPeriod(p: StatPeriod): void;
  guests: GuestRequest[];             setGuestStatus(id: string, s: GuestStatus): void;
  openGuestId: string | null;         openGuest(id: string | null): void;
  fans: FanRow[];                     // rankFans(data.fans) — memoized
  openFanId: string | null;           openFan(id: string | null): void;
  exportFansCsv(): void;              // builds Blob from fansToCsv, triggers download, toasts
  selectedCauseIds: string[];         toggleCause(id: string): void; // max 3, min 1 — toast on both bounds
  milestones: Milestone[];
  addMilestone(thresholdCents: number, reward: string): void;   // keeps ladder sorted by threshold
  removeMilestone(id: string): void;
  topics: TopicRow[];                 setTopicState(id: string, s: TopicRow["state"]): void;
  sections: PageSection[];            toggleSection(id: string): void; reorderSection(id: string, dir: -1 | 1): void;
  heroTitle: string;                  setHeroTitle(v: string): void;
  heroDescription: string;            setHeroDescription(v: string): void;
  socialLinks: SocialLink[];          addSocialLink(platform: string, url: string): void; removeSocialLink(id: string): void;
  boostEnabled: boolean;              setBoostEnabled(v: boolean): void;
  pledgeEnabled: boolean;             setPledgeEnabled(v: boolean): void;
  checklist: ChecklistItem[];         toggleChecklist(id: string): void;
  pageDirty: boolean;                 savePage(): void;   // dirty tracks any Page-tab change; save = toast "Page changes saved" + clears dirty
}
export function useStudio(data: StudioData): StudioState;
```

Implementation notes: plain `useState` per concern inside one hook (the `usePot` precedent); `exportFansCsv` uses `new Blob([csv], { type: "text/csv" })` + a temporary `<a download="dwarkesh-podcast-fans.csv">` click + `toast.success("Exported N fans to CSV")`; every mutating action toasts or visibly changes state.

- [ ] **Step 1:** Implement `useStudio.ts` + `index.ts` barrel exporting: all types, `STUDIO_TAB_IDS`, `STUDIO_TAB_LABELS`, `studioData` (from `data.ts`), every logic fn, `useStudio`, and (as later tasks add them) every component.
- [ ] **Step 2:** `npx tsc --noEmit` → 0 errors.

---

### Task 4: Page + StudioShell + tab routing

**Files:**
- Create: `pages/prototypes/host-studio.preview.tsx`
- Create: `prototypes/host-studio/components/StudioShell.tsx`
- Create: `prototypes/host-studio/components/StatCard.tsx`
- Create: `prototypes/host-studio/components/Sparkline.tsx`

**Page** (`host-studio.preview.tsx`): mirrors `pledge.preview.tsx`'s shape — `Head` (title "Host Studio — prototype | dLogos", `robots noindex`), a thin prototype kicker bar (`font-mono text-[10px] uppercase tracking-[0.2em]`: "Host Studio · prototype · mock data"), `?tab=` parsed against `STUDIO_TAB_IDS` (default `overview`), shallow `router.replace` on tab change, `router.isReady` guard rendering `<div className="min-h-screen" />` until ready, and the mandatory `getStaticProps` preview guard (copy it verbatim from `pages/prototypes/pledge.preview.tsx:216-219`). The page calls `useStudio(studioData)` ONCE and passes the state object down — tab state must survive switching tabs (do NOT remount tabs with `key`).

**StudioShell** props: `{ podcast, otherPodcasts, activeTab, onTabChange, children }`.
- Header row: `PodcastGradientBorder` around 44px artwork (proxied) + name (`font-author font-semibold text-xl tracking-[-0.02em]`) + tagline (`text-sm text-gray-500 dark:text-gray-400`) + a "HOST STUDIO" mono kicker chip (gold text `text-[#947845] dark:text-[#FFCC5F]`, `text-[10px] uppercase tracking-[0.2em]`).
- Right side: podcast switcher (native-feel dropdown listing `podcast` + `otherPodcasts`; choosing the other pod → `toast("Prototype: one studio per demo")`) and a secondary `Button variant="secondary"` "View public page ↗" linking `https://dlogos.xyz/podcasts/<slug>` (target _blank).
- Tab bar below, sticky: `sticky top-0 z-30` (NOT `md:top-14` — g58) on a `bg-white/90 dark:bg-[#0b0b0f]/90 backdrop-blur border-b border-gray-200 dark:border-white/10` strip; pills = active `bg-dld-violet text-white` / inactive `text-gray-500 hover:text-gray-900 dark:hover:text-white`, `rounded-full px-3.5 py-1.5 text-sm font-medium`, horizontally scrollable with hidden scrollbar on mobile (`overflow-x-auto [&::-webkit-scrollbar]:hidden`).
- Content container: `mx-auto max-w-[1200px] px-4 sm:px-6 py-8`.

**StatCard** props: `{ label: string; value: string; delta?: number; deltaLabel?: string }` — value `font-author text-[28px] font-semibold tracking-[-0.02em]`, label `text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400`, delta chip via `deltaDirection` (up = `text-emerald-600 dark:text-emerald-400` "▲ +31 this period", down = rose, flat = gray "—"); card = `rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900`.

**Sparkline** props: `{ points: number[]; className?: string }` — inline SVG polyline, `viewBox="0 0 100 28"`, normalized against max, `stroke="currentColor"` `fill="none"` `strokeWidth={2}` `vectorEffect="non-scaling-stroke"`; used with `text-dld-violet` / `text-emerald-500` by callers.

- [ ] **Step 1:** Build the four files with all seven tabs stubbed as `<div>` placeholders inside the page switch (replaced task by task).
- [ ] **Step 2:** `npx tsc --noEmit` → 0; eslint the new files → 0 errors.

---

### Task 5: Overview tab

**Files:**
- Create: `prototypes/host-studio/components/OverviewTab.tsx` (props: `{ studio: StudioState }`)

Layout top-to-bottom:
1. Header row: `<h2 className="font-author text-2xl font-semibold tracking-[-0.02em]">Your show at a glance</h2>` + period switcher (7d/30d/90d segmented pills, same pill recipe as the tab bar, wired to `studio.setPeriod`).
2. Stat grid `grid gap-4 sm:grid-cols-2 lg:grid-cols-4`: Votes / New fans / Page views / Pledged — values via `formatCount` and `formatUsd`, deltas from the active `PeriodStats`.
3. Two-column band `lg:grid-cols-[1fr_360px]`:
   - **Activity feed** card: title "Live activity", rows = kind glyph (lucide: `ChevronUp` vote, `MessageSquare` topic, `HandCoins` pledge, `Share2` share, `Heart` follow, 16px, violet) + text + right-aligned mono `dateLabel`; 8 rows, divided by `divide-y divide-gray-100 dark:divide-white/5`.
   - **Needs attention** card: derived live — `guests.filter(g => g.status === "new").length` new guest requests ("Review →" jumps `onTabChange("guests")` via a `studio`-adjacent callback prop `onNavigate(tab)`), count of topics with `state === "normal" && upvotes >= 20` hot unanswered questions ("Answer →" → topics tab), and checklist remaining count ("Finish setup →" → grow tab). Each row: label + gold count chip + arrow link.
4. Quick actions row: `Button variant="secondary"` ×3 — "Copy page link" (clipboard + toast), "Install widget" (→ grow), "View public page ↗".

`OverviewTab` therefore takes `{ studio: StudioState; onNavigate: (t: StudioTabId) => void }` — the page passes its tab setter.

- [ ] **Step 1:** Build; wire into the page.
- [ ] **Step 2:** `npx tsc --noEmit` + eslint → 0 errors. Load the page (dev server) and click every element on this tab once.

---

### Task 6: Guests tab + GuestDrawer

**Files:**
- Create: `prototypes/host-studio/components/GuestsTab.tsx` (props `{ studio: StudioState }`)
- Create: `prototypes/host-studio/components/GuestDrawer.tsx` (props `{ studio: StudioState }`; renders when `studio.openGuestId` set)

**GuestsTab:**
- Header: "Guest requests" + sub "Ranked by fan demand — this is your booking pipeline." + a filter pill row (All · New · Contacted · Scheduled · Appeared) filtering locally.
- List rows (card per guest, `hover:border-dld-violet/40` affordance, whole row clickable → `studio.openGuest(id)`):
  - `GoldRingAvatar` (size "md", real image) + name (`font-author font-semibold`) + one-line bio + `BlinkerArrow` → small podcast tile is NOT needed here (same show throughout) — instead right cluster: votes (`text-[22px] font-semibold` + `text-xs` "votes"), `Sparkline points={votesTrend}` (violet, w-24), "▲ N this week" chip when `votesThisWeek > 0`, and the **status select** (native `<select>` styled `rounded-lg border bg-transparent text-sm`, options New/Contacted/Scheduled/Appeared, `onClick stopPropagation`, wired to `studio.setGuestStatus` + toast "Moved ⟨name⟩ to ⟨status⟩").
  - Status renders as a tinted chip too: new = violet tint, contacted = amber tint, scheduled = emerald tint, appeared = gold tint.
- Fictional rows get a tiny mono "demo" watermark chip (`text-[9px] uppercase tracking-widest text-gray-400`) so real vs demo is honest on-screen.

**GuestDrawer** (`V3ResponsiveModal`, title = guest name — NOTE the modal renders children twice, desktop + mobile drawer; never `autoFocus` inside, and Playwright must query `:visible`):
1. Identity band: `GoldRingAvatar` lg + name + handle + votes + "Open nomination page ↗" (real `nominationUrl`, `Button variant="secondary"`, only when `isReal`).
2. **What fans want asked**: `topQuestions` as quote rows (`border-l-2 border-dld-violet/40 pl-3 text-[15px]`).
3. **Top voters**: `HexagonVoterAvatar` row (RAW/no urls → initials) + names.
4. **Research dossier**: when `dossier` present — summary paragraph, "Why now" callout (gold left border), angles as bullet list, recent work rows; "Copy dossier" `Button` (clipboard + toast). When null — empty state + "Generate dossier" button that after a 1.2s simulated delay fills a canned dossier (`setTimeout`, store in local drawer state) with toast "Dossier ready".
5. **Outreach composer**: tone segmented control (Warm/Direct/Playful) → `renderTemplate(template.body, { guest, podcast, host, votes: formatCount(votes), topQuestion: topQuestions[0] ?? "…" })` shown in a `<textarea readOnly>`-style `whitespace-pre-wrap` card, with "Copy message" `Button variant="primary"` (clipboard + toast "Outreach copied — paste it into your DMs or email").

- [ ] **Step 1:** Build both; wire in.
- [ ] **Step 2:** Gates + a manual click-through: filter, status change, drawer open, tone switch changes the message text, copy toasts, dossier generate fills content.

---

### Task 7: Fans tab + FanDrawer

**Files:**
- Create: `prototypes/host-studio/components/FansTab.tsx`
- Create: `prototypes/host-studio/components/FanDrawer.tsx`

**FansTab:**
- Header: "Your top fans" + sub "The people doing the most to get guests on your show." + right cluster: `Button variant="secondary"` "Export CSV" → `studio.exportFansCsv()`.
- Consent framing line under the header (`text-xs text-gray-400`): "Fans consented to share their email with you when they signed. Handle it like the gift it is." (D3 made visible in the design).
- Leaderboard table (cards on mobile via `hidden sm:table` + stacked cards under `sm:hidden`, or a responsive grid — implementer's call, both themes): rank # (top 3 get gold `text-[#947845] dark:text-[#FFCC5F]` numerals), `HexagonVoterAvatar` (RAW url), name + handle, per-column counts (votes · topics · comments · shares · referrals), `formatUsd(boostsCents)` + `formatUsd(pledgesCents)`, composite score (`fanScore`, bold, right-aligned). Row click → `studio.openFan(id)`.
- The anonymous aggregate row renders last, hex avatar with "?" initials, name "Anonymous supporters", no email affordance, not clickable.

**FanDrawer** (`V3ResponsiveModal`, title = fan name):
- Identity: hexagon avatar lg + name + handle + "Fan since ⟨firstSeen⟩".
- **Email row**: mono email + "Copy" button (clipboard + toast) + a `text-[10px]` "shared with consent" chip.
- Lifetime support: two `StatCard`-style minis — "Boosted (charged)" + "Pledged (if it happens)" with the vocabulary rule applied.
- Activity timeline: `timeline` rows with gold dot rail (same visual language as the pledge prototype's UpdatesFeed — vertical `border-l` + absolute dots).

- [ ] **Step 1:** Build both; wire in.
- [ ] **Step 2:** Gates + click-through: ranking order matches `fanScore` by eye, CSV downloads and its first line is the exact header, drawer opens, email copies.

---

### Task 8: Pledges & causes tab

**Files:**
- Create: `prototypes/host-studio/components/PledgesTab.tsx`

Four bands:
1. **Capital summary**: three StatCards — "Committed" (`formatUsd(committedCents)`, sub-line "Charged only if the episode happens") / "Charged boosts" / "Released to causes" — plus backers count. A hairline note: "dLogos collects a 5% platform fee, listed separately on every receipt."
2. **Your beneficiaries (pick 1–3)**: grid of cause cards (name + mission + selected state = violet ring `ring-2 ring-dld-violet` + check glyph). Click toggles via `studio.toggleCause` — enforcing max 3 (toast "Pick up to three causes") and min 1 (toast "Keep at least one cause — pledges need a destination"). Selected count chip "N of 3 selected". Sub-copy: "When an episode happens, its pledges are released to the causes you choose here."
3. **Milestone ladder** (the host-defined bespoke rewards): progress header — `formatUsd(committedCents)` big gold numeral + `milestoneProgress(committedCents, milestones)` bar (gold fill, violet next-rung marker) + "next: ⟨reward⟩ at ⟨threshold⟩". Rung list rows: threshold + reward + crossed-state check + remove (`X` icon → `studio.removeMilestone` + toast). **Add form**: amount input (dollars, min $100) + reward text input + "Add milestone" `Button variant="primary"` → `studio.addMilestone(dollars*100, reward)`, ladder re-sorts, toast "Milestone added — fans will see what you'll unlock." Empty-reward or amount < 100 → inline error text, not a toast.
4. **Impact report**: card per selected cause — "Released to date" `formatUsd` share (split `releasedCents` across selected causes proportionally: even split is fine, but the numbers must sum to `releasedCents` exactly — give the remainder cents to the first cause) + a one-line "Your fans have put ⟨total⟩ behind conversations on ⟨podcast⟩."

- [ ] **Step 1:** Build; wire in.
- [ ] **Step 2:** Gates + click-through: select a 4th cause (blocked + toast), deselect to zero (blocked + toast), add a $2,000 milestone (appears sorted), remove it, progress bar reflects `committedCents`.

---

### Task 9: Topics tab

**Files:**
- Create: `prototypes/host-studio/components/TopicsTab.tsx`

- Header: "Topics & questions" + sub "What your audience wants covered — use it as show prep." + right: "Export for show prep" `Button variant="secondary"` → builds a plain-text brief (`Topic — N upvotes` lines grouped Questions/Statements) → clipboard + toast "Show-prep brief copied".
- Filter pills: All · Questions · Statements · Featured · Answered (hidden topics only appear under a "Hidden (N)" pill).
- Rows: type glyph (`?` mono badge for questions, `◆` for statements), text (`text-[15px]`), guest chip when `guestName` (gold ring 16px initials + name), upvote count + comments count (mono), voters preview (up to 3 hexagon initials), and an action cluster (icon buttons w/ tooltips): `Star` feature/unfeature, `Check` mark answered, `EyeOff` hide / `Eye` unhide — all via `studio.setTopicState` + toast. Featured rows get a gold left border; answered rows get emerald check + dimmed text; hidden rows only visible in the Hidden filter, dimmed.

- [ ] **Step 1:** Build; wire in.
- [ ] **Step 2:** Gates + click-through: feature → gold border + appears under Featured; hide → disappears from All, appears under Hidden; export copies.

---

### Task 10: Page tab (public-page management)

**Files:**
- Create: `prototypes/host-studio/components/PageTab.tsx`

Two-column `lg:grid-cols-[1fr_380px]`:

**Left — the editor:**
1. "Hero" card: labeled inputs for `heroTitle` (single line) + `heroDescription` (textarea, 3 rows) wired to `studio.setHeroTitle/Description`; house input recipe `rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-gray-950 focus:outline-none focus:ring-2 focus:ring-dld-violet/40`.
2. "Sections" card: one row per `PageSection` — grip glyph (decorative), label, visibility toggle (house switch pattern: `role="switch"` button, violet when on), and ▲/▼ reorder buttons (`studio.reorderSection`, disabled at bounds). Sub-copy: "Hidden sections disappear for everyone — including you."
3. "Social links" card: rows platform + url + remove ×; add-row with platform select (X, YouTube, Instagram, TikTok, Website) + url input + "Add" button (`studio.addSocialLink`, validates the url starts with `https://` — inline error otherwise).
4. "Support settings" card: two switches — "Boosts (charged now)" / "Pledges (charged only if the episode happens)" → `setBoostEnabled/setPledgeEnabled`.
5. Save bar (sticky bottom of the column when `studio.pageDirty`): "You have unsaved page changes" + `Button variant="primary"` "Save changes" → `studio.savePage()`.

**Right — live mini-preview** (the demo's wow moment): a scaled-down mock of the public podcast page inside a `PodcastGradientBorder`-framed card, rendered FROM the editor state: artwork + `heroTitle` + `heroDescription`, then one labeled band per VISIBLE section in current order (band = section label + 2 skeleton rows of gray bars), social icons row from `socialLinks`, and Vote/Boost/Pledge buttons where boost/pledge respect the toggles. Header: mono kicker "LIVE PREVIEW" + "This is what fans see." Toggling/reordering/typing updates it instantly.

- [ ] **Step 1:** Build; wire in.
- [ ] **Step 2:** Gates + click-through: hide a section (preview band disappears), reorder (preview order changes), edit title (preview text updates as you type), toggle pledge off (preview button disappears), save clears the dirty bar.

---

### Task 11: Grow tab

**Files:**
- Create: `prototypes/host-studio/components/GrowTab.tsx`

Four bands:
1. **Getting-started checklist**: progress header ("N of 5 done" + thin gold progress bar) + checkable rows (`role="checkbox"` buttons: circle → violet check) with label + detail line; done rows get strikethrough-free dimming (NOT strikethrough — reads as deletion). Wired to `studio.toggleChecklist`.
2. **Share kit**: card per `ShareAsset` — label kicker + body in a `whitespace-pre-wrap` mono-ish block + "Copy" button (clipboard + toast). Intro sub: "Ready-made copy for your bio, show notes and posts — the fastest way to activate your audience."
3. **Vote widget**: code block (`font-mono text-xs bg-gray-950 text-gray-100 rounded-lg p-4 overflow-x-auto`) showing `widgetSnippet` + "Copy snippet" button + one-line install note ("Paste before `</body>` on your site — fans vote without leaving your page."). Below it, a second copyable block labeled "Or paste this prompt into your AI assistant" containing a 3-4 line self-contained LLM prompt embedding the snippet + slug (the spec's copyable-LLM-prompt idea).
4. **Work with us**: card — "Book time with the dLogos team" + `Button variant="primary"` "Book onboarding call ↗" (link `https://cal.com/dlogos/onboarding`, target _blank) + sub-line "We work hands-on with a small set of medium-growth shows at a time." (the Goldilocks positioning, stated without jargon).

- [ ] **Step 1:** Build; wire in. Barrel (`index.ts`) now exports every component.
- [ ] **Step 2:** Gates + click-through: check an item (progress bar moves), copy buttons toast, booking link opens.

---

### Task 12: Verification

- [ ] **Step 1:** `npx tsc --noEmit` → 0 errors. Eslint every new file → 0 errors (warnings OK only if pre-existing classes like `@next/next/no-img-element` with a justifying comment).
- [ ] **Step 2:** Jest: `./node_modules/.bin/jest --testPathPatterns "^/Users/ankit/code/dLogos/prototypes/host-studio"` → all green.
- [ ] **Step 3:** Start the dev server if not running (`nohup npm run dev > /tmp/hoststudio-dev.log 2>&1 &` from the repo root survives the shell; port 3000) and wait for `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/prototypes/host-studio` → 200.
- [ ] **Step 4:** Playwright headless pass (import Playwright by absolute path `/Users/ankit/code/dLogos/node_modules/playwright`, `chromium.launch({ channel: "chrome" })`). Assertions (measure, don't screenshot-guess — screenshots SPOT problems, measurements CONFIRM them):
  - Page 200, zero console errors beyond the known baseline (tokenless PostHog warning, TopNavbar hydration icon warning).
  - All 7 tabs reachable via clicks AND via `?tab=` deep links; active pill state correct.
  - Overview: period switch changes all 4 stat values; "Review →" navigates to Guests.
  - Guests: real prod guest images load through the proxy (`img.complete && naturalWidth > 0` after `scrollIntoView` + wait — lazy images below the fold read as broken in screenshots otherwise); status select fires toast + chip change; drawer opens (query `:visible` — V3ResponsiveModal renders children twice); tone switch changes composer text; copy resolves.
  - Fans: row order matches descending `fanScore`; CSV export triggers a download event with the exact header line; drawer email copy works; anonymous row not clickable.
  - Pledges: 4th cause blocked with toast; ladder add/remove works; progress bar width changes with a milestone added below `committedCents`.
  - Topics: feature/hide/answered state transitions + filters behave.
  - Page: typing in hero title updates the preview text; hiding a section removes its preview band; reorder reorders; save clears the dirty bar.
  - Grow: checklist progress updates; snippet copy resolves.
  - No horizontal scroll at 1440 and 390 (`document.documentElement.scrollWidth === clientWidth`); tab bar scrollable at 390.
  - Both themes: toggle `document.documentElement.classList` "dark" and verify card surfaces flip (measure `getComputedStyle` background on one card per theme) with no white-on-white text.
- [ ] **Step 5:** Screenshots to the session scratchpad: overview (light + dark), guests drawer, pledges, page tab w/ preview, mobile 390 overview.
- [ ] **Step 6:** Report results honestly — including anything skipped or flaky. Do NOT commit.

## Self-review notes (already applied)

- Spec coverage: Overview/Guests(CRM+dossier+outreach)/Fans(leaderboard+drawer+email+CSV)/Topics(feature/hide/answered/export)/Page(curated manage subset+toggles)/Widget+Grow(merged) map 1:1 to the approved spec's IA; the meeting notes' additions (beneficiaries 1–3 + impact, bespoke milestones, share kit/activation, Goldilocks positioning) live in Pledges + Grow. Claim flow deliberately out (backend concept; the prototype starts post-claim). AI seeding absent per D2.
- Out of scope, stated: no real auth/gating, no demographics (spec dropped them), no email blasts, no editor-role UI, no widget live iframe (snippet + prompt only).
