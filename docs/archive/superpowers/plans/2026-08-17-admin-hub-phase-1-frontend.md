# Admin Hub Phase 1 (frontend with mocks) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the complete Admin Hub UI (shell, six sections, entity search) for podcast, speaker and nomination pages against a mock data source, reviewable on a localhost, with zero backend.

**Architecture:** One `HubEntity` + one `HubDataSource` interface; every section reads through a context-provided source via TanStack Query, so the mock source (this plan) and the live source (phase 3) are interchangeable. The hub is a Radix Dialog full-screen panel wearing the delphi tokens (`components/explore-delphi/explore.module.css` `.root`) with a left section rail and the section id in the URL (`?hub=`). A guarded prototype route hosts a three-way entity switcher, the button, and a mocked `/admin` Hub search.

**Tech Stack:** Next.js pages router, React 18, TypeScript, TanStack Query (already mounted app-wide), Radix Dialog, CSS modules (delphi tokens), `lib/canvas-share` for real in-browser card renders, Jest + RTL, Playwright (uncommitted verify script).

**Spec:** `docs/superpowers/specs/2026-08-17-admin-hub-design.md` (this plan implements §2.3, §3, §4, §5 mock half, §6.1 + §6.2 mock half, §7 mock, §8 mock, §9, §12, phase 1 of §13). Architecture doc: `docs/features/admin-hub/architecture.md`.

## Global Constraints

- Work in the worktree `.claude/worktrees/admin-hub` (branch `feature/admin-hub` off `origin/develop`). `cd` into it in EVERY Bash call (the cwd resets, memory `feedback_absolute_paths_in_worktrees`). node_modules is an APFS clone (`cp -Rc`, never a symlink, g28) and node is v22 (`/Users/ankit/.nvm/versions/node/v22.19.0/bin`).
- Copy follows `docs/german-copy.md` (d7): no em dashes, no exclamation marks, no hype adjectives, one term per concept: **post** (never "tweet") for an outgoing X post; **card** for a rendered graphic; **template** only for editable text or HTML. Numbers carry units and are real or "unknown"; a count we were not given renders "unknown", never 0.
- Delphi register (d11): all hub chrome reads delphi tokens through `e.root` from `@/components/explore-delphi/explore.module.css`; that file is NEVER edited (shared with 4 live routes, j423). Hub-only shapes live in `components/admin/hub/hub.module.css`. Brand violet is `var(--accent)` (#826bff). Person = gold ring circle, show = violet plate (`PersonMark` / `ShowMark` from `@/components/explore-delphi/Marks`).
- The mock must never claim a real side effect: mock posts get status `"mock"` and the UI says nothing was posted; tool buttons announce what they would open.
- New shared-contract file `constants/milestone_registry.ts` imports NOTHING (ops-runner will import it via `src/shared.ts` in phase 3).
- Tests: `npx jest <path>` from the worktree root; RTL for components, plain jest for logic. Never put a test under `pages/` (g148).
- No git commit or push unless Ankit asks (memory `feedback_no_auto_commit`); the plan's "Commit" steps are checkpoints where you STOP and report instead, unless he has said commit.
- Gate at the end: tsc 0, eslint 0 errors, jest green on the new suites, `next build` exit 0 with `NEXT_PUBLIC_PREVIEW_ROUTES=true`, Playwright light + dark at 1440 and 390 against `next build` + `next start` (g115).

---

## File structure (locked)

| Path | Responsibility |
|---|---|
| `constants/milestone_registry.ts` | The 13 rules, default templates, `rulesFor`, `nextThreshold`, `hydrateMilestoneVariables`, `resolveMilestoneTemplate`. Zero imports. |
| `constants/__tests__/milestoneRegistry.test.ts` | Registry invariants. |
| `components/admin/hub/types.ts` | `HubEntity`, `HubSectionId`, every view model, `HubDataSource`. |
| `components/admin/hub/copy.ts` | Every admin-facing string. |
| `components/admin/hub/logic.ts` | Pure: `postLength`, `sectionFromQuery`, `withHubSection`, `applyShareOverrides`, `milestoneRuleState`. |
| `components/admin/hub/data/fixtures/{jre,saylor,saylorOnJre,index}.ts` | The three mock entities. |
| `components/admin/hub/data/mock.ts` | `createMockHubDataSource`. In-memory, mutable, announces side effects. |
| `lib/queryKeys.ts` | `adminHubKeys` (append). |
| `components/admin/hub/HubDataSourceContext.tsx` | `HubDataSourceProvider`, `useHubData()`. |
| `components/admin/hub/useAdminHub.ts` | URL-backed `{ open, section, openHub, closeHub, setSection }`. |
| `components/admin/hub/hub.module.css` | Overlay, panel, header, rail, body, stat rail, gallery, rows. |
| `components/admin/hub/HubEntityMark.tsx` | Mark for the header (person / show / pair). |
| `components/admin/hub/HubShell.tsx` | Radix Dialog full-screen: header + rail + body slot. |
| `components/admin/hub/sections/AutoCard.tsx` | Renders one canvas card to an `<img>` via `renderShareTemplate`. |
| `components/admin/hub/sections/{Overview,ShareCards,Milestones,Composer,Notes,Tools}Section.tsx` | The six sections. |
| `components/admin/hub/sections/toolsRegistry.ts` | The pencil's items as data. |
| `components/admin/hub/AdminHubModal.tsx` | Shell + rail + section switch. |
| `components/admin/hub/AdminHubButton.tsx` | The nav button. |
| `components/admin/hub/HubEntitySearch.tsx` | Segmented search over a `HubSearchSource`. |
| `components/admin/HubAdminSection.tsx` | Search + hub inline (mounted only by the prototype in phase 1). |
| `pages/prototypes/admin-hub.preview.tsx` | Guarded review route. |
| `components/admin/hub/__tests__/*.test.ts(x)` | Tests. |

---

### Task 0: Worktree setup

**Files:** none (environment)

- [ ] **Step 1: Clone node_modules into the worktree and confirm the toolchain**

```bash
[ -d node_modules ] || cp -Rc /Users/ankit/code/dLogos/node_modules ./node_modules
cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && cp -n /Users/ankit/code/dLogos/.env.local .env.local 2>/dev/null; ls -la .env.local
cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && export PATH=/Users/ankit/.nvm/versions/node/v22.19.0/bin:$PATH && node -v && npx jest --version
```
Expected: node v22.19.0, jest 30.x. If `@sentry/nextjs` is missing later in tsc (5 phantom TS2307, j549), run `npm install --no-save @sentry/nextjs` in the worktree.

- [ ] **Step 2: Baseline tsc**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && export PATH=/Users/ankit/.nvm/versions/node/v22.19.0/bin:$PATH && npx tsc --noEmit 2>&1 | tail -3
```
Expected: 0 errors (or only the Sentry phantoms; fix per Step 1 note).

---

### Task 1: Milestone registry (shared contract file)

**Files:**
- Create: `constants/milestone_registry.ts`
- Test: `constants/__tests__/milestoneRegistry.test.ts`

**Interfaces:**
- Produces: `MilestoneRuleKey`, `MilestoneRule`, `MILESTONE_RULES`, `rulesFor(kind)`, `nextThreshold(ladder, current)`, `MilestoneEntityInput`, `hydrateMilestoneVariables(ruleKey, input)`, `resolveMilestoneTemplate(template, vars)`, `DEFAULT_MILESTONE_TEMPLATES`. Consumed by Tasks 3, 6, 7.

- [ ] **Step 1: Write the failing test**

```ts
// constants/__tests__/milestoneRegistry.test.ts
import {
  MILESTONE_RULES,
  DEFAULT_MILESTONE_TEMPLATES,
  rulesFor,
  nextThreshold,
  hydrateMilestoneVariables,
  resolveMilestoneTemplate,
} from "@/constants/milestone_registry";

const sample = {
  entityName: "Michael Saylor",
  podcastName: "The Joe Rogan Experience",
  speakerName: "Michael Saylor",
  speakerHandle: "@saylor",
  href: "https://dlogos.xyz/podcasts/the-joe-rogan-experience/guests/saylor",
  value: 1000,
  extras: { top3: "1. A, 2. B, 3. C", showsCount: "3" },
};

describe("milestone registry", () => {
  it("has 13 rules with unique keys and a kind each", () => {
    const keys = MILESTONE_RULES.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBe(13);
    expect(new Set(MILESTONE_RULES.map((r) => r.entity))).toEqual(new Set(["nomination", "speaker", "podcast"]));
  });

  it("every rule has a default template whose tokens are all hydrated", () => {
    for (const rule of MILESTONE_RULES) {
      const template = DEFAULT_MILESTONE_TEMPLATES[rule.key];
      expect(template).toBeTruthy();
      const vars = hydrateMilestoneVariables(rule.key, sample);
      const tokens = Array.from(template.matchAll(/\{\{(\w+)\}\}/g)).map((m) => m[1]);
      for (const t of tokens) expect(vars[t]).toBeTruthy();
      expect(resolveMilestoneTemplate(template, vars)).not.toMatch(/\{\{/);
    }
  });

  it("declares exactly the variables it hydrates", () => {
    for (const rule of MILESTONE_RULES) {
      const vars = hydrateMilestoneVariables(rule.key, sample);
      for (const v of rule.variables) expect(Object.keys(vars)).toContain(v);
    }
  });

  it("rulesFor filters by kind and keeps registry order", () => {
    expect(rulesFor("speaker").map((r) => r.key)).toEqual(["speaker.votes", "speaker.momentum", "speaker.new_show"]);
  });

  it("nextThreshold picks the first ladder value above current", () => {
    expect(nextThreshold([5, 10, 50], 0)).toBe(5);
    expect(nextThreshold([5, 10, 50], 5)).toBe(10);
    expect(nextThreshold([5, 10, 50], 50)).toBeNull();
    expect(nextThreshold([5, 10, 50], 7)).toBe(10);
  });

  it("templates follow the house register", () => {
    for (const t of Object.values(DEFAULT_MILESTONE_TEMPLATES)) {
      expect(t).not.toMatch(/—|!/);
    }
  });

  it("nomination.pledge_total is registered but disabled", () => {
    const r = MILESTONE_RULES.find((x) => x.key === "nomination.pledge_total");
    expect(r?.enabledByDefault).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx jest constants/__tests__/milestoneRegistry.test.ts`
Expected: FAIL, "Cannot find module '@/constants/milestone_registry'".

- [ ] **Step 3: Write the registry**

```ts
// constants/milestone_registry.ts
//
// THE milestone registry (spec §6.1): every rule that can post to @dlogosxyz,
// defined once. Rule keys never appear inline anywhere else. Zero imports so
// ops-runner can import it through src/shared.ts (phase 3).

export type MilestoneEntityKind = "podcast" | "speaker" | "nomination";

export type MilestoneRuleKey =
  | "nomination.votes"
  | "nomination.comment_featured"
  | "nomination.top_question"
  | "nomination.catalyst_joined"
  | "nomination.pledge_total"
  | "speaker.votes"
  | "speaker.momentum"
  | "speaker.new_show"
  | "podcast.votes"
  | "podcast.momentum"
  | "podcast.leaderboard"
  | "podcast.new_nomination"
  | "podcast.nominations";

export type MilestoneMetric =
  | "signatures_total"
  | "signatures_7d"
  | "comment_featured"
  | "question_upvotes"
  | "catalyst_added"
  | "pledge_total_cents"
  | "shows_count"
  | "nominations_count"
  | "leaderboard_top3"
  | "first_votes";

export type MilestoneTrigger =
  | { kind: "ladder"; defaults: readonly number[] }
  | { kind: "event" }
  | { kind: "cadence"; every: "week" | "day" };

export interface MilestoneRule {
  key: MilestoneRuleKey;
  entity: MilestoneEntityKind;
  label: string;
  description: string;
  metric: MilestoneMetric;
  trigger: MilestoneTrigger;
  /** Template variables this rule hydrates (token names without braces). */
  variables: readonly string[];
  /** Default share-card family attached to a post for this rule. */
  cardFamily: string;
  enabledByDefault: boolean;
}

const VOTE_LADDER = [5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000] as const;

export const MILESTONE_RULES: readonly MilestoneRule[] = [
  {
    key: "nomination.votes",
    entity: "nomination",
    label: "Votes",
    description: "Signatures on this nomination cross a ladder value.",
    metric: "signatures_total",
    trigger: { kind: "ladder", defaults: VOTE_LADDER },
    variables: ["guest_handle", "guest_name", "vote_count", "podcast_name", "link"],
    cardFamily: "milestone",
    enabledByDefault: true,
  },
  {
    key: "nomination.comment_featured",
    entity: "nomination",
    label: "Featured comment",
    description: "An admin stars a comment on this nomination.",
    metric: "comment_featured",
    trigger: { kind: "event" },
    variables: ["guest_name", "podcast_name", "link"],
    cardFamily: "quote",
    enabledByDefault: true,
  },
  {
    key: "nomination.top_question",
    entity: "nomination",
    label: "Top question",
    description: "A question for this guest crosses an upvote ladder value.",
    metric: "question_upvotes",
    trigger: { kind: "ladder", defaults: [10, 25, 50] },
    variables: ["guest_name", "podcast_name", "vote_count", "link"],
    cardFamily: "top-question",
    enabledByDefault: true,
  },
  {
    key: "nomination.catalyst_joined",
    entity: "nomination",
    label: "Catalyst joined",
    description: "A catalyst is added to this nomination.",
    metric: "catalyst_added",
    trigger: { kind: "event" },
    variables: ["guest_name", "podcast_name", "link"],
    cardFamily: "catalyst",
    enabledByDefault: true,
  },
  {
    key: "nomination.pledge_total",
    entity: "nomination",
    label: "Pledged total",
    description: "Pledged total crosses a dollar ladder value. Off until pledging is live.",
    metric: "pledge_total_cents",
    trigger: { kind: "ladder", defaults: [100000, 1000000, 5000000, 10000000] },
    variables: ["guest_name", "podcast_name", "vote_count", "link"],
    cardFamily: "milestone",
    enabledByDefault: false,
  },
  {
    key: "speaker.votes",
    entity: "speaker",
    label: "Votes across shows",
    description: "Votes for this speaker across every show cross a ladder value.",
    metric: "signatures_total",
    trigger: { kind: "ladder", defaults: VOTE_LADDER },
    variables: ["speaker_name", "speaker_handle", "vote_count", "link"],
    cardFamily: "milestone",
    enabledByDefault: true,
  },
  {
    key: "speaker.momentum",
    entity: "speaker",
    label: "Momentum",
    description: "Votes for this speaker in the last 7 days cross a ladder value.",
    metric: "signatures_7d",
    trigger: { kind: "ladder", defaults: [25, 50, 100] },
    variables: ["speaker_name", "speaker_handle", "vote_count", "link"],
    cardFamily: "momentum",
    enabledByDefault: true,
  },
  {
    key: "speaker.new_show",
    entity: "speaker",
    label: "Wanted on another show",
    description: "This speaker is nominated on a new show; the shows count crosses a ladder value.",
    metric: "shows_count",
    trigger: { kind: "ladder", defaults: [2, 3, 5] },
    variables: ["speaker_name", "speaker_handle", "shows_count", "link"],
    cardFamily: "which-podcast",
    enabledByDefault: true,
  },
  {
    key: "podcast.votes",
    entity: "podcast",
    label: "Votes across nominations",
    description: "Votes across every nomination on this show cross a ladder value.",
    metric: "signatures_total",
    trigger: { kind: "ladder", defaults: VOTE_LADDER },
    variables: ["podcast_name", "vote_count", "link"],
    cardFamily: "milestone",
    enabledByDefault: true,
  },
  {
    key: "podcast.momentum",
    entity: "podcast",
    label: "Momentum",
    description: "Votes on this show in the last 7 days cross a ladder value.",
    metric: "signatures_7d",
    trigger: { kind: "ladder", defaults: [25, 50, 100] },
    variables: ["podcast_name", "vote_count", "link"],
    cardFamily: "momentum",
    enabledByDefault: true,
  },
  {
    key: "podcast.leaderboard",
    entity: "podcast",
    label: "Top 3 guests",
    description: "Weekly, and whenever the top 3 requested guests change.",
    metric: "leaderboard_top3",
    trigger: { kind: "cadence", every: "week" },
    variables: ["podcast_name", "top3", "link"],
    cardFamily: "leaderboard",
    enabledByDefault: true,
  },
  {
    key: "podcast.new_nomination",
    entity: "podcast",
    label: "New nomination",
    description: "A new guest on this show reaches their first 5 votes.",
    metric: "first_votes",
    trigger: { kind: "ladder", defaults: [5] },
    variables: ["podcast_name", "guest_name", "vote_count", "link"],
    cardFamily: "launch",
    enabledByDefault: true,
  },
  {
    key: "podcast.nominations",
    entity: "podcast",
    label: "Guests nominated",
    description: "The number of guests nominated on this show crosses a ladder value.",
    metric: "nominations_count",
    trigger: { kind: "ladder", defaults: [5, 10, 25, 50] },
    variables: ["podcast_name", "nominations_count", "link"],
    cardFamily: "which-speaker",
    enabledByDefault: true,
  },
];

export const DEFAULT_MILESTONE_TEMPLATES: Record<MilestoneRuleKey, string> = {
  "nomination.votes": "{{vote_count}} fans want {{guest_handle}} on {{podcast_name}}. Add your vote: {{link}}",
  "nomination.comment_featured": "A fan on why {{guest_name}} belongs on {{podcast_name}}. Read it and add your vote: {{link}}",
  "nomination.top_question": "The top question fans want {{guest_name}} to answer on {{podcast_name}} has {{vote_count}} upvotes. Add yours: {{link}}",
  "nomination.catalyst_joined": "A catalyst has joined the call for {{guest_name}} on {{podcast_name}}. Add your vote: {{link}}",
  "nomination.pledge_total": "Fans have pledged for {{guest_name}} on {{podcast_name}}. Add your vote: {{link}}",
  "speaker.votes": "{{vote_count}} votes across shows for {{speaker_handle}}. See where fans want them: {{link}}",
  "speaker.momentum": "{{vote_count}} votes this week for {{speaker_handle}}. See where fans want them: {{link}}",
  "speaker.new_show": "Fans now want {{speaker_handle}} on {{shows_count}} shows. See them: {{link}}",
  "podcast.votes": "{{vote_count}} votes for guests fans want on {{podcast_name}}. See the board: {{link}}",
  "podcast.momentum": "{{vote_count}} votes this week for guests on {{podcast_name}}. See the board: {{link}}",
  "podcast.leaderboard": "This week's most requested guests for {{podcast_name}}: {{top3}}. Add your vote: {{link}}",
  "podcast.new_nomination": "{{guest_name}} is now nominated for {{podcast_name}} with {{vote_count}} votes. Add yours: {{link}}",
  "podcast.nominations": "{{nominations_count}} guests are now nominated for {{podcast_name}}. See who: {{link}}",
};

export function rulesFor(kind: MilestoneEntityKind): MilestoneRule[] {
  return MILESTONE_RULES.filter((r) => r.entity === kind);
}

/** First ladder value strictly above `current`, or null when the ladder is exhausted. */
export function nextThreshold(ladder: readonly number[], current: number): number | null {
  for (const v of ladder) if (v > current) return v;
  return null;
}

export interface MilestoneEntityInput {
  entityName: string;
  podcastName?: string;
  speakerName?: string;
  speakerHandle?: string | null;
  href: string;
  /** The metric value the rule fired at (vote count, shows count, ...). */
  value: number;
  /** Rule-specific strings the caller resolves (top3, showsCount, nominationsCount). */
  extras?: Record<string, string>;
}

/**
 * The ONE place template variables come from. The hub preview and the poster
 * job both call this, so what an admin previews is what posts (spec §6.1).
 */
export function hydrateMilestoneVariables(
  ruleKey: MilestoneRuleKey,
  input: MilestoneEntityInput,
): Record<string, string> {
  const rule = MILESTONE_RULES.find((r) => r.key === ruleKey);
  if (!rule) throw new Error(`Unknown milestone rule: ${ruleKey}`);
  const handle = input.speakerHandle
    ? `@${input.speakerHandle.replace(/^@/, "")}`
    : input.speakerName ?? input.entityName;
  const all: Record<string, string> = {
    guest_handle: handle,
    guest_name: input.speakerName ?? input.entityName,
    speaker_name: input.speakerName ?? input.entityName,
    speaker_handle: handle,
    podcast_name: input.podcastName ?? input.entityName,
    vote_count: String(input.value),
    shows_count: input.extras?.showsCount ?? String(input.value),
    nominations_count: input.extras?.nominationsCount ?? String(input.value),
    top3: input.extras?.top3 ?? "",
    link: input.href,
  };
  const out: Record<string, string> = {};
  for (const v of rule.variables) out[v] = all[v] ?? "";
  return out;
}

export function resolveMilestoneTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? "");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx jest constants/__tests__/milestoneRegistry.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Checkpoint** (report; commit only if Ankit has said so)

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && git add constants/milestone_registry.ts constants/__tests__/milestoneRegistry.test.ts && git status --short
```

---

### Task 2: Hub types, copy and pure logic

**Files:**
- Create: `components/admin/hub/types.ts`, `components/admin/hub/copy.ts`, `components/admin/hub/logic.ts`
- Test: `components/admin/hub/__tests__/logic.test.ts`, `components/admin/hub/__tests__/copy.test.ts`

**Interfaces:**
- Produces everything under `types.ts` below (consumed by every later task), `HUB_COPY`, and `postLength(text)`, `POST_MAX = 280`, `sectionFromQuery(q)`, `withHubSection(query, section | null)`, `applyShareOverrides(data, overrides)`, `milestoneRuleState(rule, ladder, current, fired)`.

- [ ] **Step 1: Write the failing tests**

```ts
// components/admin/hub/__tests__/logic.test.ts
import {
  postLength,
  POST_MAX,
  sectionFromQuery,
  withHubSection,
  applyShareOverrides,
  milestoneRuleState,
} from "@/components/admin/hub/logic";
import { MILESTONE_RULES } from "@/constants/milestone_registry";

describe("postLength", () => {
  it("counts every URL as 23 characters (t.co)", () => {
    expect(postLength("hello")).toBe(5);
    expect(postLength("see https://dlogos.xyz/podcasts/x/guests/y")).toBe(4 + 23);
    expect(postLength("a https://x.co b http://y.co")).toBe(2 + 23 + 3 + 23);
  });
  it("exposes the 280 limit", () => expect(POST_MAX).toBe(280));
});

describe("sectionFromQuery / withHubSection", () => {
  it("reads a valid section and ignores junk", () => {
    expect(sectionFromQuery({ hub: "notes" })).toBe("notes");
    expect(sectionFromQuery({ hub: "nope" })).toBeNull();
    expect(sectionFromQuery({})).toBeNull();
    expect(sectionFromQuery({ hub: ["milestones", "x"] })).toBe("milestones");
  });
  it("writes and clears the hub key without touching other params", () => {
    expect(withHubSection({ f: "shape" }, "share")).toEqual({ f: "shape", hub: "share" });
    expect(withHubSection({ f: "shape", hub: "share" }, null)).toEqual({ f: "shape" });
  });
});

describe("applyShareOverrides", () => {
  const base = { guestName: "A", podcastName: "B", voteCount: 1, guestImageUrl: "g.jpg", podcastImageUrl: "p.jpg" };
  it("override wins, blank override does not", () => {
    expect(applyShareOverrides(base, { speakerImageUrl: "o.jpg" }).guestImageUrl).toBe("o.jpg");
    expect(applyShareOverrides(base, { speakerImageUrl: "  " }).guestImageUrl).toBe("g.jpg");
    expect(applyShareOverrides(base, { podcastImageUrl: "q.jpg" }).podcastImageUrl).toBe("q.jpg");
    expect(applyShareOverrides(base, {})).toEqual(base);
  });
});

describe("milestoneRuleState", () => {
  const votes = MILESTONE_RULES.find((r) => r.key === "nomination.votes")!;
  it("reports fired and next for a ladder rule", () => {
    const s = milestoneRuleState(votes, [5, 10, 50], 12, [5, 10]);
    expect(s.firedAt).toBe(10);
    expect(s.nextAt).toBe(50);
  });
  it("a value we do not have is unknown, never zero", () => {
    const s = milestoneRuleState(votes, [5, 10], null, []);
    expect(s.current).toBeNull();
    expect(s.nextAt).toBeNull();
    expect(s.firedAt).toBeNull();
  });
  it("event and cadence rules carry no ladder", () => {
    const featured = MILESTONE_RULES.find((r) => r.key === "nomination.comment_featured")!;
    const s = milestoneRuleState(featured, null, null, []);
    expect(s.ladder).toBeNull();
    expect(s.nextAt).toBeNull();
  });
});
```

```ts
// components/admin/hub/__tests__/copy.test.ts
import { HUB_COPY } from "@/components/admin/hub/copy";

function flatten(o: unknown): string[] {
  if (typeof o === "string") return [o];
  if (o && typeof o === "object") return Object.values(o as Record<string, unknown>).flatMap(flatten);
  return [];
}
const ALL = flatten(HUB_COPY);

describe("hub copy follows the house register (docs/german-copy.md)", () => {
  it("has strings", () => expect(ALL.length).toBeGreaterThan(20));
  it("uses no em dashes and no exclamation marks", () => {
    expect(ALL.filter((t) => /—|!/.test(t))).toEqual([]);
  });
  it("says post, never tweet, in admin-facing copy", () => {
    expect(ALL.filter((t) => /\btweets?\b/i.test(t))).toEqual([]);
  });
  it("uses no hype adjectives or filler adverbs", () => {
    const banned = /\b(seamless|amazing|world-class|revolutionary|powerful|incredible|exciting|simply|effortlessly|easily|just)\b/i;
    expect(ALL.filter((t) => banned.test(t))).toEqual([]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx jest components/admin/hub/__tests__/logic.test.ts components/admin/hub/__tests__/copy.test.ts`
Expected: FAIL, modules not found.

- [ ] **Step 3: Write types.ts**

```ts
// components/admin/hub/types.ts
//
// The Admin Hub's canonical shapes (spec §4). Sections consume these and a
// HubDataSource; they never know whether the source is the mock (phase 1) or
// live (phase 3). Every count that a read did not supply is `null`, never 0.

import type { CanvasShareData } from "@/lib/canvas-share/types";
import type { ShareTemplateId, ShareToneId } from "@/lib/share-templates/types";
import type { MilestoneRuleKey } from "@/constants/milestone_registry";

export type HubEntityKind = "podcast" | "speaker" | "nomination";

export type HubSectionId = "overview" | "share" | "milestones" | "compose" | "notes" | "tools";
export const HUB_SECTION_IDS: readonly HubSectionId[] = ["overview", "share", "milestones", "compose", "notes", "tools"];

export interface HubPodcastRef { id: string; slug: string; name: string; imageUrl: string | null }
export interface HubSpeakerRef { id: string; slug: string; name: string; xHandle: string | null; imageUrl: string | null }

export interface HubEntity {
  kind: HubEntityKind;
  /** podcast: podcasts.id · speaker: profiles.id · nomination: `${podcastId}:${profileId}` */
  key: string;
  /** "Michael Saylor on The Joe Rogan Experience" for a nomination. */
  name: string;
  /** Absolute public page URL. */
  href: string;
  podcast?: HubPodcastRef;
  speaker?: HubSpeakerRef;
}

// ── Overview ────────────────────────────────────────────────────────────────
export interface HubStat { id: string; label: string; value: number | string | null; hint?: string }
export interface HubOverview {
  stats: HubStat[];
  nextMilestone: { ruleKey: MilestoneRuleKey; label: string; at: number; current: number } | null;
  lastPost: { ruleKey: MilestoneRuleKey | null; label: string; postedAt: string; status: HubPostStatus } | null;
}
export interface HubSeedingSection { id: string; label: string; seeded: boolean }
export interface HubSeedingStatus { sections: HubSeedingSection[]; lastSeededAt: string | null }

// ── Share cards ─────────────────────────────────────────────────────────────
export interface HubAutoCard { id: string; label: string; templateId: ShareTemplateId; toneId: ShareToneId }
export interface HubUploadSlot { slot: number; imageUrl: string | null; carouselPosition: number | null }
export interface HubCampaignCard { id: string; name: string; family: string; thumbnailUrl: string | null }
export interface HubShareOverrides { speakerImageUrl?: string; podcastImageUrl?: string; backgroundUrl?: string }
export interface HubCardGallery {
  auto: HubAutoCard[];
  uploads: HubUploadSlot[];
  campaign: HubCampaignCard[];
  /** Persisted overrides (page_config.share_overrides); empty object when none. */
  overrides: HubShareOverrides;
  /** Raw canvas data for this entity (before overrides). */
  canvasData: CanvasShareData;
}

// ── Milestones ──────────────────────────────────────────────────────────────
export type HubPostStatus = "sent" | "failed" | "ambiguous" | "test_mode" | "mock";
export interface HubMilestoneRuleState {
  ruleKey: MilestoneRuleKey;
  label: string;
  description: string;
  ladder: number[] | null;
  current: number | null;
  firedAt: number | null;
  firedOn: string | null;
  nextAt: number | null;
  muted: boolean;
  template: string;
  override: string | null;
  variables: Record<string, string>;
}
export interface HubPost {
  id: string;
  ruleKey: MilestoneRuleKey | null;
  content: string;
  postedAt: string;
  status: HubPostStatus;
  tweetUrl: string | null;
  isTest: boolean;
  source: "auto" | "manual";
  postedBy: string | null;
}
export interface HubMilestoneView {
  config: { enabled: boolean; testMode: boolean };
  rules: HubMilestoneRuleState[];
  history: HubPost[];
}
export interface HubMilestoneOverridePatch { override?: string | null; muted?: boolean }
export interface HubPostInput { text: string; cardUrl: string | null; ruleKey: MilestoneRuleKey | null; test: boolean }
export interface HubPostResult { post: HubPost; message: string }

// ── Notes ───────────────────────────────────────────────────────────────────
export interface HubNote { id: string; body: string; authorEmail: string; createdAt: string }

// ── Tools ───────────────────────────────────────────────────────────────────
export type HubToolGroup = "content" | "people" | "votes" | "toggles";
export interface HubTool { id: string; label: string; group: HubToolGroup; description: string }
export interface HubToolCapabilities { tools: HubTool[]; open: (toolId: string) => void }

// ── The seam ────────────────────────────────────────────────────────────────
export interface HubDataSource {
  overview(entity: HubEntity): Promise<HubOverview>;
  seeding(entity: HubEntity): Promise<HubSeedingStatus>;
  cards(entity: HubEntity): Promise<HubCardGallery>;
  saveUpload(entity: HubEntity, slot: number, file: File): Promise<void>;
  removeUpload(entity: HubEntity, slot: number): Promise<void>;
  saveCarousel(entity: HubEntity, slots: number[]): Promise<void>;
  saveShareOverrides(entity: HubEntity, overrides: HubShareOverrides, persist: boolean): Promise<void>;
  milestones(entity: HubEntity): Promise<HubMilestoneView>;
  saveMilestoneOverride(entity: HubEntity, ruleKey: MilestoneRuleKey, patch: HubMilestoneOverridePatch): Promise<void>;
  post(entity: HubEntity, input: HubPostInput): Promise<HubPostResult>;
  notes(entity: HubEntity): Promise<HubNote[]>;
  addNote(entity: HubEntity, body: string): Promise<HubNote>;
  tools(entity: HubEntity): HubToolCapabilities;
  /** Human label the shell shows next to the entity ("Mock data (snapshot 2026-08-17)" or null when live). */
  sourceLabel: string | null;
}

// ── Entity search (the /admin Hub tab and the prototype) ────────────────────
export interface HubSearchSource {
  search(kind: HubEntityKind, query: string): Promise<HubEntity[]>;
}
```

- [ ] **Step 4: Write copy.ts**

```ts
// components/admin/hub/copy.ts
// Every admin-facing string in the hub. docs/german-copy.md applies (d7):
// no em dashes, no exclamation marks, "post" not "tweet", "card" for a
// rendered graphic, "template" only for editable text.

export const HUB_COPY = {
  title: "Admin Hub",
  openPage: "Open page",
  close: "Close",
  unknown: "unknown",
  sections: {
    overview: "Overview",
    share: "Share Cards",
    milestones: "Milestones",
    compose: "Composer",
    notes: "Notes",
    tools: "Tools",
  },
  overview: {
    snapshotTitle: "Momentum",
    seedingTitle: "Seeding",
    seedingSeeded: "Seeded",
    seedingNotSeeded: "Not seeded",
    seedingLast: "Last seeded",
    seedingNever: "Never seeded",
    seedButton: "Seed with AI",
    manageButton: "Manage page",
    nextMilestone: "Next milestone",
    lastPost: "Last post",
    noPostYet: "No post yet",
  },
  share: {
    autoTitle: "Auto cards",
    autoHint: "Rendered live from this page's data.",
    uploadsTitle: "Custom uploads",
    uploadsHint: "Nine slots. Position 1 is the nomination page's default share image.",
    uploadsHintNoOg: "Nine slots. These do not change this page's default share image yet.",
    campaignTitle: "Campaign cards",
    campaignHint: "Admin templates filled from this page.",
    overridesTitle: "Image overrides",
    speakerImage: "Speaker photo URL",
    podcastImage: "Podcast art URL",
    backgroundImage: "Background URL",
    persistLabel: "Save as this page's share image",
    apply: "Apply",
    applied: "Overrides applied to the auto cards.",
    persisted: "Overrides saved for this page.",
    preview: "Preview",
    download: "Download PNG",
    copyLink: "Copy image link",
    copied: "Image link copied.",
    useInComposer: "Use in Composer",
    upload: "Upload",
    replace: "Replace",
    remove: "Remove",
    removed: "Slot cleared.",
    uploaded: "Slot uploaded.",
    inCarousel: "In carousel",
    addToCarousel: "Add to carousel",
    saveOrder: "Save order",
    orderSaved: "Carousel order saved.",
    empty: "Empty",
    rendering: "Rendering",
  },
  milestones: {
    configOn: "Automatic posts on",
    configOff: "Automatic posts off",
    testMode: "Test mode: nothing is posted, every post is recorded as a test.",
    globalSettings: "Global settings",
    firedAt: "Fired at",
    nextAt: "Next at",
    current: "now",
    noLadder: "Fires on the event",
    muted: "Muted for this page",
    mute: "Mute for this page",
    unmute: "Unmute",
    templateLabel: "Post text",
    overrideLabel: "Text for this page",
    overridePlaceholder: "Leave empty to use the default text.",
    saveOverride: "Save text",
    overrideSaved: "Text saved for this page.",
    postNow: "Post now",
    postTest: "Post test",
    aiDraft: "Draft with AI",
    aiDraftUnavailable: "Drafting arrives with the backend.",
    historyTitle: "Posts for this page",
    historyEmpty: "No posts yet.",
    statusSent: "Sent",
    statusFailed: "Failed",
    statusAmbiguous: "Verify on X",
    statusTest: "Test",
    statusMock: "Mock, nothing was posted",
    verifyHint: "The request went out but no confirmation came back. Check the account before retrying.",
    markPosted: "Mark posted",
    retry: "Retry",
  },
  compose: {
    title: "Post as dLogos",
    placeholder: "What should @dlogosxyz say about this page?",
    attach: "Attach a card",
    attached: "Card attached",
    detach: "Remove card",
    counter: (used: number, max: number) => `${used} of ${max}`,
    overLimit: "Over the limit.",
    post: "Post",
    postTest: "Post test",
    posted: "Posted.",
    postedTest: "Recorded as a test. Nothing was posted.",
    postedMock: "Mock: recorded in the hub, nothing was posted.",
    previewLabel: "Preview",
  },
  notes: {
    placeholder: "Add a note for other admins. Notes cannot be edited or deleted.",
    add: "Add note",
    added: "Note added.",
    empty: "No notes yet.",
    by: "by",
  },
  tools: {
    groups: { content: "Content", people: "People", votes: "Votes", toggles: "Toggles" },
    mockOpens: (label: string) => `Opens ${label} on the live page.`,
  },
  search: {
    placeholder: "Search a podcast, speaker or nomination",
    kinds: { podcast: "Podcasts", speaker: "Speakers", nomination: "Nominations" },
    empty: "Nothing matched.",
    searching: "Searching",
    open: "Open hub",
  },
} as const;
```

- [ ] **Step 5: Write logic.ts**

```ts
// components/admin/hub/logic.ts
// Pure helpers for the hub. No React, no fetch.

import type { ParsedUrlQuery } from "querystring";
import type { CanvasShareData } from "@/lib/canvas-share/types";
import type { MilestoneRule } from "@/constants/milestone_registry";
import { nextThreshold } from "@/constants/milestone_registry";
import { HUB_SECTION_IDS, type HubSectionId, type HubShareOverrides } from "./types";

export const POST_MAX = 280;
/** X wraps every URL in t.co, which counts as 23 characters regardless of length. */
export const TCO_LENGTH = 23;
const URL_RE = /https?:\/\/\S+/g;

export function postLength(text: string): number {
  let n = 0;
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    n += m.index! - last;
    n += TCO_LENGTH;
    last = m.index! + m[0].length;
  }
  n += text.length - last;
  return n;
}

export function sectionFromQuery(query: ParsedUrlQuery | Record<string, unknown>): HubSectionId | null {
  const raw = (query as Record<string, unknown>).hub;
  const v = Array.isArray(raw) ? raw[0] : raw;
  return typeof v === "string" && (HUB_SECTION_IDS as readonly string[]).includes(v) ? (v as HubSectionId) : null;
}

export function withHubSection(query: ParsedUrlQuery | Record<string, unknown>, section: HubSectionId | null): Record<string, unknown> {
  const { hub: _hub, ...rest } = query as Record<string, unknown>;
  return section ? { ...rest, hub: section } : rest;
}

function clean(v: string | undefined): string | undefined {
  const t = v?.trim();
  return t ? t : undefined;
}

/** override ?? raw, blank overrides ignored. The hub's live preview and (phase 3) the effective-image resolver agree on this. */
export function applyShareOverrides(data: CanvasShareData, overrides: HubShareOverrides): CanvasShareData {
  const speaker = clean(overrides.speakerImageUrl);
  const podcast = clean(overrides.podcastImageUrl);
  if (!speaker && !podcast) return data;
  return {
    ...data,
    guestImageUrl: speaker ?? data.guestImageUrl,
    podcastImageUrl: podcast ?? data.podcastImageUrl,
  };
}

/** Ladder position for one rule. `current === null` means the read did not answer: everything stays unknown. */
export function milestoneRuleState(rule: MilestoneRule, ladder: number[] | null, current: number | null, fired: number[]) {
  const usesLadder = rule.trigger.kind === "ladder";
  const effectiveLadder = usesLadder ? ladder ?? [...(rule.trigger as { defaults: readonly number[] }).defaults] : null;
  const firedAt = fired.length ? Math.max(...fired) : null;
  const nextAt = effectiveLadder && current !== null ? nextThreshold(effectiveLadder, current) : null;
  return { ladder: effectiveLadder, current, firedAt, nextAt };
}
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx jest components/admin/hub/__tests__/logic.test.ts components/admin/hub/__tests__/copy.test.ts`
Expected: PASS (logic 8 tests, copy 4 tests).

- [ ] **Step 7: Checkpoint**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && git add components/admin/hub && git status --short
```

---

### Task 3: Tools registry, fixtures, mock data source, query keys

**Files:**
- Create: `components/admin/hub/sections/toolsRegistry.ts`, `components/admin/hub/data/fixtures/shared.ts`, `.../fixtures/jre.ts`, `.../fixtures/saylor.ts`, `.../fixtures/saylorOnJre.ts`, `.../fixtures/index.ts`, `components/admin/hub/data/mock.ts`
- Modify: `lib/queryKeys.ts` (append `adminHubKeys`)
- Test: `components/admin/hub/__tests__/mock.test.ts`

**Interfaces:**
- Consumes: `types.ts` (Task 2), registry (Task 1).
- Produces: `HubFixture`, `HUB_FIXTURES`, `fixtureFor(kind)`, `toolsFor(kind)`, `createMockHubDataSource(opts)`, `adminHubKeys`.

- [ ] **Step 1: Write the failing test**

```ts
// components/admin/hub/__tests__/mock.test.ts
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";

function make(announce = jest.fn()) {
  return { src: createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz", announce }), announce };
}

describe("mock hub data source", () => {
  it("serves all three kinds and labels itself as mock", async () => {
    const { src } = make();
    for (const kind of ["podcast", "speaker", "nomination"] as const) {
      const e = fixtureFor(kind).entity;
      const o = await src.overview(e);
      expect(o.stats.length).toBe(6);
      const m = await src.milestones(e);
      expect(m.rules.every((r) => r.ruleKey.startsWith(kind + "."))).toBe(true);
    }
    expect(src.sourceLabel).toMatch(/Mock/);
  });

  it("appends notes with the admin's email and a timestamp, newest first", async () => {
    const { src } = make();
    const e = fixtureFor("podcast").entity;
    const before = await src.notes(e);
    const note = await src.addNote(e, "Booked a call with the producer.");
    expect(note.authorEmail).toBe("ankit@dlogos.xyz");
    expect(new Date(note.createdAt).getTime()).toBeGreaterThan(0);
    const after = await src.notes(e);
    expect(after.length).toBe(before.length + 1);
    expect(after[0].id).toBe(note.id);
  });

  it("a mock post is recorded as mock, a test post as test, and neither claims it was sent", async () => {
    const { src } = make();
    const e = fixtureFor("nomination").entity;
    const real = await src.post(e, { text: "hello", cardUrl: null, ruleKey: null, test: false });
    expect(real.post.status).toBe("mock");
    const test = await src.post(e, { text: "hello", cardUrl: null, ruleKey: "nomination.votes", test: true });
    expect(test.post.status).toBe("test_mode");
    const view = await src.milestones(e);
    expect(view.history[0].id).toBe(test.post.id);
    expect(view.history.some((p) => p.status === "sent" && p.id === real.post.id)).toBe(false);
  });

  it("uploads and removals mutate the slot", async () => {
    const { src } = make();
    const e = fixtureFor("speaker").entity;
    const file = new File(["x"], "c.jpg", { type: "image/jpeg" });
    await src.saveUpload(e, 3, file);
    let g = await src.cards(e);
    expect(g.uploads.find((u) => u.slot === 3)?.imageUrl).toBeTruthy();
    await src.removeUpload(e, 3);
    g = await src.cards(e);
    expect(g.uploads.find((u) => u.slot === 3)?.imageUrl).toBeNull();
  });

  it("milestone override + mute persist per rule and the state honours the fixture metrics", async () => {
    const { src } = make();
    const e = fixtureFor("nomination").entity;
    await src.saveMilestoneOverride(e, "nomination.votes", { override: "custom", muted: true });
    const view = await src.milestones(e);
    const votes = view.rules.find((r) => r.ruleKey === "nomination.votes")!;
    expect(votes.override).toBe("custom");
    expect(votes.muted).toBe(true);
    expect(votes.current).toBe(333);
    expect(votes.firedAt).toBe(300);
    expect(votes.nextAt).toBe(500);
  });

  it("tools announce what they would open", () => {
    const { src, announce } = make();
    const caps = src.tools(fixtureFor("podcast").entity);
    expect(caps.tools.length).toBeGreaterThan(5);
    caps.open(caps.tools[0].id);
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^Opens /));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest components/admin/hub/__tests__/mock.test.ts`
Expected: FAIL, modules not found.

- [ ] **Step 3: Write toolsRegistry.ts** (the pencil's items as data; behaviour re-homed, unchanged)

```ts
// components/admin/hub/sections/toolsRegistry.ts
// The AdminEditButton dropdown's items, as data (spec §9). The dropdown is
// deleted in phase 4 once every page mounts the hub; until then both read this.
import type { HubEntityKind, HubTool } from "../types";

interface ToolDef extends HubTool { kinds: readonly HubEntityKind[] }

const ALL: readonly HubEntityKind[] = ["podcast", "speaker", "nomination"];

export const HUB_TOOLS: readonly ToolDef[] = [
  { id: "seed", label: "Seed with AI", group: "content", description: "Generate this page's sections with the seeding flow.", kinds: ALL },
  { id: "manage", label: "Manage page", group: "content", description: "Edit sections, order and titles.", kinds: ALL },
  { id: "layout", label: "Customize layout", group: "content", description: "Show, hide and reorder sections.", kinds: ["podcast", "nomination"] },
  { id: "embed-media", label: "Embed media", group: "content", description: "Add videos and posts to the page.", kinds: ["podcast", "nomination"] },
  { id: "deep-dive", label: "Deep dive links", group: "content", description: "Curate the further-reading links.", kinds: ["nomination"] },
  { id: "hosts", label: "Manage hosts", group: "people", description: "Set who hosts this show.", kinds: ["podcast", "nomination"] },
  { id: "sponsors", label: "Manage sponsors", group: "people", description: "Presenting sponsors and their branding.", kinds: ["nomination"] },
  { id: "replace-photo", label: "Replace speaker photo", group: "people", description: "Swap the profile image.", kinds: ["speaker"] },
  { id: "hosts-podcast", label: "Set hosts podcast", group: "people", description: "Link this speaker to the show they host.", kinds: ["speaker"] },
  { id: "add-votes", label: "Add votes", group: "votes", description: "Record votes on behalf of fans.", kinds: ["nomination"] },
  { id: "add-csv", label: "Add voters from CSV", group: "votes", description: "Bulk import voters.", kinds: ["nomination"] },
  { id: "add-tweet", label: "Add voters from a post", group: "votes", description: "Import the people who replied to a post.", kinds: ["nomination"] },
  { id: "bulk-create", label: "Bulk create nominations", group: "votes", description: "Create many nominations at once.", kinds: ["podcast"] },
  { id: "toggle-pledges", label: "Enable pledges", group: "toggles", description: "Turn pledging on for this show.", kinds: ["podcast", "nomination"] },
  { id: "toggle-boost", label: "Enable boosting", group: "toggles", description: "Turn boosting on for this show.", kinds: ["podcast", "nomination"] },
];

export function toolsFor(kind: HubEntityKind): HubTool[] {
  return HUB_TOOLS.filter((t) => t.kinds.includes(kind)).map(({ kinds: _k, ...t }) => t);
}
```

- [ ] **Step 4: Write the fixtures** (real prod identities, snapshot 2026-08-17; counts approximate where the public API does not total; voter names are never real people)

```ts
// components/admin/hub/data/fixtures/shared.ts
// Types + shared lists the three fixture files import. Kept apart from
// index.ts so jre.ts/saylor.ts never import the module that imports them
// (a circular import would evaluate CAMPAIGN_CARD_FIXTURES as undefined).
import type { HubCardGallery, HubEntity, HubNote, HubOverview, HubPost, HubSeedingStatus } from "../../types";
import type { MilestoneRuleKey } from "@/constants/milestone_registry";

export const FIXTURE_SNAPSHOT_DATE = "2026-08-17";

export interface HubMetric { current: number | null; fired: number[]; firedOn?: string }

export interface HubFixture {
  entity: HubEntity;
  overviewStats: HubOverview["stats"];
  seeding: HubSeedingStatus;
  gallery: HubCardGallery;
  metrics: Partial<Record<MilestoneRuleKey, HubMetric>>;
  history: HubPost[];
  notes: HubNote[];
}

/** Shared campaign-card list: the purple family from prod (real thumbnails, public route). */
export const CAMPAIGN_CARD_FIXTURES = [
  { id: "13352341-ecc7-444d-9191-8dd042631862", name: "social-milestone-purple", family: "milestone" },
  { id: "b584aad5-eba4-46f6-9f81-ec031d7dc6b4", name: "social-leaderboard-purple", family: "leaderboard" },
  { id: "b3ece5f5-9ee3-4386-ac98-e73713022245", name: "social-momentum-purple", family: "momentum" },
  { id: "d08bb6f4-8ce5-4fd8-b56a-a2474ddb0a16", name: "social-quote-purple", family: "quote" },
  { id: "f34c5d9e-ba4c-412b-a94c-1ca9cece37ae", name: "social-top-question-purple", family: "top-question" },
  { id: "664f7d8b-a314-4584-b62b-aa1215e33617", name: "social-catalyst-purple", family: "catalyst" },
  { id: "ca53359a-136f-4504-9dd2-a03c886a3eb5", name: "social-launch-purple", family: "launch" },
  { id: "92ff8fc9-6e77-4dca-b2e3-02fe830376db", name: "social-which-podcast-purple", family: "which-podcast" },
  { id: "2c2f1587-0400-40ca-b783-18f65898e511", name: "social-which-speaker-purple", family: "which-speaker" },
].map((c) => ({
  ...c,
  thumbnailUrl: `https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/seo-images/admin-share-cards/thumbs/${c.id}.png`,
}));
```

```ts
// components/admin/hub/data/fixtures/index.ts
import type { HubEntityKind } from "../../types";
import type { HubFixture } from "./shared";
import { JRE_FIXTURE } from "./jre";
import { SAYLOR_FIXTURE } from "./saylor";
import { SAYLOR_ON_JRE_FIXTURE } from "./saylorOnJre";

export type { HubFixture, HubMetric } from "./shared";
export { FIXTURE_SNAPSHOT_DATE, CAMPAIGN_CARD_FIXTURES } from "./shared";

export const HUB_FIXTURES: HubFixture[] = [JRE_FIXTURE, SAYLOR_FIXTURE, SAYLOR_ON_JRE_FIXTURE];

export function fixtureFor(kind: HubEntityKind): HubFixture {
  const f = HUB_FIXTURES.find((x) => x.entity.kind === kind);
  if (!f) throw new Error(`No fixture for ${kind}`);
  return f;
}
```

```ts
// components/admin/hub/data/fixtures/jre.ts
import type { HubFixture } from "./shared";
import { CAMPAIGN_CARD_FIXTURES } from "./shared";

const JRE_ID = "23bc333e-295a-48d9-b873-0e3d5e882f95";
const JRE_SLUG = "the-joe-rogan-experience-684639a4";
const JRE_ART =
  "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&w=640&h=640&fit=crop&auto=format,compress";

export const JRE_FIXTURE: HubFixture = {
  entity: {
    kind: "podcast",
    key: JRE_ID,
    name: "The Joe Rogan Experience",
    href: `https://dlogos.xyz/podcasts/${JRE_SLUG}`,
    podcast: { id: JRE_ID, slug: JRE_SLUG, name: "The Joe Rogan Experience", imageUrl: JRE_ART },
  },
  overviewStats: [
    { id: "votes", label: "Votes across nominations", value: 3120 },
    { id: "votes7d", label: "Votes, last 7 days", value: 61 },
    { id: "nominations", label: "Guests nominated", value: 218 },
    { id: "top", label: "Top guest", value: "Richard Heart, 1,186 votes" },
    { id: "next", label: "Next milestone", value: null },
    { id: "lastPost", label: "Last post", value: null },
  ],
  seeding: {
    sections: [
      { id: "hero", label: "Hero copy", seeded: true },
      { id: "categories", label: "Categories", seeded: true },
      { id: "embedded_media", label: "Embedded media", seeded: false },
      { id: "episode_taxonomy", label: "Episode taxonomy", seeded: false },
    ],
    lastSeededAt: "2026-07-29T14:02:00.000Z",
  },
  gallery: {
    auto: [{ id: "podcast-default", label: "Default", templateId: "podcast_share", toneId: "default" }],
    uploads: Array.from({ length: 9 }, (_, i) => ({ slot: i + 1, imageUrl: null, carouselPosition: null })),
    campaign: CAMPAIGN_CARD_FIXTURES.filter((c) => ["leaderboard", "momentum", "which-speaker", "milestone"].includes(c.family)),
    overrides: {},
    canvasData: { guestName: "", podcastName: "The Joe Rogan Experience", voteCount: 3120, podcastImageUrl: JRE_ART },
  },
  metrics: {
    "podcast.votes": { current: 3120, fired: [5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000], firedOn: "2026-05-02T09:12:00.000Z" },
    "podcast.momentum": { current: 61, fired: [25, 50], firedOn: "2026-08-14T18:40:00.000Z" },
    "podcast.leaderboard": { current: null, fired: [] },
    "podcast.new_nomination": { current: null, fired: [] },
    "podcast.nominations": { current: 218, fired: [5, 10, 25, 50], firedOn: "2026-03-11T11:00:00.000Z" },
  },
  history: [
    {
      id: "jre-post-1",
      ruleKey: "podcast.momentum",
      content: "50 votes this week for guests on The Joe Rogan Experience. See the board: https://dlogos.xyz/podcasts/the-joe-rogan-experience-684639a4",
      postedAt: "2026-08-14T18:41:12.000Z",
      status: "sent",
      tweetUrl: "https://x.com/dlogosxyz/status/1",
      isTest: false,
      source: "auto",
      postedBy: null,
    },
  ],
  notes: [
    { id: "jre-note-1", body: "Producer replied on 8/12. Wants a one-pager of the top 5 guests before the next call.", authorEmail: "brian@dlogos.xyz", createdAt: "2026-08-12T16:20:00.000Z" },
  ],
};
```

```ts
// components/admin/hub/data/fixtures/saylor.ts
import type { HubFixture } from "./shared";
import { CAMPAIGN_CARD_FIXTURES } from "./shared";

const SAYLOR_ID = "803f38fc-96ed-40e4-bcb8-17326a90637f";
const SAYLOR_SLUG = "michael-saylor-cedb7d";
const SAYLOR_IMG = "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg";

export const SAYLOR_FIXTURE: HubFixture = {
  entity: {
    kind: "speaker",
    key: SAYLOR_ID,
    name: "Michael Saylor",
    href: `https://dlogos.xyz/profiles/${SAYLOR_SLUG}`,
    speaker: { id: SAYLOR_ID, slug: SAYLOR_SLUG, name: "Michael Saylor", xHandle: "@saylor", imageUrl: SAYLOR_IMG },
  },
  overviewStats: [
    { id: "votes", label: "Votes across shows", value: 403 },
    { id: "votes7d", label: "Votes, last 7 days", value: 6 },
    { id: "shows", label: "Shows nominated on", value: 7 },
    { id: "top", label: "Top show", value: "The Joe Rogan Experience, 333 votes" },
    { id: "next", label: "Next milestone", value: null },
    { id: "lastPost", label: "Last post", value: null },
  ],
  seeding: {
    sections: [
      { id: "bio", label: "Bio", seeded: true },
      { id: "socials", label: "Socials", seeded: true },
      { id: "speaker_categories", label: "Categories", seeded: false },
      { id: "embedded_media", label: "Embedded media", seeded: false },
    ],
    lastSeededAt: "2026-07-21T10:15:00.000Z",
  },
  gallery: {
    auto: [{ id: "speaker-default", label: "Default", templateId: "speaker_share", toneId: "default" }],
    uploads: Array.from({ length: 9 }, (_, i) => ({ slot: i + 1, imageUrl: null, carouselPosition: null })),
    campaign: CAMPAIGN_CARD_FIXTURES.filter((c) => ["momentum", "which-podcast", "milestone"].includes(c.family)),
    overrides: {},
    canvasData: { guestName: "Michael Saylor", podcastName: "", voteCount: 403, guestImageUrl: SAYLOR_IMG },
  },
  metrics: {
    "speaker.votes": { current: 403, fired: [5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300], firedOn: "2026-06-18T08:00:00.000Z" },
    "speaker.momentum": { current: 6, fired: [] },
    "speaker.new_show": { current: 7, fired: [2, 3, 5], firedOn: "2026-05-30T12:00:00.000Z" },
  },
  history: [],
  notes: [],
};
```

```ts
// components/admin/hub/data/fixtures/saylorOnJre.ts
import type { HubFixture } from "./shared";
import { CAMPAIGN_CARD_FIXTURES } from "./shared";

const JRE_ID = "23bc333e-295a-48d9-b873-0e3d5e882f95";
const JRE_SLUG = "the-joe-rogan-experience-684639a4";
const JRE_ART =
  "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&w=640&h=640&fit=crop&auto=format,compress";
const SAYLOR_ID = "803f38fc-96ed-40e4-bcb8-17326a90637f";
const SAYLOR_SLUG = "michael-saylor-cedb7d";
const SAYLOR_IMG = "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg";
const SLOT_BASE = "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/seo-images/share/guest/the-joe-rogan-experience-684639a4/saylor";
// Prod has slots 1,2,3,4,5,7 uploaded for this nomination (public route, 2026-08-17).
const UPLOADED = new Set([1, 2, 3, 4, 5, 7]);

export const SAYLOR_ON_JRE_FIXTURE: HubFixture = {
  entity: {
    kind: "nomination",
    key: `${JRE_ID}:${SAYLOR_ID}`,
    name: "Michael Saylor on The Joe Rogan Experience",
    href: `https://dlogos.xyz/podcasts/${JRE_SLUG}/guests/${SAYLOR_SLUG}`,
    podcast: { id: JRE_ID, slug: JRE_SLUG, name: "The Joe Rogan Experience", imageUrl: JRE_ART },
    speaker: { id: SAYLOR_ID, slug: SAYLOR_SLUG, name: "Michael Saylor", xHandle: "@saylor", imageUrl: SAYLOR_IMG },
  },
  overviewStats: [
    { id: "votes", label: "Votes", value: 333 },
    { id: "votes7d", label: "Votes, last 7 days", value: 4 },
    { id: "comments", label: "Comments", value: 41 },
    { id: "shares", label: "Shares", value: 57 },
    { id: "next", label: "Next milestone", value: null },
    { id: "lastPost", label: "Last post", value: null },
  ],
  seeding: {
    sections: [
      { id: "why_this_matters", label: "Why this matters", seeded: true },
      { id: "catalysts", label: "Catalysts", seeded: true },
      { id: "updates", label: "Updates", seeded: true },
      { id: "topics_questions", label: "Topics and questions", seeded: true },
      { id: "embedded_media", label: "Embedded media", seeded: false },
      { id: "custom_share_templates", label: "Custom share templates", seeded: true },
    ],
    lastSeededAt: "2026-08-02T19:30:00.000Z",
  },
  gallery: {
    auto: [
      { id: "guest-default", label: "Default", templateId: "guest_share", toneId: "default" },
      { id: "guest-casual", label: "Casual", templateId: "guest_share", toneId: "casual" },
      { id: "guest-thoughtful", label: "Thoughtful", templateId: "guest_share", toneId: "thoughtful" },
      { id: "guest-rally", label: "Rally", templateId: "guest_share", toneId: "rally" },
      { id: "guest-hype", label: "Hype", templateId: "guest_share", toneId: "hype" },
    ],
    uploads: Array.from({ length: 9 }, (_, i) => {
      const slot = i + 1;
      const has = UPLOADED.has(slot);
      return { slot, imageUrl: has ? `${SLOT_BASE}/c${slot}.jpg` : null, carouselPosition: has ? [1, 2, 3, 4, 5, 7].indexOf(slot) + 1 : null };
    }),
    campaign: CAMPAIGN_CARD_FIXTURES,
    overrides: {},
    canvasData: { guestName: "Michael Saylor", podcastName: "The Joe Rogan Experience", voteCount: 333, guestImageUrl: SAYLOR_IMG, podcastImageUrl: JRE_ART },
  },
  metrics: {
    "nomination.votes": { current: 333, fired: [5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300], firedOn: "2026-06-18T08:00:00.000Z" },
    "nomination.comment_featured": { current: null, fired: [] },
    "nomination.top_question": { current: 18, fired: [10], firedOn: "2026-07-03T15:00:00.000Z" },
    "nomination.catalyst_joined": { current: null, fired: [] },
    "nomination.pledge_total": { current: null, fired: [] },
  },
  history: [
    {
      id: "saylor-post-1",
      ruleKey: "nomination.votes",
      content: "300 fans want @saylor on The Joe Rogan Experience. Add your vote: https://dlogos.xyz/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-cedb7d",
      postedAt: "2026-06-18T08:03:00.000Z",
      status: "sent",
      tweetUrl: "https://x.com/dlogosxyz/status/2",
      isTest: false,
      source: "auto",
      postedBy: null,
    },
    {
      id: "saylor-post-2",
      ruleKey: null,
      content: "Test post from the hub.",
      postedAt: "2026-08-10T12:00:00.000Z",
      status: "test_mode",
      tweetUrl: null,
      isTest: true,
      source: "manual",
      postedBy: "brian@dlogos.xyz",
    },
  ],
  notes: [
    { id: "saylor-note-1", body: "Saylor's team acknowledged the page on 7/30. No commitment. Keep the weekly momentum post going.", authorEmail: "brian@dlogos.xyz", createdAt: "2026-07-30T18:05:00.000Z" },
    { id: "saylor-note-2", body: "Featured the top comment from Marcus about MicroStrategy's treasury thesis.", authorEmail: "ankit@dlogos.xyz", createdAt: "2026-08-03T09:41:00.000Z" },
  ],
};
```

- [ ] **Step 5: Write mock.ts**

```ts
// components/admin/hub/data/mock.ts
//
// The phase-1 HubDataSource: in-memory, mutable, seeded from fixtures. Every
// side effect is either reflected in state (notes, uploads, overrides) or
// announced (tools) so the prototype feels real without claiming anything it
// did not do: a "Post now" here is recorded with status "mock".

import { MILESTONE_RULES, DEFAULT_MILESTONE_TEMPLATES, hydrateMilestoneVariables, rulesFor } from "@/constants/milestone_registry";
import type { MilestoneRuleKey } from "@/constants/milestone_registry";
import { milestoneRuleState } from "../logic";
import { toolsFor } from "../sections/toolsRegistry";
import type {
  HubDataSource, HubEntity, HubMilestoneRuleState, HubNote, HubPost, HubOverview, HubCardGallery,
} from "../types";
import type { HubFixture } from "./fixtures";
import { FIXTURE_SNAPSHOT_DATE } from "./fixtures";

export interface MockHubOptions {
  fixtures: HubFixture[];
  adminEmail: string;
  announce?: (message: string) => void;
}

interface EntityState {
  fixture: HubFixture;
  gallery: HubCardGallery;
  overrides: Partial<Record<MilestoneRuleKey, { override: string | null; muted: boolean }>>;
  history: HubPost[];
  notes: HubNote[];
}

let idCounter = 0;
const nextId = (prefix: string) => `${prefix}-${++idCounter}`;
const tick = () => Promise.resolve();

export function createMockHubDataSource(opts: MockHubOptions): HubDataSource {
  const announce = opts.announce ?? (() => {});
  const states = new Map<string, EntityState>();
  for (const f of opts.fixtures) {
    states.set(f.entity.key, {
      fixture: f,
      gallery: { ...f.gallery, uploads: f.gallery.uploads.map((u) => ({ ...u })), overrides: { ...f.gallery.overrides } },
      overrides: {},
      history: [...f.history],
      notes: [...f.notes],
    });
  }
  const state = (e: HubEntity): EntityState => {
    const s = states.get(e.key);
    if (!s) throw new Error(`No mock state for ${e.key}`);
    return s;
  };

  const ruleStates = (e: HubEntity): HubMilestoneRuleState[] => {
    const s = state(e);
    return rulesFor(e.kind).map((rule) => {
      const metric = s.fixture.metrics[rule.key] ?? { current: null, fired: [] };
      const st = milestoneRuleState(rule, null, metric.current, metric.fired);
      const ov = s.overrides[rule.key];
      // A manual post from the hub announces the CURRENT figure; the auto poster (phase 3)
      // hydrates with the threshold it fired at.
      const value = st.current ?? st.firedAt ?? 0;
      const variables = hydrateMilestoneVariables(rule.key, {
        entityName: e.name,
        podcastName: e.podcast?.name,
        speakerName: e.speaker?.name,
        speakerHandle: e.speaker?.xHandle ?? null,
        href: e.href,
        value,
        extras: { top3: "1. Richard Heart, 2. Lily Tang Williams, 3. Michael Saylor", showsCount: String(metric.current ?? ""), nominationsCount: String(metric.current ?? "") },
      });
      return {
        ruleKey: rule.key,
        label: rule.label,
        description: rule.description,
        ladder: st.ladder,
        current: st.current,
        firedAt: st.firedAt,
        firedOn: st.firedAt !== null ? metric.firedOn ?? null : null,
        nextAt: st.nextAt,
        muted: ov?.muted ?? false,
        template: DEFAULT_MILESTONE_TEMPLATES[rule.key],
        override: ov?.override ?? null,
        variables,
      };
    });
  };

  return {
    sourceLabel: `Mock data (snapshot ${FIXTURE_SNAPSHOT_DATE})`,

    async overview(e) {
      await tick();
      const s = state(e);
      const rules = ruleStates(e);
      const next = rules.map((r) => (r.nextAt !== null && r.current !== null ? { ruleKey: r.ruleKey, label: r.label, at: r.nextAt, current: r.current } : null)).find(Boolean) ?? null;
      const last = [...s.history].sort((a, b) => b.postedAt.localeCompare(a.postedAt))[0];
      const overview: HubOverview = {
        stats: s.fixture.overviewStats.map((st) => {
          if (st.id === "next") return { ...st, value: next ? `${next.label} at ${next.at.toLocaleString()} (now ${next.current.toLocaleString()})` : null };
          if (st.id === "lastPost") return { ...st, value: last ? (MILESTONE_RULES.find((r) => r.key === last.ruleKey)?.label ?? "Composer") : null };
          return st;
        }),
        nextMilestone: next,
        lastPost: last ? { ruleKey: last.ruleKey, label: MILESTONE_RULES.find((r) => r.key === last.ruleKey)?.label ?? "Composer", postedAt: last.postedAt, status: last.status } : null,
      };
      return overview;
    },

    async seeding(e) { await tick(); return state(e).fixture.seeding; },

    async cards(e) { await tick(); return state(e).gallery; },

    async saveUpload(e, slot, file) {
      await tick();
      const url = typeof URL !== "undefined" && typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : `blob:mock/${file.name}`;
      const g = state(e).gallery;
      const u = g.uploads.find((x) => x.slot === slot);
      if (u) u.imageUrl = url;
    },

    async removeUpload(e, slot) {
      await tick();
      const g = state(e).gallery;
      const u = g.uploads.find((x) => x.slot === slot);
      if (u) { u.imageUrl = null; u.carouselPosition = null; }
    },

    async saveCarousel(e, slots) {
      await tick();
      const g = state(e).gallery;
      for (const u of g.uploads) u.carouselPosition = slots.includes(u.slot) ? slots.indexOf(u.slot) + 1 : null;
    },

    async saveShareOverrides(e, overrides, persist) {
      await tick();
      if (persist) state(e).gallery.overrides = { ...overrides };
    },

    async milestones(e) {
      await tick();
      const s = state(e);
      return {
        config: { enabled: false, testMode: true },
        rules: ruleStates(e),
        history: [...s.history].sort((a, b) => b.postedAt.localeCompare(a.postedAt)),
      };
    },

    async saveMilestoneOverride(e, ruleKey, patch) {
      await tick();
      const s = state(e);
      const prev = s.overrides[ruleKey] ?? { override: null, muted: false };
      s.overrides[ruleKey] = { override: patch.override === undefined ? prev.override : patch.override, muted: patch.muted ?? prev.muted };
    },

    async post(e, input) {
      await tick();
      const s = state(e);
      const post: HubPost = {
        id: nextId("mock-post"),
        ruleKey: input.ruleKey,
        content: input.text,
        postedAt: new Date().toISOString(),
        status: input.test ? "test_mode" : "mock",
        tweetUrl: null,
        isTest: input.test,
        source: "manual",
        postedBy: opts.adminEmail,
      };
      s.history.unshift(post);
      return { post, message: input.test ? "Recorded as a test. Nothing was posted." : "Mock: recorded in the hub, nothing was posted." };
    },

    async notes(e) { await tick(); return [...state(e).notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },

    async addNote(e, body) {
      await tick();
      const note: HubNote = { id: nextId("mock-note"), body, authorEmail: opts.adminEmail, createdAt: new Date().toISOString() };
      state(e).notes.unshift(note);
      return note;
    },

    tools(e) {
      const tools = toolsFor(e.kind);
      return { tools, open: (id) => { const t = tools.find((x) => x.id === id); announce(`Opens ${t?.label ?? id} on the live page.`); } };
    },
  };
}
```

- [ ] **Step 6: Append `adminHubKeys` to `lib/queryKeys.ts`** (after `nominationRecommendationKeys`)

```ts
export const adminHubKeys = {
  all: ["adminHub"] as const,
  overview: (key: string) => ["adminHub", key, "overview"] as const,
  seeding: (key: string) => ["adminHub", key, "seeding"] as const,
  cards: (key: string) => ["adminHub", key, "cards"] as const,
  milestones: (key: string) => ["adminHub", key, "milestones"] as const,
  notes: (key: string) => ["adminHub", key, "notes"] as const,
  entity: (key: string) => ["adminHub", key] as const,
} as const;
```

- [ ] **Step 7: Run test to verify it passes**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx jest components/admin/hub/__tests__/mock.test.ts`
Expected: PASS, 6 tests. If `File` is undefined in jsdom, add at the top of the test: `import { Blob } from "buffer";` is NOT needed under jsdom 20+; jest.setup already provides a DOM. If it still fails, construct with `new File([new Blob(["x"])], "c.jpg")`.

- [ ] **Step 8: Checkpoint** (`git add components/admin/hub lib/queryKeys.ts`; report)

---

### Task 4: Data-source context and URL-backed hub state

**Files:**
- Create: `components/admin/hub/HubDataSourceContext.tsx`, `components/admin/hub/useAdminHub.ts`
- Test: `components/admin/hub/__tests__/useAdminHub.test.tsx`

**Interfaces:**
- Produces: `HubDataSourceProvider({ source, entity, children })`, `useHubData(): { source: HubDataSource; entity: HubEntity }`, `useAdminHub(): { open, section, openHub(section?), closeHub(), setSection(id) }`.

- [ ] **Step 1: Write the failing test**

```tsx
// components/admin/hub/__tests__/useAdminHub.test.tsx
import React from "react";
import { renderHook, act } from "@testing-library/react";
import { useAdminHub } from "@/components/admin/hub/useAdminHub";

const replace = jest.fn();
let query: Record<string, string> = {};
jest.mock("next/router", () => ({
  useRouter: () => ({ query, pathname: "/podcasts/x", replace, isReady: true }),
}));

describe("useAdminHub", () => {
  beforeEach(() => { replace.mockClear(); query = {}; });

  it("is closed by default and opens on the overview section", () => {
    const { result } = renderHook(() => useAdminHub());
    expect(result.current.open).toBe(false);
    act(() => result.current.openHub());
    expect(replace).toHaveBeenCalledWith({ pathname: "/podcasts/x", query: { hub: "overview" } }, undefined, { shallow: true });
  });

  it("reads ?hub= as open on that section", () => {
    query = { hub: "notes", f: "shape" };
    const { result } = renderHook(() => useAdminHub());
    expect(result.current.open).toBe(true);
    expect(result.current.section).toBe("notes");
  });

  it("closing removes only the hub key", () => {
    query = { hub: "notes", f: "shape" };
    const { result } = renderHook(() => useAdminHub());
    act(() => result.current.closeHub());
    expect(replace).toHaveBeenCalledWith({ pathname: "/podcasts/x", query: { f: "shape" } }, undefined, { shallow: true });
  });

  it("switching section rewrites the key", () => {
    query = { hub: "overview" };
    const { result } = renderHook(() => useAdminHub());
    act(() => result.current.setSection("share"));
    expect(replace).toHaveBeenCalledWith({ pathname: "/podcasts/x", query: { hub: "share" } }, undefined, { shallow: true });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx jest components/admin/hub/__tests__/useAdminHub.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Write the context**

```tsx
// components/admin/hub/HubDataSourceContext.tsx
"use client";
import React, { createContext, useContext, useMemo } from "react";
import type { HubDataSource, HubEntity } from "./types";

interface Ctx { source: HubDataSource; entity: HubEntity }
const HubDataContext = createContext<Ctx | null>(null);

export function HubDataSourceProvider({ source, entity, children }: Ctx & { children: React.ReactNode }) {
  const value = useMemo(() => ({ source, entity }), [source, entity]);
  return <HubDataContext.Provider value={value}>{children}</HubDataContext.Provider>;
}

export function useHubData(): Ctx {
  const ctx = useContext(HubDataContext);
  if (!ctx) throw new Error("useHubData must be used inside HubDataSourceProvider");
  return ctx;
}
```

- [ ] **Step 4: Write the hook**

```ts
// components/admin/hub/useAdminHub.ts
"use client";
import { useCallback } from "react";
import { useRouter } from "next/router";
import { sectionFromQuery, withHubSection } from "./logic";
import type { HubSectionId } from "./types";

/**
 * Open/section state lives in the URL (?hub=<section>) so a link lands on
 * the right section (spec D1). Shallow replace: no data refetch, no history
 * entry per click.
 */
export function useAdminHub() {
  const router = useRouter();
  const section = sectionFromQuery(router.query);
  const open = section !== null;

  const write = useCallback(
    (next: HubSectionId | null) => {
      void router.replace({ pathname: router.pathname, query: withHubSection(router.query, next) }, undefined, { shallow: true });
    },
    [router],
  );

  const openHub = useCallback((s: HubSectionId = "overview") => write(s), [write]);
  const closeHub = useCallback(() => write(null), [write]);
  const setSection = useCallback((s: HubSectionId) => write(s), [write]);

  return { open, section: section ?? "overview", openHub, closeHub, setSection };
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx jest components/admin/hub/__tests__/useAdminHub.test.tsx`
Expected: PASS, 4 tests.

- [ ] **Step 6: Checkpoint**

---

### Task 5: Hub stylesheet, entity mark and shell

**Files:**
- Create: `components/admin/hub/hub.module.css`, `components/admin/hub/HubEntityMark.tsx`, `components/admin/hub/HubShell.tsx`
- Test: `components/admin/hub/__tests__/HubShell.test.tsx`

**Interfaces:**
- Consumes: `HubEntity`, `HubSectionId`, `HUB_SECTION_IDS`, `HUB_COPY`.
- Produces: `HubShell({ mode: "modal" | "inline", open, onClose, entity, sourceLabel, section, onSectionChange, children })`, `HubEntityMark({ entity })`, and the CSS classes below (referenced by every section as `h.<name>`).

- [ ] **Step 1: Write the failing test**

```tsx
// components/admin/hub/__tests__/HubShell.test.tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { HubShell } from "@/components/admin/hub/HubShell";
import { fixtureFor } from "@/components/admin/hub/data/fixtures";

const entity = fixtureFor("nomination").entity;

describe("HubShell", () => {
  it("modal mode renders the entity, the six rail items and the source label", () => {
    render(
      <HubShell mode="modal" open onClose={() => {}} entity={entity} sourceLabel="Mock data (snapshot 2026-08-17)" section="overview" onSectionChange={() => {}}>
        <p>body</p>
      </HubShell>,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Michael Saylor on The Joe Rogan Experience")).toBeInTheDocument();
    expect(screen.getByText(/Mock data/)).toBeInTheDocument();
    const rail = screen.getByRole("tablist", { name: "Admin Hub sections" });
    expect(rail.querySelectorAll("[role=tab]").length).toBe(6);
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("body")).toBeInTheDocument();
  });

  it("clicking a rail item and the close button call back", () => {
    const onSectionChange = jest.fn();
    const onClose = jest.fn();
    render(
      <HubShell mode="modal" open onClose={onClose} entity={entity} sourceLabel={null} section="overview" onSectionChange={onSectionChange}>
        <p>body</p>
      </HubShell>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Notes" }));
    expect(onSectionChange).toHaveBeenCalledWith("notes");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("inline mode renders no dialog and no close button", () => {
    render(
      <HubShell mode="inline" open onClose={() => {}} entity={entity} sourceLabel={null} section="share" onSectionChange={() => {}}>
        <p>body</p>
      </HubShell>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Share Cards" })).toHaveAttribute("aria-selected", "true");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest components/admin/hub/__tests__/HubShell.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Write hub.module.css**

```css
/*
 * Admin Hub (spec §12). Reads ONLY delphi tokens from explore.module.css's
 * `.root`, which the shell puts on the panel; this file adds the shapes a
 * browse page does not have (overlay, rail, stat cells, gallery tiles, rows).
 * `.btnSm.btnSm` is doubled deliberately: it must out-rank explore's `.btn`
 * padding at equal specificity regardless of stylesheet order (g129).
 */

.overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: var(--overlay, rgba(37, 22, 51, 0.34));
  backdrop-filter: blur(2px);
}

.panel {
  position: fixed;
  inset: 0;
  z-index: 101;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  background: var(--paper);
  color: var(--ink);
  outline: none;
}

.inlineFrame {
  position: relative;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  min-height: 720px;
  border-radius: 16px;
  background: var(--paper);
  color: var(--ink);
  box-shadow: 0 0 0 1px var(--hairline);
  overflow: hidden;
}

/* header */
.head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 22px;
  border-bottom: 1px solid var(--hairline);
  background: var(--raised);
}
.headMark { display: flex; align-items: center; flex: 0 0 auto; }
.headMark > span { width: 44px; height: 44px; }
.headPair { display: flex; align-items: center; gap: 6px; }
.headText { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 3px; }
.headTitle {
  font-family: var(--serif);
  font-weight: 550;
  font-size: 20px;
  line-height: 1.15;
  letter-spacing: -0.01em;
  color: var(--ink);
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.headMeta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: var(--body-c);
  box-shadow: inset 0 0 0 1px var(--hairline);
  white-space: nowrap;
}
.chipAccent { color: var(--accent-strong); background: color-mix(in srgb, var(--accent) 12%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent); }
.chipOk { color: var(--ok); background: var(--ok-wash); box-shadow: inset 0 0 0 1px var(--ok-line); }
.chipWarn { color: #8a5a00; background: rgba(255, 204, 95, 0.18); box-shadow: inset 0 0 0 1px rgba(148, 120, 69, 0.4); }
.chipDanger { color: var(--danger); background: rgba(179, 38, 30, 0.08); box-shadow: inset 0 0 0 1px rgba(179, 38, 30, 0.35); }
.headActions { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
.iconBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  color: var(--ink-muted);
  box-shadow: inset 0 0 0 1px var(--hairline);
  background: transparent;
  cursor: pointer;
}
.iconBtn:hover { background: var(--wash); color: var(--ink); }

/* body = rail + main */
.body {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  min-height: 0;
}
.rail {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 16px 12px;
  border-right: 1px solid var(--hairline);
  background: var(--raised-soft);
  overflow-y: auto;
}
.railBtn {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  font-family: var(--sans);
  font-size: 14px;
  font-weight: 550;
  color: var(--body-c);
  text-align: left;
  cursor: pointer;
  background: transparent;
}
.railBtn:hover { background: var(--wash); color: var(--ink); }
.railBtnOn { background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent-strong); }
.main {
  min-width: 0;
  overflow-y: auto;
  padding: 26px 30px 48px;
}
.mainInner { max-width: 1180px; margin: 0 auto; display: flex; flex-direction: column; gap: 34px; }

@media (max-width: 900px) {
  .body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .rail {
    flex-direction: row;
    gap: 6px;
    padding: 10px 12px;
    border-right: 0;
    border-bottom: 1px solid var(--hairline);
    overflow-x: auto;
    overflow-y: hidden;
  }
  .railBtn { flex: 0 0 auto; padding: 8px 12px; border-radius: 999px; font-size: 13px; }
  .main { padding: 18px 16px 40px; }
  .headTitle { font-size: 17px; }
}

/* section chrome */
.section { display: flex; flex-direction: column; gap: 14px; }
.sectionHint { margin: 0; font-size: 13.5px; color: var(--ink-muted); }
.actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.btnSm.btnSm { padding: 8px 14px; font-size: 13px; border-radius: 10px; }
.btnDanger.btnDanger { color: var(--danger); }
.notice {
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 13.5px;
  color: var(--ink);
  background: var(--surface);
  box-shadow: inset 0 0 0 1px var(--hairline);
}
.noticeWarn { background: rgba(255, 204, 95, 0.14); box-shadow: inset 0 0 0 1px rgba(148, 120, 69, 0.35); }

/* stat rail */
.stats {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;
}
@media (max-width: 1100px) { .stats { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 560px) { .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.statCell {
  padding: 14px 14px 12px;
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 0 0 1px var(--hairline);
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.statValue {
  font-family: var(--serif);
  font-weight: 550;
  font-size: 22px;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.statValueUnknown { color: var(--ink-muted); font-size: 16px; }
.statLabel { font-size: 12.5px; color: var(--ink-muted); }

/* generic rows and lists */
.list { display: flex; flex-direction: column; gap: 10px; }
.row {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 14px 16px;
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 0 0 1px var(--hairline);
}
.rowBody { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.rowTitle { font-weight: 600; font-size: 15px; color: var(--ink); margin: 0; }
.rowMeta { font-size: 12.5px; color: var(--ink-muted); }
.rowText { font-size: 14px; line-height: 1.5; color: var(--ink); margin: 0; white-space: pre-line; }
.mono { font-variant-numeric: tabular-nums; }

/* fields */
.field {
  width: 100%;
  padding: 10px 12px;
  border-radius: 10px;
  font-family: var(--sans);
  font-size: 14px;
  color: var(--ink);
  background: var(--field);
  box-shadow: inset 0 0 0 1px var(--hairline);
  outline: none;
}
.field:focus { box-shadow: inset 0 0 0 1px var(--accent), 0 0 0 3px var(--accent-glow); }
.textarea { composes: field; min-height: 96px; resize: vertical; line-height: 1.5; }
.fieldLabel { font-size: 12.5px; font-weight: 600; color: var(--ink-muted); }
.fieldGroup { display: flex; flex-direction: column; gap: 6px; }
.fieldGrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
@media (max-width: 800px) { .fieldGrid { grid-template-columns: minmax(0, 1fr); } }
.checkbox { display: inline-flex; align-items: center; gap: 8px; font-size: 13.5px; color: var(--ink); }
.counter { font-size: 12.5px; color: var(--ink-muted); font-variant-numeric: tabular-nums; }
.counterOver { color: var(--danger); font-weight: 600; }

/* card gallery */
.gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 14px;
}
.tile {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 0 0 1px var(--hairline);
}
.tileArt {
  position: relative;
  aspect-ratio: 1200 / 630;
  border-radius: 10px;
  overflow: hidden;
  background: var(--placeholder);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-muted);
  font-size: 12.5px;
}
.tileArt img { width: 100%; height: 100%; object-fit: cover; display: block; }
.tileHead { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tileName { font-size: 13.5px; font-weight: 600; color: var(--ink); }
.tileActions { display: flex; flex-wrap: wrap; gap: 6px; }
.linkBtn {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--accent-strong);
  padding: 4px 8px;
  border-radius: 8px;
  cursor: pointer;
  background: transparent;
}
.linkBtn:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
.linkBtn:disabled { color: var(--ink-muted); cursor: default; background: transparent; }

/* preview overlay for a large card */
.previewBackdrop {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: rgba(20, 10, 35, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.previewImg { max-width: min(1200px, 100%); max-height: 100%; border-radius: 12px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.4); }

/* tools */
.toolGroup { display: flex; flex-direction: column; gap: 10px; }
.toolGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px; }
.toolBtn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--surface);
  box-shadow: 0 0 0 1px var(--hairline);
  text-align: left;
  cursor: pointer;
}
.toolBtn:hover { box-shadow: 0 0 0 1px var(--hairline-strong); background: var(--raised); }
.toolLabel { font-weight: 600; font-size: 14px; color: var(--ink); }
.toolDesc { font-size: 12.5px; color: var(--ink-muted); }

/* composer preview */
.postPreview {
  padding: 16px 18px;
  border-radius: 14px;
  background: var(--raised);
  box-shadow: 0 0 0 1px var(--hairline);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.postAuthor { font-weight: 700; font-size: 14px; }
.postHandle { color: var(--ink-muted); font-weight: 500; margin-left: 6px; }
.postText { font-size: 15px; line-height: 1.45; white-space: pre-wrap; margin: 0; }
.postCard { border-radius: 12px; overflow: hidden; box-shadow: 0 0 0 1px var(--hairline); }
.postCard img { width: 100%; display: block; }

.srOnly {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
```

- [ ] **Step 4: Write HubEntityMark.tsx**

```tsx
// components/admin/hub/HubEntityMark.tsx
import React from "react";
import { PersonMark, ShowMark } from "@/components/explore-delphi/Marks";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import type { HubEntity } from "./types";
import h from "./hub.module.css";

/** Marks are sized by the ancestor: `.headMark > span` (f42's pattern). A person is
 *  never given the podcast placeholder (g66), so a missing image resolves to null. */
function proxied(url: string | null | undefined): string | null {
  return url ? getProxiedImageUrl(url) : null;
}

export function HubEntityMark({ entity }: { entity: HubEntity }) {
  if (entity.kind === "podcast" && entity.podcast) {
    return <span className={h.headMark}><ShowMark name={entity.podcast.name} image={proxied(entity.podcast.imageUrl)} /></span>;
  }
  if (entity.kind === "speaker" && entity.speaker) {
    return <span className={h.headMark}><PersonMark name={entity.speaker.name} image={proxied(entity.speaker.imageUrl)} /></span>;
  }
  return (
    <span className={`${h.headMark} ${h.headPair}`}>
      {entity.speaker && <PersonMark name={entity.speaker.name} image={proxied(entity.speaker.imageUrl)} />}
      {entity.podcast && <ShowMark name={entity.podcast.name} image={proxied(entity.podcast.imageUrl)} />}
    </span>
  );
}
```

- [ ] **Step 5: Write HubShell.tsx**

```tsx
// components/admin/hub/HubShell.tsx
"use client";
import React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X, ExternalLink } from "lucide-react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "./hub.module.css";
import { HUB_COPY } from "./copy";
import { HUB_SECTION_IDS, type HubEntity, type HubSectionId } from "./types";
import { HubEntityMark } from "./HubEntityMark";

export interface HubShellProps {
  mode: "modal" | "inline";
  open: boolean;
  onClose: () => void;
  entity: HubEntity;
  sourceLabel: string | null;
  section: HubSectionId;
  onSectionChange: (s: HubSectionId) => void;
  children: React.ReactNode;
}

const KIND_LABEL: Record<HubEntity["kind"], string> = { podcast: "Podcast", speaker: "Speaker", nomination: "Nomination" };

function Frame({ mode, entity, sourceLabel, section, onSectionChange, children }: Omit<HubShellProps, "open" | "onClose">) {
  return (
    <>
      <header className={h.head}>
        <HubEntityMark entity={entity} />
        <div className={h.headText}>
          <h2 className={h.headTitle}>{entity.name}</h2>
          <div className={h.headMeta}>
            <span className={`${h.chip} ${h.chipAccent}`}>{KIND_LABEL[entity.kind]}</span>
            {sourceLabel && <span className={`${h.chip} ${h.chipWarn}`}>{sourceLabel}</span>}
            <a className={h.linkBtn} href={entity.href} target="_blank" rel="noreferrer">
              {HUB_COPY.openPage} <ExternalLink size={12} aria-hidden />
            </a>
          </div>
        </div>
        <div className={h.headActions}>
          {mode === "modal" && (
            {/* Radix routes this click through onOpenChange(false) -> onClose; no second handler. */}
            <Dialog.Close asChild>
              <button type="button" className={h.iconBtn} aria-label={HUB_COPY.close}>
                <X size={18} aria-hidden />
              </button>
            </Dialog.Close>
          )}
        </div>
      </header>
      <div className={h.body}>
        <nav className={h.rail} role="tablist" aria-label="Admin Hub sections" aria-orientation="vertical">
          {HUB_SECTION_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={section === id}
              aria-controls={`hub-panel-${id}`}
              className={`${h.railBtn} ${section === id ? h.railBtnOn : ""}`}
              onClick={() => onSectionChange(id)}
            >
              {HUB_COPY.sections[id]}
            </button>
          ))}
        </nav>
        <div className={h.main}>
          <div className={h.mainInner} id={`hub-panel-${section}`} role="tabpanel">
            {children}
          </div>
        </div>
      </div>
    </>
  );
}

/**
 * The hub's chrome. `modal` = Radix Dialog, full-screen, portalled to body,
 * wearing explore-delphi's `.root` so every token resolves outside the page's
 * own root (g106). `inline` = the same frame inside the /admin Hub tab.
 */
export function HubShell(props: HubShellProps) {
  const { mode, open, onClose, entity } = props;
  if (mode === "inline") {
    return (
      <div className={`${e.root} ${h.inlineFrame}`} data-admin-hub>
        <Frame {...props} />
      </div>
    );
  }
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={h.overlay} />
        <Dialog.Content className={`${e.root} ${h.panel}`} data-admin-hub aria-describedby={undefined}>
          <Dialog.Title className={h.srOnly}>{HUB_COPY.title}: {entity.name}</Dialog.Title>
          <Frame {...props} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
```

- [ ] **Step 6: Run to verify it passes**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx jest components/admin/hub/__tests__/HubShell.test.tsx`
Expected: PASS, 3 tests. (Radix Dialog renders through a portal into `document.body`; RTL's `screen` sees it. If jsdom complains about `ResizeObserver`, add `global.ResizeObserver = class { observe(){} unobserve(){} disconnect(){} } as never;` at the top of the test.)

- [ ] **Step 7: Checkpoint**

---

### Task 6: Query hooks, draft context, test helper, Overview section

**Files:**
- Create: `components/admin/hub/useHubQueries.ts`, `components/admin/hub/HubDraftContext.tsx`, `components/admin/hub/__tests__/testUtils.tsx`, `components/admin/hub/sections/OverviewSection.tsx`
- Test: `components/admin/hub/__tests__/OverviewSection.test.tsx`

**Interfaces:**
- Consumes: `useHubData` (Task 4), `adminHubKeys` (Task 3), `HUB_COPY`.
- Produces: `useHubOverview()`, `useHubSeeding()`, `useHubCards()`, `useHubMilestones()`, `useHubNotes()`, `useInvalidateHub()`; `HubDraftProvider`, `useHubDraft(): { card: { url: string; label: string } | null; attachCard(url,label); clearCard() }`; `renderWithHub(ui, opts)` for tests; `OverviewSection()`.

- [ ] **Step 1: Write the test helper**

```tsx
// components/admin/hub/__tests__/testUtils.tsx
import React from "react";
import { render, type RenderOptions } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HubDataSourceProvider } from "@/components/admin/hub/HubDataSourceContext";
import { HubDraftProvider } from "@/components/admin/hub/HubDraftContext";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";
import type { HubDataSource, HubEntityKind } from "@/components/admin/hub/types";

export function renderWithHub(
  ui: React.ReactElement,
  opts: { kind?: HubEntityKind; announce?: (m: string) => void; source?: HubDataSource } & RenderOptions = {},
) {
  const { kind = "nomination", announce, source, ...rest } = opts;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const src = source ?? createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz", announce });
  const entity = fixtureFor(kind).entity;
  const utils = render(
    <QueryClientProvider client={client}>
      <HubDataSourceProvider source={src} entity={entity}>
        <HubDraftProvider>{ui}</HubDraftProvider>
      </HubDataSourceProvider>
    </QueryClientProvider>,
    rest,
  );
  return { ...utils, source: src, entity, client };
}
```

- [ ] **Step 2: Write the failing Overview test**

```tsx
// components/admin/hub/__tests__/OverviewSection.test.tsx
import React from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { OverviewSection } from "@/components/admin/hub/sections/OverviewSection";

describe("OverviewSection", () => {
  it("renders six momentum cells, real numbers with units, and the next milestone", async () => {
    renderWithHub(<OverviewSection />, { kind: "nomination" });
    await screen.findByText("Momentum");
    const cells = await screen.findAllByTestId("hub-stat");
    expect(cells.length).toBe(6);
    expect(screen.getByText("333")).toBeInTheDocument();
    expect(screen.getByText(/Votes at 500/)).toBeInTheDocument();
  });

  it("a count the read did not supply renders as unknown, never 0", async () => {
    renderWithHub(<OverviewSection />, { kind: "speaker" });
    const cells = await screen.findAllByTestId("hub-stat");
    // speaker fixture has no posts yet -> last post is unknown
    const last = cells.find((c) => c.textContent?.includes("Last post"))!;
    expect(last.textContent).toMatch(/unknown/);
    expect(last.textContent).not.toMatch(/\b0\b/);
  });

  it("shows seeded and not-seeded chips and the Seed button announces", async () => {
    const announce = jest.fn();
    renderWithHub(<OverviewSection />, { kind: "podcast", announce });
    await screen.findByText("Seeding");
    expect(screen.getAllByText("Seeded").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Not seeded").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Seed with AI" }));
    await waitFor(() => expect(announce).toHaveBeenCalledWith("Opens Seed with AI on the live page."));
  });
});
```

- [ ] **Step 3: Run to verify it fails**

Run: `npx jest components/admin/hub/__tests__/OverviewSection.test.tsx`
Expected: FAIL, modules not found.

- [ ] **Step 4: Write useHubQueries.ts**

```ts
// components/admin/hub/useHubQueries.ts
"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminHubKeys } from "@/lib/queryKeys";
import { useHubData } from "./HubDataSourceContext";

const STALE = 30_000;

export function useHubOverview() {
  const { source, entity } = useHubData();
  return useQuery({ queryKey: adminHubKeys.overview(entity.key), queryFn: () => source.overview(entity), staleTime: STALE });
}
export function useHubSeeding() {
  const { source, entity } = useHubData();
  return useQuery({ queryKey: adminHubKeys.seeding(entity.key), queryFn: () => source.seeding(entity), staleTime: STALE });
}
export function useHubCards() {
  const { source, entity } = useHubData();
  return useQuery({ queryKey: adminHubKeys.cards(entity.key), queryFn: () => source.cards(entity), staleTime: STALE });
}
export function useHubMilestones() {
  const { source, entity } = useHubData();
  return useQuery({ queryKey: adminHubKeys.milestones(entity.key), queryFn: () => source.milestones(entity), staleTime: STALE });
}
export function useHubNotes() {
  const { source, entity } = useHubData();
  return useQuery({ queryKey: adminHubKeys.notes(entity.key), queryFn: () => source.notes(entity), staleTime: STALE });
}
/** Invalidate everything the hub cached for this entity (mutations call this in onSettled). */
export function useInvalidateHub() {
  const qc = useQueryClient();
  const { entity } = useHubData();
  return () => qc.invalidateQueries({ queryKey: adminHubKeys.entity(entity.key) });
}
```

- [ ] **Step 5: Write HubDraftContext.tsx**

```tsx
// components/admin/hub/HubDraftContext.tsx
"use client";
import React, { createContext, useContext, useMemo, useState } from "react";

export interface HubDraftCard { url: string; label: string }
interface Ctx { card: HubDraftCard | null; attachCard: (url: string, label: string) => void; clearCard: () => void }
const HubDraftCtx = createContext<Ctx | null>(null);

/** Cross-section state: a card picked in Share Cards travels to the Composer. Owned by the modal. */
export function HubDraftProvider({ children }: { children: React.ReactNode }) {
  const [card, setCard] = useState<HubDraftCard | null>(null);
  const value = useMemo<Ctx>(() => ({ card, attachCard: (url, label) => setCard({ url, label }), clearCard: () => setCard(null) }), [card]);
  return <HubDraftCtx.Provider value={value}>{children}</HubDraftCtx.Provider>;
}

export function useHubDraft(): Ctx {
  const ctx = useContext(HubDraftCtx);
  if (!ctx) throw new Error("useHubDraft must be used inside HubDraftProvider");
  return ctx;
}
```

- [ ] **Step 6: Write OverviewSection.tsx**

```tsx
// components/admin/hub/sections/OverviewSection.tsx
"use client";
import React from "react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import { useHubOverview, useHubSeeding } from "../useHubQueries";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";
import type { HubStat } from "../types";

function StatCell({ stat }: { stat: HubStat }) {
  const unknown = stat.value === null;
  const shown = unknown ? HUB_COPY.unknown : typeof stat.value === "number" ? stat.value.toLocaleString("en-US") : stat.value;
  return (
    <div className={h.statCell} data-testid="hub-stat">
      <span className={`${h.statValue} ${unknown ? h.statValueUnknown : ""}`} title={typeof shown === "string" ? shown : undefined}>{shown}</span>
      <span className={h.statLabel}>{stat.label}</span>
    </div>
  );
}

export function OverviewSection() {
  const { source, entity } = useHubData();
  const overview = useHubOverview();
  const seeding = useHubSeeding();
  const tools = source.tools(entity);
  const canSeed = tools.tools.some((t) => t.id === "seed");
  const canManage = tools.tools.some((t) => t.id === "manage");

  return (
    <>
      <section className={h.section} aria-labelledby="hub-momentum-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-momentum-title" className={e.sectionTitle}>{HUB_COPY.overview.snapshotTitle}</h3>
        </div>
        {overview.data ? (
          <div className={h.stats}>{overview.data.stats.map((s) => <StatCell key={s.id} stat={s} />)}</div>
        ) : (
          <div className={h.stats}>{Array.from({ length: 6 }, (_, i) => <div key={i} className={h.statCell} aria-hidden />)}</div>
        )}
        {overview.data?.lastPost && (
          <p className={h.sectionHint}>
            {HUB_COPY.overview.lastPost}: {overview.data.lastPost.label}, <TimeAgoDisplay timestamp={overview.data.lastPost.postedAt} />
          </p>
        )}
      </section>

      <section className={h.section} aria-labelledby="hub-seeding-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-seeding-title" className={e.sectionTitle}>{HUB_COPY.overview.seedingTitle}</h3>
          <div className={h.actions}>
            {canSeed && (
              <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} onClick={() => tools.open("seed")}>{HUB_COPY.overview.seedButton}</button>
            )}
            {canManage && (
              <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} onClick={() => tools.open("manage")}>{HUB_COPY.overview.manageButton}</button>
            )}
          </div>
        </div>
        {seeding.data && (
          <>
            <div className={h.actions}>
              {seeding.data.sections.map((s) => (
                <span key={s.id} className={`${h.chip} ${s.seeded ? h.chipOk : ""}`}>
                  {s.label}: {s.seeded ? HUB_COPY.overview.seedingSeeded : HUB_COPY.overview.seedingNotSeeded}
                </span>
              ))}
            </div>
            <p className={h.sectionHint}>
              {seeding.data.lastSeededAt ? (
                <>{HUB_COPY.overview.seedingLast}: <TimeAgoDisplay timestamp={seeding.data.lastSeededAt} /></>
              ) : (
                HUB_COPY.overview.seedingNever
              )}
            </p>
          </>
        )}
      </section>
    </>
  );
}
```

- [ ] **Step 7: Run to verify it passes**

Run: `npx jest components/admin/hub/__tests__/OverviewSection.test.tsx`
Expected: PASS, 3 tests.

- [ ] **Step 8: Checkpoint**

---

### Task 7: Share Cards section (auto renders, uploads, campaign cards, overrides)

**Files:**
- Create: `components/admin/hub/sections/AutoCard.tsx`, `components/admin/hub/sections/ShareCardsSection.tsx`
- Test: `components/admin/hub/__tests__/ShareCardsSection.test.tsx`

**Interfaces:**
- Consumes: `useHubCards`, `useInvalidateHub`, `useHubDraft`, `applyShareOverrides`, `renderShareTemplate` + `exportToBlob` from `@/lib/canvas-share`.
- Produces: `ShareCardsSection({ onGoToSection })`, `AutoCard({ card, data, onReady? })`.

- [ ] **Step 1: Write the failing test**

```tsx
// components/admin/hub/__tests__/ShareCardsSection.test.tsx
import React from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { ShareCardsSection } from "@/components/admin/hub/sections/ShareCardsSection";

// jsdom has no canvas: the renderer is mocked and asserted on its inputs.
const renderShareTemplate = jest.fn(async () => {});
const exportToBlob = jest.fn(async () => new Blob(["png"], { type: "image/png" }));
jest.mock("@/lib/canvas-share", () => ({
  renderShareTemplate: (...a: unknown[]) => renderShareTemplate(...a),
  exportToBlob: (...a: unknown[]) => exportToBlob(...a),
}));
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));

beforeAll(() => {
  Object.defineProperty(URL, "createObjectURL", { value: jest.fn(() => "blob:mock"), writable: true });
  Object.defineProperty(URL, "revokeObjectURL", { value: jest.fn(), writable: true });
});
beforeEach(() => { renderShareTemplate.mockClear(); });

describe("ShareCardsSection", () => {
  it("renders the three groups and one auto card per tone for a nomination", async () => {
    renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination" });
    await screen.findByText("Auto cards");
    expect(screen.getByText("Custom uploads")).toBeInTheDocument();
    expect(screen.getByText("Campaign cards")).toBeInTheDocument();
    await waitFor(() => expect(renderShareTemplate).toHaveBeenCalledTimes(5));
    expect(renderShareTemplate.mock.calls.map((c) => c[1])).toEqual(["default", "casual", "thoughtful", "rally", "hype"]);
    expect(screen.getAllByTestId("hub-upload-slot").length).toBe(9);
  });

  it("applying an override re-renders the auto cards with the override image", async () => {
    renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast" });
    await waitFor(() => expect(renderShareTemplate).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText("Podcast art URL"), { target: { value: "https://example.com/art.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(renderShareTemplate).toHaveBeenCalledTimes(2));
    const data = renderShareTemplate.mock.calls[1][2] as { podcastImageUrl?: string };
    expect(data.podcastImageUrl).toBe("https://example.com/art.jpg");
  });

  it("podcast and speaker pages state that uploads do not change the default share image yet", async () => {
    renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "speaker" });
    await screen.findByText(/do not change this page's default share image yet/);
  });

  it("Use in Composer attaches the card and jumps to the composer", async () => {
    const go = jest.fn();
    renderWithHub(<ShareCardsSection onGoToSection={go} />, { kind: "nomination" });
    const buttons = await screen.findAllByRole("button", { name: "Use in Composer" });
    fireEvent.click(buttons[buttons.length - 1]); // a campaign card (hosted URL)
    expect(go).toHaveBeenCalledWith("compose");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest components/admin/hub/__tests__/ShareCardsSection.test.tsx`
Expected: FAIL, modules not found.

- [ ] **Step 3: Write AutoCard.tsx**

```tsx
// components/admin/hub/sections/AutoCard.tsx
"use client";
import React, { useEffect, useState } from "react";
import { renderShareTemplate, exportToBlob } from "@/lib/canvas-share";
import type { CanvasShareData } from "@/lib/canvas-share/types";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import type { HubAutoCard } from "../types";

interface Props {
  card: HubAutoCard;
  data: CanvasShareData;
  /** Receives the object URL once rendered (Download / Use in Composer read it). */
  onReady?: (url: string | null) => void;
}

/**
 * Renders one canvas share card in the browser and shows it as an <img>. The
 * hub is the one place an admin sees every auto card for a page at once, so
 * this is a REAL render of the same code the share modals use, not a picture
 * of one. Re-renders when `data` changes (image overrides).
 */
export function AutoCard({ card, data, onReady }: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    setSrc(null);
    setFailed(false);
    (async () => {
      try {
        const canvas = document.createElement("canvas");
        await renderShareTemplate(canvas, card.toneId, data, card.templateId);
        const blob = await exportToBlob(canvas);
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
        onReady?.(url);
      } catch {
        if (!cancelled) { setFailed(true); onReady?.(null); }
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
    // onReady is a stable setter from the parent; data identity drives re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id, card.toneId, card.templateId, data]);

  return (
    <div className={h.tileArt} data-testid="hub-auto-card">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- object URL from a canvas render
        <img src={src} alt={`${card.label} card`} />
      ) : failed ? (
        <span>{HUB_COPY.unknown}</span>
      ) : (
        <span>{HUB_COPY.share.rendering}</span>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Write ShareCardsSection.tsx**

```tsx
// components/admin/hub/sections/ShareCardsSection.tsx
"use client";
import React, { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowUp, ArrowDown, Star } from "lucide-react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import { useHubCards, useInvalidateHub } from "../useHubQueries";
import { useHubDraft } from "../HubDraftContext";
import { applyShareOverrides } from "../logic";
import { AutoCard } from "./AutoCard";
import type { HubSectionId, HubShareOverrides, HubUploadSlot } from "../types";

interface Props { onGoToSection: (s: HubSectionId) => void }

function download(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}

async function copyLink(url: string) {
  await navigator.clipboard.writeText(url);
  toast.success(HUB_COPY.share.copied);
}

export function ShareCardsSection({ onGoToSection }: Props) {
  const { source, entity } = useHubData();
  const cards = useHubCards();
  const invalidate = useInvalidateHub();
  const draft = useHubDraft();

  // Per-render overrides (form) vs the persisted ones the read returned.
  const [form, setForm] = useState<HubShareOverrides>({});
  const [applied, setApplied] = useState<HubShareOverrides>({});
  const [persist, setPersist] = useState(false);
  const [preview, setPreview] = useState<{ url: string; label: string } | null>(null);
  const autoUrls = useRef<Record<string, string | null>>({});
  const fileInputs = useRef<Record<number, HTMLInputElement | null>>({});
  const [order, setOrder] = useState<number[] | null>(null);
  const [busySlot, setBusySlot] = useState<number | null>(null);

  const effective = useMemo(() => ({ ...(cards.data?.overrides ?? {}), ...applied }), [cards.data?.overrides, applied]);
  const canvasData = useMemo(() => (cards.data ? applyShareOverrides(cards.data.canvasData, effective) : null), [cards.data, effective]);

  const carouselOrder = useMemo(() => {
    if (order) return order;
    return (cards.data?.uploads ?? [])
      .filter((u) => u.imageUrl && u.carouselPosition !== null)
      .sort((a, b) => (a.carouselPosition ?? 0) - (b.carouselPosition ?? 0))
      .map((u) => u.slot);
  }, [cards.data?.uploads, order]);

  async function onApply() {
    setApplied(form);
    await source.saveShareOverrides(entity, form, persist);
    if (persist) { await invalidate(); toast.success(HUB_COPY.share.persisted); }
    else toast(HUB_COPY.share.applied);
  }

  async function onUpload(slot: number, file: File) {
    setBusySlot(slot);
    try {
      await source.saveUpload(entity, slot, file);
      await invalidate();
      toast.success(HUB_COPY.share.uploaded);
    } finally { setBusySlot(null); }
  }

  async function onRemove(slot: number) {
    setBusySlot(slot);
    try {
      await source.removeUpload(entity, slot);
      setOrder((o) => (o ? o.filter((s) => s !== slot) : o));
      await invalidate();
      toast.success(HUB_COPY.share.removed);
    } finally { setBusySlot(null); }
  }

  function toggleCarousel(slot: number) {
    setOrder((prev) => {
      const cur = prev ?? carouselOrder;
      return cur.includes(slot) ? cur.filter((s) => s !== slot) : [...cur, slot];
    });
  }
  function move(slot: number, dir: -1 | 1) {
    setOrder((prev) => {
      const cur = [...(prev ?? carouselOrder)];
      const i = cur.indexOf(slot);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= cur.length) return cur;
      [cur[i], cur[j]] = [cur[j], cur[i]];
      return cur;
    });
  }
  async function saveOrder() {
    await source.saveCarousel(entity, carouselOrder);
    setOrder(null);
    await invalidate();
    toast.success(HUB_COPY.share.orderSaved);
  }

  const uploadsHint = entity.kind === "nomination" ? HUB_COPY.share.uploadsHint : HUB_COPY.share.uploadsHintNoOg;

  if (!cards.data || !canvasData) return <p className={h.sectionHint}>{HUB_COPY.share.rendering}</p>;

  return (
    <>
      {/* Auto cards */}
      <section className={h.section} aria-labelledby="hub-auto-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-auto-title" className={e.sectionTitle}>{HUB_COPY.share.autoTitle}</h3>
        </div>
        <p className={h.sectionHint}>{HUB_COPY.share.autoHint}</p>
        <div className={h.gallery}>
          {cards.data.auto.map((card) => (
            <div key={card.id} className={h.tile}>
              <AutoCard card={card} data={canvasData} onReady={(u) => { autoUrls.current[card.id] = u; }} />
              <div className={h.tileHead}><span className={h.tileName}>{card.label}</span></div>
              <div className={h.tileActions}>
                <button type="button" className={h.linkBtn} onClick={() => { const u = autoUrls.current[card.id]; if (u) setPreview({ url: u, label: card.label }); }}>{HUB_COPY.share.preview}</button>
                <button type="button" className={h.linkBtn} onClick={() => { const u = autoUrls.current[card.id]; if (u) download(u, `${entity.kind}-${card.id}.png`); }}>{HUB_COPY.share.download}</button>
                <button type="button" className={h.linkBtn} onClick={() => { const u = autoUrls.current[card.id]; if (u) { draft.attachCard(u, card.label); onGoToSection("compose"); } }}>{HUB_COPY.share.useInComposer}</button>
              </div>
            </div>
          ))}
        </div>

        <div className={h.notice}>
          <strong>{HUB_COPY.share.overridesTitle}</strong>
          <div className={h.fieldGrid} style={{ marginTop: 10 }}>
            <label className={h.fieldGroup}>
              <span className={h.fieldLabel}>{HUB_COPY.share.speakerImage}</span>
              <input className={h.field} type="url" value={form.speakerImageUrl ?? ""} onChange={(ev) => setForm({ ...form, speakerImageUrl: ev.target.value })} placeholder="https://" aria-label={HUB_COPY.share.speakerImage} />
            </label>
            <label className={h.fieldGroup}>
              <span className={h.fieldLabel}>{HUB_COPY.share.podcastImage}</span>
              <input className={h.field} type="url" value={form.podcastImageUrl ?? ""} onChange={(ev) => setForm({ ...form, podcastImageUrl: ev.target.value })} placeholder="https://" aria-label={HUB_COPY.share.podcastImage} />
            </label>
            <label className={h.fieldGroup}>
              <span className={h.fieldLabel}>{HUB_COPY.share.backgroundImage}</span>
              <input className={h.field} type="url" value={form.backgroundUrl ?? ""} onChange={(ev) => setForm({ ...form, backgroundUrl: ev.target.value })} placeholder="https://" aria-label={HUB_COPY.share.backgroundImage} />
            </label>
          </div>
          <div className={h.actions} style={{ marginTop: 10 }}>
            <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} onClick={onApply}>{HUB_COPY.share.apply}</button>
            <label className={h.checkbox}>
              <input type="checkbox" checked={persist} onChange={(ev) => setPersist(ev.target.checked)} /> {HUB_COPY.share.persistLabel}
            </label>
          </div>
        </div>
      </section>

      {/* Custom uploads */}
      <section className={h.section} aria-labelledby="hub-uploads-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-uploads-title" className={e.sectionTitle}>{HUB_COPY.share.uploadsTitle}</h3>
          {order && <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} onClick={saveOrder}>{HUB_COPY.share.saveOrder}</button>}
        </div>
        <p className={h.sectionHint}>{uploadsHint}</p>
        <div className={h.gallery}>
          {cards.data.uploads.map((u: HubUploadSlot) => {
            const inCarousel = carouselOrder.includes(u.slot);
            const pos = carouselOrder.indexOf(u.slot);
            return (
              <div key={u.slot} className={h.tile} data-testid="hub-upload-slot">
                <div className={h.tileArt}>
                  {u.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- stored share image
                    <img src={u.imageUrl} alt={`Custom ${u.slot}`} />
                  ) : (
                    <span>{HUB_COPY.share.empty}</span>
                  )}
                </div>
                <div className={h.tileHead}>
                  <span className={h.tileName}>Custom {u.slot}</span>
                  {inCarousel && <span className={`${h.chip} ${h.chipAccent}`}>#{pos + 1}{pos === 0 && <Star size={11} aria-hidden />}</span>}
                </div>
                <div className={h.tileActions}>
                  <input ref={(n) => { fileInputs.current[u.slot] = n; }} type="file" accept="image/*" hidden onChange={(ev) => { const f = ev.target.files?.[0]; if (f) void onUpload(u.slot, f); ev.target.value = ""; }} />
                  <button type="button" className={h.linkBtn} disabled={busySlot === u.slot} onClick={() => fileInputs.current[u.slot]?.click()}>{u.imageUrl ? HUB_COPY.share.replace : HUB_COPY.share.upload}</button>
                  {u.imageUrl && (
                    <>
                      <button type="button" className={h.linkBtn} onClick={() => setPreview({ url: u.imageUrl!, label: `Custom ${u.slot}` })}>{HUB_COPY.share.preview}</button>
                      <button type="button" className={h.linkBtn} onClick={() => void copyLink(u.imageUrl!)}>{HUB_COPY.share.copyLink}</button>
                      <button type="button" className={h.linkBtn} onClick={() => { draft.attachCard(u.imageUrl!, `Custom ${u.slot}`); onGoToSection("compose"); }}>{HUB_COPY.share.useInComposer}</button>
                      <button type="button" className={h.linkBtn} onClick={() => toggleCarousel(u.slot)}>{inCarousel ? HUB_COPY.share.inCarousel : HUB_COPY.share.addToCarousel}</button>
                      {inCarousel && (
                        <>
                          <button type="button" className={h.iconBtn} aria-label="Move up" onClick={() => move(u.slot, -1)}><ArrowUp size={14} /></button>
                          <button type="button" className={h.iconBtn} aria-label="Move down" onClick={() => move(u.slot, 1)}><ArrowDown size={14} /></button>
                        </>
                      )}
                      <button type="button" className={`${h.linkBtn} ${h.btnDanger}`} disabled={busySlot === u.slot} onClick={() => void onRemove(u.slot)}>{HUB_COPY.share.remove}</button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Campaign cards */}
      <section className={h.section} aria-labelledby="hub-campaign-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-campaign-title" className={e.sectionTitle}>{HUB_COPY.share.campaignTitle}</h3>
        </div>
        <p className={h.sectionHint}>{HUB_COPY.share.campaignHint}</p>
        <div className={h.gallery}>
          {cards.data.campaign.map((c) => (
            <div key={c.id} className={h.tile}>
              <div className={h.tileArt}>
                {c.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- stored thumbnail from our own bucket
                  <img src={c.thumbnailUrl} alt={c.name} loading="lazy" />
                ) : (
                  <span>{c.family}</span>
                )}
              </div>
              <div className={h.tileHead}><span className={h.tileName}>{c.family}</span><span className={h.chip}>{c.name}</span></div>
              <div className={h.tileActions}>
                {c.thumbnailUrl && <button type="button" className={h.linkBtn} onClick={() => setPreview({ url: c.thumbnailUrl!, label: c.name })}>{HUB_COPY.share.preview}</button>}
                {c.thumbnailUrl && <button type="button" className={h.linkBtn} onClick={() => void copyLink(c.thumbnailUrl!)}>{HUB_COPY.share.copyLink}</button>}
                {c.thumbnailUrl && <button type="button" className={h.linkBtn} onClick={() => { draft.attachCard(c.thumbnailUrl!, c.name); onGoToSection("compose"); }}>{HUB_COPY.share.useInComposer}</button>}
                <a className={h.linkBtn} href={`/admin/share-cards/${c.id}/render`} target="_blank" rel="noreferrer">Open in Share Cards</a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {preview && (
        <div className={h.previewBackdrop} role="dialog" aria-label={preview.label} onClick={() => setPreview(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- large preview of a rendered card */}
          <img className={h.previewImg} src={preview.url} alt={preview.label} />
        </div>
      )}
    </>
  );
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx jest components/admin/hub/__tests__/ShareCardsSection.test.tsx`
Expected: PASS, 4 tests. (`navigator.clipboard` is not exercised by these tests.)

- [ ] **Step 6: Checkpoint**

---

### Task 8: Milestones section

**Files:**
- Create: `components/admin/hub/sections/MilestonesSection.tsx`
- Test: `components/admin/hub/__tests__/MilestonesSection.test.tsx`

**Interfaces:**
- Consumes: `useHubMilestones`, `useInvalidateHub`, `resolveMilestoneTemplate`, `HUB_COPY.milestones`.
- Produces: `MilestonesSection()`.

- [ ] **Step 1: Write the failing test**

```tsx
// components/admin/hub/__tests__/MilestonesSection.test.tsx
import React from "react";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { MilestonesSection } from "@/components/admin/hub/sections/MilestonesSection";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES } from "@/components/admin/hub/data/fixtures";

// jest.mock factories may only reference variables prefixed `mock`.
const mockToast = Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() });
jest.mock("sonner", () => ({ toast: (...a: unknown[]) => mockToast(...a) }));

describe("MilestonesSection", () => {
  it("lists one row per rule of this kind with fired / next state and the resolved text", async () => {
    renderWithHub(<MilestonesSection />, { kind: "nomination" });
    const rows = await screen.findAllByTestId("hub-rule");
    expect(rows.length).toBe(5);
    const votes = rows.find((r) => within(r).queryByText("Votes"))!;
    expect(votes.textContent).toMatch(/Fired at 300/);
    expect(votes.textContent).toMatch(/Next at 500/);
    expect(votes.textContent).toMatch(/333 fans want @saylor on The Joe Rogan Experience/);
  });

  it("test mode banner is shown and Post test records a test row", async () => {
    renderWithHub(<MilestonesSection />, { kind: "nomination" });
    await screen.findByText(/Test mode/);
    const rows = await screen.findAllByTestId("hub-rule");
    const votes = rows.find((r) => within(r).queryByText("Votes"))!;
    fireEvent.click(within(votes).getByRole("button", { name: "Post test" }));
    await waitFor(() => expect(screen.getAllByText("Test").length).toBeGreaterThan(0));
    expect(mockToast.mock.calls.flat().join(" ")).toMatch(/Nothing was posted/);
  });

  it("saving an override shows it in the preview and Mute flags the row", async () => {
    renderWithHub(<MilestonesSection />, { kind: "podcast" });
    const rows = await screen.findAllByTestId("hub-rule");
    const momentum = rows.find((r) => within(r).queryByText("Momentum"))!;
    fireEvent.change(within(momentum).getByLabelText("Text for this page"), { target: { value: "Custom text {{vote_count}}" } });
    fireEvent.click(within(momentum).getByRole("button", { name: "Save text" }));
    await waitFor(() => expect(momentum.textContent).toMatch(/Custom text 61/));
    fireEvent.click(within(momentum).getByRole("button", { name: "Mute for this page" }));
    await waitFor(() => expect(momentum.textContent).toMatch(/Muted for this page/));
  });

  it("an ambiguous post shows Verify on X with the operator actions, never an automatic retry", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      milestones: async (e: Parameters<typeof base.milestones>[0]) => {
        const v = await base.milestones(e);
        v.history.unshift({ id: "amb", ruleKey: "podcast.votes", content: "The request went out.", postedAt: new Date().toISOString(), status: "ambiguous", tweetUrl: null, isTest: false, source: "auto", postedBy: null });
        return v;
      },
    };
    renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
    await screen.findByText("Verify on X");
    expect(screen.getByRole("button", { name: "Mark posted" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest components/admin/hub/__tests__/MilestonesSection.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Write MilestonesSection.tsx**

```tsx
// components/admin/hub/sections/MilestonesSection.tsx
"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import { useHubMilestones, useInvalidateHub } from "../useHubQueries";
import { resolveMilestoneTemplate } from "@/constants/milestone_registry";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";
import type { HubMilestoneRuleState, HubPost, HubPostStatus } from "../types";

const STATUS_LABEL: Record<HubPostStatus, string> = {
  sent: HUB_COPY.milestones.statusSent,
  failed: HUB_COPY.milestones.statusFailed,
  ambiguous: HUB_COPY.milestones.statusAmbiguous,
  test_mode: HUB_COPY.milestones.statusTest,
  mock: HUB_COPY.milestones.statusMock,
};
const STATUS_CLASS: Record<HubPostStatus, string> = { sent: h.chipOk, failed: h.chipDanger, ambiguous: h.chipWarn, test_mode: "", mock: h.chipWarn };

function RuleRow({ rule }: { rule: HubMilestoneRuleState }) {
  const { source, entity } = useHubData();
  const invalidate = useInvalidateHub();
  const [draft, setDraft] = useState<string>(rule.override ?? "");
  const [busy, setBusy] = useState(false);
  const activeTemplate = rule.override && rule.override.trim() ? rule.override : rule.template;
  const preview = resolveMilestoneTemplate(activeTemplate, rule.variables);
  const canPost = rule.current !== null || rule.ladder === null;

  async function saveText() {
    setBusy(true);
    try {
      await source.saveMilestoneOverride(entity, rule.ruleKey, { override: draft.trim() ? draft : null });
      await invalidate();
      toast.success(HUB_COPY.milestones.overrideSaved);
    } finally { setBusy(false); }
  }
  async function toggleMute() {
    setBusy(true);
    try { await source.saveMilestoneOverride(entity, rule.ruleKey, { muted: !rule.muted }); await invalidate(); } finally { setBusy(false); }
  }
  async function post(test: boolean) {
    setBusy(true);
    try {
      const res = await source.post(entity, { text: preview, cardUrl: null, ruleKey: rule.ruleKey, test });
      await invalidate();
      toast(res.message);
    } finally { setBusy(false); }
  }

  return (
    <div className={h.row} data-testid="hub-rule">
      <div className={h.rowBody}>
        <div className={h.tileHead}>
          <p className={h.rowTitle}>{rule.label}</p>
          <div className={h.actions}>
            {rule.muted && <span className={`${h.chip} ${h.chipWarn}`}>{HUB_COPY.milestones.muted}</span>}
            {rule.ladder === null ? (
              <span className={h.chip}>{HUB_COPY.milestones.noLadder}</span>
            ) : (
              <>
                {rule.firedAt !== null && (
                  <span className={`${h.chip} ${h.chipOk}`}>
                    {HUB_COPY.milestones.firedAt} {rule.firedAt.toLocaleString("en-US")}
                    {rule.firedOn && <> · <TimeAgoDisplay timestamp={rule.firedOn} /></>}
                  </span>
                )}
                <span className={h.chip}>
                  {rule.nextAt !== null
                    ? `${HUB_COPY.milestones.nextAt} ${rule.nextAt.toLocaleString("en-US")}, ${HUB_COPY.milestones.current} ${rule.current?.toLocaleString("en-US")}`
                    : `${HUB_COPY.milestones.current} ${rule.current === null ? HUB_COPY.unknown : rule.current.toLocaleString("en-US")}`}
                </span>
              </>
            )}
          </div>
        </div>
        <p className={h.rowMeta}>{rule.description}</p>
        <div className={h.postPreview}>
          <span className={h.postAuthor}>dLogos<span className={h.postHandle}>@dlogosxyz</span></span>
          <p className={h.postText}>{preview}</p>
        </div>
        <label className={h.fieldGroup}>
          <span className={h.fieldLabel}>{HUB_COPY.milestones.overrideLabel}</span>
          <textarea className={h.textarea} value={draft} onChange={(ev) => setDraft(ev.target.value)} placeholder={HUB_COPY.milestones.overridePlaceholder} aria-label={HUB_COPY.milestones.overrideLabel} />
        </label>
        <div className={h.actions}>
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled={busy} onClick={saveText}>{HUB_COPY.milestones.saveOverride}</button>
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled={busy} onClick={toggleMute}>{rule.muted ? HUB_COPY.milestones.unmute : HUB_COPY.milestones.mute}</button>
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled title={HUB_COPY.milestones.aiDraftUnavailable}>{HUB_COPY.milestones.aiDraft}</button>
          <span style={{ flex: 1 }} />
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled={busy || !canPost} onClick={() => post(true)}>{HUB_COPY.milestones.postTest}</button>
          <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} disabled={busy || !canPost || rule.muted} onClick={() => post(false)}>{HUB_COPY.milestones.postNow}</button>
        </div>
      </div>
    </div>
  );
}

function HistoryRow({ post }: { post: HubPost }) {
  return (
    <div className={h.row}>
      <div className={h.rowBody}>
        <div className={h.tileHead}>
          <span className={`${h.chip} ${STATUS_CLASS[post.status]}`}>{STATUS_LABEL[post.status]}</span>
          <span className={h.rowMeta}>
            <TimeAgoDisplay timestamp={post.postedAt} />
            {post.postedBy ? ` · ${post.postedBy}` : post.source === "auto" ? " · automatic" : ""}
          </span>
        </div>
        <p className={h.rowText}>{post.content}</p>
        {post.status === "ambiguous" && (
          <>
            <p className={h.rowMeta}>{HUB_COPY.milestones.verifyHint}</p>
            <div className={h.actions}>
              <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled title={HUB_COPY.milestones.aiDraftUnavailable}>{HUB_COPY.milestones.markPosted}</button>
              <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled title={HUB_COPY.milestones.aiDraftUnavailable}>{HUB_COPY.milestones.retry}</button>
            </div>
          </>
        )}
        {post.tweetUrl && <a className={h.linkBtn} href={post.tweetUrl} target="_blank" rel="noreferrer">Open on X</a>}
      </div>
    </div>
  );
}

export function MilestonesSection() {
  const view = useHubMilestones();
  if (!view.data) return <p className={h.sectionHint}>{HUB_COPY.share.rendering}</p>;
  const { config, rules, history } = view.data;
  return (
    <>
      <section className={h.section} aria-labelledby="hub-milestones-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-milestones-title" className={e.sectionTitle}>{HUB_COPY.sections.milestones}</h3>
          <div className={h.actions}>
            <span className={`${h.chip} ${config.enabled ? h.chipOk : ""}`}>{config.enabled ? HUB_COPY.milestones.configOn : HUB_COPY.milestones.configOff}</span>
            <a className={h.linkBtn} href="/admin" target="_blank" rel="noreferrer">{HUB_COPY.milestones.globalSettings}</a>
          </div>
        </div>
        {config.testMode && <div className={`${h.notice} ${h.noticeWarn}`}>{HUB_COPY.milestones.testMode}</div>}
        <div className={h.list}>{rules.map((r) => <RuleRow key={r.ruleKey} rule={r} />)}</div>
      </section>

      <section className={h.section} aria-labelledby="hub-history-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-history-title" className={e.sectionTitle}>{HUB_COPY.milestones.historyTitle}</h3>
        </div>
        {history.length === 0 ? <div className={e.empty}>{HUB_COPY.milestones.historyEmpty}</div> : <div className={h.list}>{history.map((p) => <HistoryRow key={p.id} post={p} />)}</div>}
      </section>
    </>
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest components/admin/hub/__tests__/MilestonesSection.test.tsx`
Expected: PASS, 4 tests.

- [ ] **Step 5: Checkpoint**

---

### Task 9: Composer section

**Files:**
- Create: `components/admin/hub/sections/ComposerSection.tsx`
- Test: `components/admin/hub/__tests__/ComposerSection.test.tsx`

**Interfaces:**
- Consumes: `useHubDraft`, `postLength`, `POST_MAX`, `useHubMilestones` (for the test-mode banner), `useInvalidateHub`.
- Produces: `ComposerSection({ onGoToSection })`.

- [ ] **Step 1: Write the failing test**

```tsx
// components/admin/hub/__tests__/ComposerSection.test.tsx
import React from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { ComposerSection } from "@/components/admin/hub/sections/ComposerSection";

const mockToast = Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() });
jest.mock("sonner", () => ({ toast: (...a: unknown[]) => mockToast(...a) }));

describe("ComposerSection", () => {
  it("counts every URL as 23 and disables Post over the limit", async () => {
    renderWithHub(<ComposerSection onGoToSection={() => {}} />);
    const ta = await screen.findByPlaceholderText(/What should @dlogosxyz say/);
    fireEvent.change(ta, { target: { value: "see https://dlogos.xyz/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-cedb7d" } });
    expect(screen.getByText("27 of 280")).toBeInTheDocument();
    fireEvent.change(ta, { target: { value: "x".repeat(281) } });
    expect(screen.getByText("281 of 280")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Post" })).toBeDisabled();
  });

  it("posting records a mock row and says nothing was posted", async () => {
    renderWithHub(<ComposerSection onGoToSection={() => {}} />);
    const ta = await screen.findByPlaceholderText(/What should @dlogosxyz say/);
    fireEvent.change(ta, { target: { value: "Hello from the hub." } });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(mockToast.mock.calls.flat().join(" ")).toMatch(/nothing was posted/i));
    expect((ta as HTMLTextAreaElement).value).toBe("");
  });

  it("Attach a card jumps to Share Cards", async () => {
    const go = jest.fn();
    renderWithHub(<ComposerSection onGoToSection={go} />);
    fireEvent.click(await screen.findByRole("button", { name: "Attach a card" }));
    expect(go).toHaveBeenCalledWith("share");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest components/admin/hub/__tests__/ComposerSection.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Write ComposerSection.tsx**

```tsx
// components/admin/hub/sections/ComposerSection.tsx
"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import { useHubDraft } from "../HubDraftContext";
import { useHubMilestones, useInvalidateHub } from "../useHubQueries";
import { postLength, POST_MAX } from "../logic";
import type { HubSectionId } from "../types";

interface Props { onGoToSection: (s: HubSectionId) => void }

export function ComposerSection({ onGoToSection }: Props) {
  const { source, entity } = useHubData();
  const draft = useHubDraft();
  const milestones = useHubMilestones();
  const invalidate = useInvalidateHub();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const used = postLength(text);
  const over = used > POST_MAX;
  const testMode = milestones.data?.config.testMode ?? true;

  async function post(test: boolean) {
    setBusy(true);
    try {
      const res = await source.post(entity, { text, cardUrl: draft.card?.url ?? null, ruleKey: null, test });
      await invalidate();
      toast(res.message);
      setText("");
      draft.clearCard();
    } finally { setBusy(false); }
  }

  return (
    <section className={h.section} aria-labelledby="hub-compose-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-compose-title" className={e.sectionTitle}>{HUB_COPY.compose.title}</h3>
      </div>
      {testMode && <div className={`${h.notice} ${h.noticeWarn}`}>{HUB_COPY.milestones.testMode}</div>}
      <textarea
        className={h.textarea}
        value={text}
        onChange={(ev) => setText(ev.target.value)}
        placeholder={HUB_COPY.compose.placeholder}
        rows={5}
      />
      <div className={h.actions}>
        <span className={`${h.counter} ${over ? h.counterOver : ""}`}>{HUB_COPY.compose.counter(used, POST_MAX)}</span>
        {over && <span className={h.counterOver}>{HUB_COPY.compose.overLimit}</span>}
        <span style={{ flex: 1 }} />
        {draft.card ? (
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} onClick={draft.clearCard}>{HUB_COPY.compose.detach}</button>
        ) : (
          <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} onClick={() => onGoToSection("share")}>{HUB_COPY.compose.attach}</button>
        )}
        <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} disabled={busy || !text.trim() || over} onClick={() => post(true)}>{HUB_COPY.compose.postTest}</button>
        <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} disabled={busy || !text.trim() || over} onClick={() => post(false)}>{HUB_COPY.compose.post}</button>
      </div>
      <p className={h.fieldLabel}>{HUB_COPY.compose.previewLabel}</p>
      <div className={h.postPreview}>
        <span className={h.postAuthor}>dLogos<span className={h.postHandle}>@dlogosxyz</span></span>
        <p className={h.postText}>{text || HUB_COPY.compose.placeholder}</p>
        {draft.card && (
          <div className={h.postCard}>
            {/* eslint-disable-next-line @next/next/no-img-element -- card chosen in Share Cards */}
            <img src={draft.card.url} alt={draft.card.label} />
          </div>
        )}
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx jest components/admin/hub/__tests__/ComposerSection.test.tsx`
Expected: PASS, 3 tests.

- [ ] **Step 5: Checkpoint**

---

### Task 10: Notes section

**Files:**
- Create: `components/admin/hub/sections/NotesSection.tsx`
- Test: `components/admin/hub/__tests__/NotesSection.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// components/admin/hub/__tests__/NotesSection.test.tsx
import React from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { NotesSection } from "@/components/admin/hub/sections/NotesSection";

jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));

describe("NotesSection", () => {
  it("lists existing notes newest first with author, and appends a new one at the top", async () => {
    renderWithHub(<NotesSection />, { kind: "nomination" });
    const items = await screen.findAllByTestId("hub-note");
    expect(items.length).toBe(2);
    expect(items[0].textContent).toMatch(/ankit@dlogos.xyz/);
    fireEvent.change(screen.getByPlaceholderText(/Add a note for other admins/), { target: { value: "Call scheduled for Friday." } });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(() => expect(screen.getAllByTestId("hub-note").length).toBe(3));
    expect(screen.getAllByTestId("hub-note")[0].textContent).toMatch(/Call scheduled for Friday/);
    expect(screen.queryByRole("button", { name: /delete|edit/i })).toBeNull();
  });

  it("empty state", async () => {
    renderWithHub(<NotesSection />, { kind: "speaker" });
    await screen.findByText("No notes yet.");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest components/admin/hub/__tests__/NotesSection.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Write NotesSection.tsx**

```tsx
// components/admin/hub/sections/NotesSection.tsx
"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import { useHubNotes, useInvalidateHub } from "../useHubQueries";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";

/** Append-only (spec §8): no edit, no delete, author + time on every note. */
export function NotesSection() {
  const { source, entity } = useHubData();
  const notes = useHubNotes();
  const invalidate = useInvalidateHub();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function add() {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await source.addNote(entity, body.trim());
      setBody("");
      await invalidate();
      toast.success(HUB_COPY.notes.added);
    } finally { setBusy(false); }
  }

  return (
    <section className={h.section} aria-labelledby="hub-notes-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-notes-title" className={e.sectionTitle}>{HUB_COPY.sections.notes}</h3>
      </div>
      <textarea className={h.textarea} value={body} onChange={(ev) => setBody(ev.target.value)} placeholder={HUB_COPY.notes.placeholder} rows={3} />
      <div className={h.actions}>
        <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} disabled={busy || !body.trim()} onClick={add}>{HUB_COPY.notes.add}</button>
      </div>
      {notes.data && notes.data.length === 0 && <div className={e.empty}>{HUB_COPY.notes.empty}</div>}
      {notes.data && notes.data.length > 0 && (
        <div className={h.list}>
          {notes.data.map((n) => (
            <div key={n.id} className={h.row} data-testid="hub-note">
              <div className={h.rowBody}>
                <p className={h.rowText}>{n.body}</p>
                <p className={h.rowMeta}>{HUB_COPY.notes.by} {n.authorEmail} · <TimeAgoDisplay timestamp={n.createdAt} /></p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest components/admin/hub/__tests__/NotesSection.test.tsx`
Expected: PASS, 2 tests.

- [ ] **Step 5: Checkpoint**

---

### Task 11: Tools section

**Files:**
- Create: `components/admin/hub/sections/ToolsSection.tsx`
- Test: `components/admin/hub/__tests__/ToolsSection.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// components/admin/hub/__tests__/ToolsSection.test.tsx
import React from "react";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { ToolsSection } from "@/components/admin/hub/sections/ToolsSection";

describe("ToolsSection", () => {
  it("groups the tools that apply to the kind and opens through the source", async () => {
    const announce = jest.fn();
    renderWithHub(<ToolsSection />, { kind: "speaker", announce });
    await screen.findByText("Content");
    expect(screen.getByText("People")).toBeInTheDocument();
    expect(screen.queryByText("Votes")).toBeNull(); // no vote tools apply to a speaker
    expect(screen.getByRole("button", { name: /Replace speaker photo/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Manage sponsors/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Replace speaker photo/ }));
    expect(announce).toHaveBeenCalledWith("Opens Replace speaker photo on the live page.");
  });

  it("nomination gets all four groups", async () => {
    renderWithHub(<ToolsSection />, { kind: "nomination" });
    for (const g of ["Content", "People", "Votes", "Toggles"]) expect(await screen.findByText(g)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest components/admin/hub/__tests__/ToolsSection.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Write ToolsSection.tsx**

```tsx
// components/admin/hub/sections/ToolsSection.tsx
"use client";
import React from "react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import type { HubToolGroup } from "../types";

const GROUPS: HubToolGroup[] = ["content", "people", "votes", "toggles"];

/** The pencil's items, re-homed (spec §9). Each button opens the same modal it always did. */
export function ToolsSection() {
  const { source, entity } = useHubData();
  const caps = source.tools(entity);
  return (
    <section className={h.section} aria-labelledby="hub-tools-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-tools-title" className={e.sectionTitle}>{HUB_COPY.sections.tools}</h3>
      </div>
      {GROUPS.map((g) => {
        const tools = caps.tools.filter((t) => t.group === g);
        if (tools.length === 0) return null;
        return (
          <div key={g} className={h.toolGroup}>
            <p className={h.fieldLabel}>{HUB_COPY.tools.groups[g]}</p>
            <div className={h.toolGrid}>
              {tools.map((t) => (
                <button key={t.id} type="button" className={h.toolBtn} onClick={() => caps.open(t.id)}>
                  <span className={h.toolLabel}>{t.label}</span>
                  <span className={h.toolDesc}>{t.description}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest components/admin/hub/__tests__/ToolsSection.test.tsx`
Expected: PASS, 2 tests.

- [ ] **Step 5: Checkpoint**

---

### Task 12: AdminHubModal and AdminHubButton

**Files:**
- Create: `components/admin/hub/AdminHubModal.tsx`, `components/admin/hub/AdminHubButton.tsx`, `components/admin/hub/index.ts`
- Test: `components/admin/hub/__tests__/AdminHubModal.test.tsx`

**Interfaces:**
- Consumes: `HubShell`, the six sections, `HubDataSourceProvider`, `HubDraftProvider`, `useAdminHub`.
- Produces: `AdminHubModal({ entity, source, mode?: "modal" | "inline", open, section, onClose, onSectionChange })`, `AdminHubButton({ onClick, className? })`, barrel `index.ts` exporting both + `useAdminHub` + `createMockHubDataSource` + types.

- [ ] **Step 1: Write the failing test**

```tsx
// components/admin/hub/__tests__/AdminHubModal.test.tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AdminHubModal } from "@/components/admin/hub/AdminHubModal";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";

jest.mock("@/lib/canvas-share", () => ({ renderShareTemplate: jest.fn(async () => {}), exportToBlob: jest.fn(async () => new Blob([])) }));
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));

function setup(section: "overview" | "notes" = "overview") {
  const onSectionChange = jest.fn();
  const onClose = jest.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const source = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "a@dlogos.xyz" });
  render(
    <QueryClientProvider client={client}>
      <AdminHubModal entity={fixtureFor("podcast").entity} source={source} open section={section} onClose={onClose} onSectionChange={onSectionChange} />
    </QueryClientProvider>,
  );
  return { onSectionChange, onClose };
}

describe("AdminHubModal", () => {
  it("renders the shell with the overview section by default", async () => {
    setup("overview");
    expect(await screen.findByText("Momentum")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });
  it("renders the section the URL asked for and switches through the rail", async () => {
    const { onSectionChange } = setup("notes");
    expect(await screen.findByPlaceholderText(/Add a note/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Tools" }));
    expect(onSectionChange).toHaveBeenCalledWith("tools");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest components/admin/hub/__tests__/AdminHubModal.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Write AdminHubModal.tsx**

```tsx
// components/admin/hub/AdminHubModal.tsx
"use client";
import React from "react";
import { HubShell } from "./HubShell";
import { HubDataSourceProvider } from "./HubDataSourceContext";
import { HubDraftProvider } from "./HubDraftContext";
import { OverviewSection } from "./sections/OverviewSection";
import { ShareCardsSection } from "./sections/ShareCardsSection";
import { MilestonesSection } from "./sections/MilestonesSection";
import { ComposerSection } from "./sections/ComposerSection";
import { NotesSection } from "./sections/NotesSection";
import { ToolsSection } from "./sections/ToolsSection";
import type { HubDataSource, HubEntity, HubSectionId } from "./types";

export interface AdminHubModalProps {
  entity: HubEntity;
  source: HubDataSource;
  mode?: "modal" | "inline";
  open: boolean;
  section: HubSectionId;
  onClose: () => void;
  onSectionChange: (s: HubSectionId) => void;
}

/**
 * The Admin Hub (spec §3). Shell + rail + the section the URL names. The
 * data source is whatever the caller hands in: the mock in phase 1, the live
 * one in phase 3. Draft state (a card on its way to the Composer) lives here so
 * it survives section switches and dies with the hub.
 */
export function AdminHubModal({ entity, source, mode = "modal", open, section, onClose, onSectionChange }: AdminHubModalProps) {
  if (!open && mode === "modal") return null;
  return (
    <HubDataSourceProvider source={source} entity={entity}>
      <HubDraftProvider>
        <HubShell mode={mode} open={open} onClose={onClose} entity={entity} sourceLabel={source.sourceLabel} section={section} onSectionChange={onSectionChange}>
          {section === "overview" && <OverviewSection />}
          {section === "share" && <ShareCardsSection onGoToSection={onSectionChange} />}
          {section === "milestones" && <MilestonesSection />}
          {section === "compose" && <ComposerSection onGoToSection={onSectionChange} />}
          {section === "notes" && <NotesSection />}
          {section === "tools" && <ToolsSection />}
        </HubShell>
      </HubDraftProvider>
    </HubDataSourceProvider>
  );
}
```

- [ ] **Step 4: Write AdminHubButton.tsx and the barrel**

```tsx
// components/admin/hub/AdminHubButton.tsx
"use client";
import React from "react";
import { LayoutGrid } from "lucide-react";
import { HUB_COPY } from "./copy";

interface Props { onClick: () => void; className?: string }

/**
 * The one admin control in a page nav (spec §2.1). Same 28px row height as
 * the icon buttons beside it, so hydration does not move the nav (the guest
 * page fought an 8px jump here before). Phase 4 mounts it on the three pages
 * in place of AdminEditButton + CustomShareTemplatesAdminButton.
 */
export function AdminHubButton({ onClick, className = "" }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white transition-colors ${className}`}
      aria-label={HUB_COPY.title}
      data-admin-hub-button
    >
      <LayoutGrid className="h-3.5 w-3.5" aria-hidden />
      {HUB_COPY.title}
    </button>
  );
}
```

```ts
// components/admin/hub/index.ts
export { AdminHubModal } from "./AdminHubModal";
export { AdminHubButton } from "./AdminHubButton";
export { useAdminHub } from "./useAdminHub";
export { createMockHubDataSource } from "./data/mock";
export { HUB_FIXTURES, fixtureFor } from "./data/fixtures";
export type { HubEntity, HubEntityKind, HubDataSource, HubSectionId, HubSearchSource } from "./types";
```

- [ ] **Step 5: Run to verify it passes**

Run: `npx jest components/admin/hub/__tests__/AdminHubModal.test.tsx`
Expected: PASS, 2 tests.

- [ ] **Step 6: Checkpoint**

---

### Task 13: Entity search and the `/admin` Hub section (mock search source)

**Files:**
- Create: `components/admin/hub/HubEntitySearch.tsx`, `components/admin/hub/data/mockSearch.ts`, `components/admin/HubAdminSection.tsx`
- Test: `components/admin/hub/__tests__/HubEntitySearch.test.tsx`

**Interfaces:**
- Consumes: `HubSearchSource`, `HubEntity`, `HubEntityMark`.
- Produces: `HubEntitySearch({ source, onPick })`, `createMockHubSearchSource(fixtures)`, `HubAdminSection({ dataSource, searchSource })` (mounted only by the prototype in phase 1; `/admin` mounts it in phase 4).

- [ ] **Step 1: Write the failing test**

```tsx
// components/admin/hub/__tests__/HubEntitySearch.test.tsx
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { HubEntitySearch } from "@/components/admin/hub/HubEntitySearch";
import { createMockHubSearchSource } from "@/components/admin/hub/data/mockSearch";
import { HUB_FIXTURES } from "@/components/admin/hub/data/fixtures";

describe("HubEntitySearch", () => {
  it("filters by kind and query and hands back the picked entity", async () => {
    const onPick = jest.fn();
    render(<HubEntitySearch source={createMockHubSearchSource(HUB_FIXTURES)} onPick={onPick} />);
    fireEvent.click(screen.getByRole("tab", { name: "Speakers" }));
    fireEvent.change(screen.getByPlaceholderText(/Search a podcast, speaker or nomination/), { target: { value: "say" } });
    const hit = await screen.findByText("Michael Saylor");
    fireEvent.click(hit.closest("button")!);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ kind: "speaker", name: "Michael Saylor" }));
  });
  it("says nothing matched", async () => {
    render(<HubEntitySearch source={createMockHubSearchSource(HUB_FIXTURES)} onPick={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText(/Search a podcast/), { target: { value: "zzz" } });
    await waitFor(() => expect(screen.getByText("Nothing matched.")).toBeInTheDocument());
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest components/admin/hub/__tests__/HubEntitySearch.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Write mockSearch.ts**

```ts
// components/admin/hub/data/mockSearch.ts
import type { HubEntity, HubEntityKind, HubSearchSource } from "../types";
import type { HubFixture } from "./fixtures";

/** Phase-1 search: a substring match over the fixtures. Phase 3/4 swaps in the real endpoints
 *  (`/api/v2/podcasts?search=`, `/api/v2/profiles/search?…&skipAutoCreate=true`, nominations). */
export function createMockHubSearchSource(fixtures: HubFixture[]): HubSearchSource {
  return {
    async search(kind: HubEntityKind, query: string): Promise<HubEntity[]> {
      const q = query.trim().toLowerCase();
      return fixtures
        .map((f) => f.entity)
        .filter((e) => e.kind === kind)
        .filter((e) => !q || e.name.toLowerCase().includes(q) || (e.speaker?.xHandle ?? "").toLowerCase().includes(q));
    },
  };
}
```

- [ ] **Step 4: Write HubEntitySearch.tsx**

```tsx
// components/admin/hub/HubEntitySearch.tsx
"use client";
import React, { useEffect, useState } from "react";
import { Search } from "lucide-react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "./hub.module.css";
import { HUB_COPY } from "./copy";
import { HubEntityMark } from "./HubEntityMark";
import type { HubEntity, HubEntityKind, HubSearchSource } from "./types";

const KINDS: HubEntityKind[] = ["podcast", "speaker", "nomination"];

interface Props { source: HubSearchSource; onPick: (entity: HubEntity) => void }

/** Segmented kind + one search field, the browse pages' toolbar anatomy (spec §2.2). */
export function HubEntitySearch({ source, onPick }: Props) {
  const [kind, setKind] = useState<HubEntityKind>("nomination");
  const [q, setQ] = useState("");
  const [results, setResults] = useState<HubEntity[] | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(async () => {
      const r = await source.search(kind, q);
      if (!cancelled) { setResults(r); setSearching(false); }
    }, 200);
    return () => { cancelled = true; clearTimeout(t); };
  }, [source, kind, q]);

  return (
    <div className={h.section}>
      <div className={e.toolbarRow}>
        <div className={e.searchWrap}>
          <Search size={16} aria-hidden />
          <input className={e.searchInput} value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={HUB_COPY.search.placeholder} aria-label={HUB_COPY.search.placeholder} />
          {searching && <span className={e.searching}>{HUB_COPY.search.searching}</span>}
        </div>
        <div className={e.sortSeg} role="tablist" aria-label="Entity kind">
          {KINDS.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} className={`${e.sortSegBtn} ${kind === k ? e.sortSegOn : ""}`} onClick={() => setKind(k)}>
              {HUB_COPY.search.kinds[k]}
            </button>
          ))}
        </div>
      </div>
      {results && results.length === 0 && <div className={e.empty}>{HUB_COPY.search.empty}</div>}
      {results && results.length > 0 && (
        <div className={h.list}>
          {results.map((r) => (
            <button key={r.key} type="button" className={h.row} onClick={() => onPick(r)} style={{ textAlign: "left", cursor: "pointer" }}>
              <HubEntityMark entity={r} />
              <div className={h.rowBody}>
                <p className={h.rowTitle}>{r.name}</p>
                <p className={h.rowMeta}>{HUB_COPY.search.kinds[r.kind]}</p>
              </div>
              <span className={`${h.chip} ${h.chipAccent}`}>{HUB_COPY.search.open}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Write HubAdminSection.tsx**

```tsx
// components/admin/HubAdminSection.tsx
"use client";
import React, { useState } from "react";
import e from "@/components/explore-delphi/explore.module.css";
import { AdminHubModal } from "@/components/admin/hub/AdminHubModal";
import { HubEntitySearch } from "@/components/admin/hub/HubEntitySearch";
import type { HubDataSource, HubEntity, HubSearchSource, HubSectionId } from "@/components/admin/hub/types";

interface Props { dataSource: HubDataSource; searchSource: HubSearchSource }

/**
 * The /admin → Hub tab (spec §2.2): search an entity, then the hub inline.
 * Phase 1 mounts this only inside the prototype route with the mock sources;
 * phase 4 mounts it in pages/admin/index.tsx (BOTH tab bars, g144) with the
 * live sources and ?tab=hub deep-linking.
 */
export function HubAdminSection({ dataSource, searchSource }: Props) {
  const [entity, setEntity] = useState<HubEntity | null>(null);
  const [section, setSection] = useState<HubSectionId>("overview");
  return (
    <div className={e.root} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <HubEntitySearch source={searchSource} onPick={(en) => { setEntity(en); setSection("overview"); }} />
      {entity && (
        <AdminHubModal entity={entity} source={dataSource} mode="inline" open section={section} onClose={() => setEntity(null)} onSectionChange={setSection} />
      )}
    </div>
  );
}
```

- [ ] **Step 6: Run to verify it passes**

Run: `npx jest components/admin/hub/__tests__/HubEntitySearch.test.tsx`
Expected: PASS, 2 tests.

- [ ] **Step 7: Checkpoint**

---

### Task 14: Prototype route, dev server, browser verification

**Files:**
- Create: `pages/prototypes/admin-hub.preview.tsx`, `<worktree>/.claude/verify-admin-hub.js` (UNCOMMITTED, repo convention keeps verify scripts out)
- Modify: `/Users/ankit/code/dLogos/.claude/launch.json` (add an entry; the main checkout's file, since the preview tool reads it)

- [ ] **Step 1: Write the route**

```tsx
// pages/prototypes/admin-hub.preview.tsx
import React, { useMemo, useState } from "react";
import Head from "next/head";
import type { GetStaticProps } from "next";
import { toast } from "sonner";
import e from "@/components/explore-delphi/explore.module.css";
import { AdminHubModal } from "@/components/admin/hub/AdminHubModal";
import { AdminHubButton } from "@/components/admin/hub/AdminHubButton";
import { useAdminHub } from "@/components/admin/hub/useAdminHub";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { createMockHubSearchSource } from "@/components/admin/hub/data/mockSearch";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";
import { HubAdminSection } from "@/components/admin/HubAdminSection";
import { HubEntityMark } from "@/components/admin/hub/HubEntityMark";
import { useAuthState } from "@/hooks/useAuthState";
import type { HubEntityKind } from "@/components/admin/hub/types";

/** `.preview` only renames the route (g53); 404 unless previews are on. */
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};

const KINDS: HubEntityKind[] = ["podcast", "speaker", "nomination"];

/**
 * Review surface for phase 1: the three mock entities, the Admin Hub button
 * as it will sit in a page nav, and the /admin Hub search underneath. Lives
 * inside AppLayout on purpose (QueryClientProvider, toasters, theme, g149).
 */
export default function AdminHubPrototypePage() {
  const [kind, setKind] = useState<HubEntityKind>("nomination");
  const hub = useAdminHub();
  const { userInfo } = useAuthState();
  const source = useMemo(
    () => createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: userInfo?.email ?? "admin@dlogos.xyz", announce: (m) => toast(m) }),
    [userInfo?.email],
  );
  const searchSource = useMemo(() => createMockHubSearchSource(HUB_FIXTURES), []);
  const entity = fixtureFor(kind).entity;

  return (
    <>
      <Head>
        <title>Admin Hub prototype | dLogos</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <div className={e.root} style={{ minHeight: "100vh", padding: "32px 24px" }}>
        <div className={e.container} style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div className={e.sectionHeadRow}>
            <h1 className={e.sectionTitle}>Admin Hub prototype</h1>
            <div className={e.sortSeg} role="tablist" aria-label="Fixture">
              {KINDS.map((k) => (
                <button key={k} type="button" role="tab" aria-selected={kind === k} className={`${e.sortSegBtn} ${kind === k ? e.sortSegOn : ""}`} onClick={() => setKind(k)}>{k}</button>
              ))}
            </div>
          </div>

          {/* A stand-in for the page's section nav: the button as it will sit beside star + share. */}
          <div className={e.card} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px" }} data-testid="fake-nav">
            <HubEntityMark entity={entity} />
            <strong style={{ flex: 1 }}>{entity.name}</strong>
            <AdminHubButton onClick={() => hub.openHub()} />
          </div>

          <AdminHubModal entity={entity} source={source} open={hub.open} section={hub.section} onClose={hub.closeHub} onSectionChange={hub.setSection} />

          <div className={e.sectionHeadRow}><h2 className={e.sectionTitle}>Admin, Hub tab (mock search)</h2></div>
          <HubAdminSection dataSource={source} searchSource={searchSource} />
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 2: Add the launch.json entry** (main checkout file `/Users/ankit/code/dLogos/.claude/launch.json`, append to `configurations`)

```json
{
  "name": "admin-hub",
  "runtimeExecutable": "/Users/ankit/.nvm/versions/node/v22.19.0/bin/node",
  "runtimeArgs": ["node_modules/.bin/next", "dev", "-p", "3123"],
  "port": 3123,
  "env": { "NEXT_PUBLIC_PREVIEW_ROUTES": "true", "NEXT_DIST_DIR": ".next-hub" }
}
```

The preview MCP is bound to the MAIN checkout (memory `feedback_preview_worktree_mcp`), so for the worktree start the server by hand instead:

```bash
export PATH=/Users/ankit/.nvm/versions/node/v22.19.0/bin:$PATH && NEXT_PUBLIC_PREVIEW_ROUTES=true NEXT_DIST_DIR=.next-hub nohup node node_modules/.bin/next dev -p 3123 > /tmp/admin-hub-dev.log 2>&1 &
sleep 20; curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3123/prototypes/admin-hub
```
Expected: 200 (a cold compile can take minutes on a loaded box; poll `tail /tmp/admin-hub-dev.log`). Review URL for Ankit: `http://localhost:3123/prototypes/admin-hub`. Note the site password gate applies on `/password-login` if the DB row is on.

- [ ] **Step 3: tsc + eslint on the new files**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && export PATH=/Users/ankit/.nvm/versions/node/v22.19.0/bin:$PATH && npx tsc --noEmit 2>&1 | tail -5
cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx eslint --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to . components/admin/hub components/admin/HubAdminSection.tsx pages/prototypes/admin-hub.preview.tsx constants/milestone_registry.ts 2>&1 | tail -20
```
Expected: tsc 0 errors; eslint 0 errors (warnings on `<img>` are the file family's known pattern).

- [ ] **Step 4: Write the Playwright verify script** (uncommitted; `NODE_PATH` to the main checkout's node_modules)

```js
// .claude/verify-admin-hub.js  (run: VERIFY_BASE=http://localhost:3123 node .claude/verify-admin-hub.js)
const { chromium } = require("playwright");
const BASE = process.env.VERIFY_BASE || "http://localhost:3123";
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`); };

async function run(themeDark, width, height) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await ctx.addCookies([{ name: "site-access", value: "granted", domain: new URL(BASE).hostname, path: "/" }]);
  if (themeDark) {
    // Dark is signed-in only (g137): fake the session with BOTH halves (j492).
    await ctx.addCookies([{ name: "dlogos_signed_in", value: "1", domain: new URL(BASE).hostname, path: "/" }]);
    await page.addInitScript(() => {
      localStorage.setItem("theme", "dark");
      localStorage.setItem("userInfo", JSON.stringify({ id: "00000000-0000-0000-0000-000000000001", email: "ankit@dlogos.xyz", username: "ankit" }));
    });
  }
  const label = `${themeDark ? "dark" : "light"} ${width}x${height}`;
  await page.goto(`${BASE}/prototypes/admin-hub`, { waitUntil: "load" });
  await page.waitForFunction(() => getComputedStyle(document.body).display !== "none");
  await page.waitForSelector("[data-admin-hub-button]");
  check(`${label}: not the error boundary`, (await page.locator("h1").first().innerText()) !== "Unexpected Error");

  // Open the hub from the button, land on Overview, URL carries ?hub=overview
  await page.click("[data-admin-hub-button]");
  await page.waitForSelector("[data-admin-hub]");
  check(`${label}: url has hub=overview`, page.url().includes("hub=overview"));
  const cells = await page.locator("[data-testid=hub-stat]").count();
  check(`${label}: six stat cells`, cells === 6, String(cells));
  const zeroCells = await page.locator("[data-testid=hub-stat]").evaluateAll((els) => els.filter((c) => /^0\s/.test(c.textContent || "")).length);
  check(`${label}: no bare-zero stat`, zeroCells === 0);

  // Panel is fixed and full-bleed, tokens resolved
  const geo = await page.locator("[data-admin-hub]").evaluate((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { pos: cs.position, x: r.x, y: r.y, w: r.width, h: r.height, bg: cs.backgroundColor }; });
  check(`${label}: panel fixed`, geo.pos === "fixed", JSON.stringify(geo));
  check(`${label}: panel full-bleed`, geo.x === 0 && geo.y === 0 && geo.w === width, JSON.stringify(geo));
  check(`${label}: paper background`, themeDark ? geo.bg === "rgb(14, 11, 22)" : geo.bg === "rgb(251, 246, 240)", geo.bg);

  // Rail: six tabs, click Share Cards -> auto cards render, uploads 9, campaign present
  const tabs = await page.locator("[data-admin-hub] [role=tab]").count();
  check(`${label}: six rail tabs`, tabs === 6, String(tabs));
  await page.click("[data-admin-hub] [role=tab]:has-text('Share Cards')");
  await page.waitForSelector("[data-testid=hub-auto-card] img", { timeout: 60000 });
  const rendered = await page.locator("[data-testid=hub-auto-card] img").evaluateAll((imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 1200).length);
  const autoCount = await page.locator("[data-testid=hub-auto-card]").count();
  check(`${label}: auto cards rendered at 1200 wide`, rendered === autoCount && autoCount >= 5, `${rendered}/${autoCount}`);
  check(`${label}: nine upload slots`, (await page.locator("[data-testid=hub-upload-slot]").count()) === 9);

  // Notes: append shows author + time
  await page.click("[data-admin-hub] [role=tab]:has-text('Notes')");
  await page.fill("[data-admin-hub] textarea", "Verify script note");
  await page.click("[data-admin-hub] button:has-text('Add note')");
  await page.waitForSelector("[data-testid=hub-note]:has-text('Verify script note')");
  const first = await page.locator("[data-testid=hub-note]").first().innerText();
  check(`${label}: note appended newest first with author`, first.includes("Verify script note") && first.includes("@dlogos.xyz"), first.slice(0, 80));

  // Milestones: rows and a test post
  await page.click("[data-admin-hub] [role=tab]:has-text('Milestones')");
  await page.waitForSelector("[data-testid=hub-rule]");
  check(`${label}: five nomination rules`, (await page.locator("[data-testid=hub-rule]").count()) === 5);
  await page.locator("[data-testid=hub-rule]").first().locator("button:has-text('Post test')").click();
  await page.waitForSelector("[data-admin-hub] :text('Test')");
  check(`${label}: test post recorded, no sent claim`, (await page.locator("[data-admin-hub] :text-is('Sent')").count()) <= 1);

  // Composer counter
  await page.click("[data-admin-hub] [role=tab]:has-text('Composer')");
  await page.fill("[data-admin-hub] textarea", "see https://dlogos.xyz/x");
  check(`${label}: counter counts URL as 23`, await page.locator("[data-admin-hub] :text('27 of 280')").count() > 0);

  // No horizontal overflow, no page errors, close removes ?hub
  const hscroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`${label}: no horizontal scroll`, hscroll === 0, String(hscroll));
  await page.click("[data-admin-hub] button[aria-label='Close']");
  await page.waitForFunction(() => !location.search.includes("hub="));
  check(`${label}: close clears ?hub`, !page.url().includes("hub="));
  check(`${label}: zero page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));

  await page.screenshot({ path: `/tmp/admin-hub-${themeDark ? "dark" : "light"}-${width}.png`, fullPage: false });
  await browser.close();
}

(async () => {
  await run(false, 1440, 900);
  await run(true, 1440, 900);
  await run(false, 390, 844);
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
```

Run: `cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && NODE_PATH=/Users/ankit/code/dLogos/node_modules VERIFY_BASE=http://localhost:3123 /Users/ankit/.nvm/versions/node/v22.19.0/bin/node .claude/verify-admin-hub.js`
Expected: all PASS across the three runs. NOTE the mobile run's "no horizontal scroll" and "panel full-bleed" checks are the ones most likely to catch a real defect; a `card` grid or the fake nav overflowing at 390 is a fix, not a probe bug.

- [ ] **Step 5: Look at the screenshots** with the Read tool (`/tmp/admin-hub-light-1440.png` etc.) and fix anything that reads wrong before handing over: rail alignment, chip contrast, tile aspect, mobile rail as a pill row.

- [ ] **Step 6: Checkpoint** (all new files staged; report the review URL)

---

### Task 15: Production-build gate, docs, state

**Files:**
- Modify: `docs/features/admin-hub/architecture.md` (status line: "Planned; phase 1 UI built behind the guarded prototype route"), `docs/tech-debt.md` (one entry: no analytics on the hub, admin-internal)

- [ ] **Step 1: Full jest on the new suites + the shared files' neighbours**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && npx jest components/admin/hub constants/__tests__/milestoneRegistry.test.ts lib 2>&1 | tail -15
```
Expected: all hub suites green (11 suites); `lib` suites unchanged from baseline (queryKeys is additive).

- [ ] **Step 2: Production build with previews on, then the verify script against `next start`** (g115: the two page-level assertions cannot fail on a dev server)

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && export PATH=/Users/ankit/.nvm/versions/node/v22.19.0/bin:$PATH && NEXT_PUBLIC_PREVIEW_ROUTES=true NEXT_DIST_DIR=.next-hub-prod npx next build --no-lint 2>&1 | tail -20
cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && NEXT_DIST_DIR=.next-hub-prod nohup npx next start -p 3124 > /tmp/admin-hub-prod.log 2>&1 & sleep 8
cd /Users/ankit/code/dLogos/.claude/worktrees/admin-hub && NODE_PATH=/Users/ankit/code/dLogos/node_modules VERIFY_BASE=http://localhost:3124 node .claude/verify-admin-hub.js
kill $(lsof -ti:3124) 2>/dev/null; rm -rf /Users/ankit/code/dLogos/.claude/worktrees/admin-hub/.next-hub-prod
```
Expected: build EXIT 0 (wait for the process to exit, not for BUILD_ID, g138), verify all PASS. Remove the prod dist afterwards or jest scans it (g150).

- [ ] **Step 3: Docs + tech-debt lines**

Append to `docs/tech-debt.md`:
```
### 2026-08-17 · Admin Hub has no analytics capture (deliberate)
The hub is admin-internal (`@dlogos.xyz` only), consistent with the rest of `/admin`. If we ever want usage numbers, capture at `useAdminHub.openHub` + `setSection` (one chokepoint) with a `admin_hub_v1:*` event registered in `constants/analyticsEvents.ts`.
```
Change the first line of `docs/features/admin-hub/architecture.md` to: `**Status: Planned.** Phase 1 (UI + mock data source) built behind the guarded prototype route \`/prototypes/admin-hub\`; backend and page wiring not started.`

- [ ] **Step 4: Report** the review URL, the gates, and STOP for Ankit's review (no commit unless he says so).

---

## Self-review (done while writing)

- Spec coverage for phase 1: §2.1 button ✔ (T12), §2.2 admin search skeleton ✔ (T13), §2.3 route ✔ (T14), §3 six sections ✔ (T6–T11), §3.1 snapshot ✔, §3.2 seeding strip ✔ (mock; the RPC is phase 3), §4 seam ✔ (T2–T4), §5 gallery groups + overrides + persist checkbox ✔ (T7; Copy image link on auto cards is deliberately absent in mock since nothing is hosted), §6.1 registry ✔ (T1), §6.2 per-entity view incl. ambiguous handling ✔ (T8, operator buttons disabled with a hint until phase 3), §7 ✔ (T9), §8 ✔ (T10), §9 ✔ (T3+T11), §12 register + copy test ✔ (T2, T5), §13 gates ✔ (T14–T15).
- Not in phase 1 by design: AI draft (button disabled with hint), Mark posted / Retry actions, `/admin` mounting, the three-page wiring, any table or route.
- Names used consistently: `HubEntity.key`, `HubDataSource.post/notes/addNote/tools/sourceLabel`, `adminHubKeys.entity`, `useInvalidateHub`, `HUB_COPY.*`, `h.*` classes exist in T5's stylesheet (`overlay panel inlineFrame head headMark headPair headText headTitle headMeta chip chipAccent chipOk chipWarn chipDanger headActions iconBtn body rail railBtn railBtnOn main mainInner section sectionHint actions btnSm btnDanger notice noticeWarn stats statCell statValue statValueUnknown statLabel list row rowBody rowTitle rowMeta rowText mono field textarea fieldLabel fieldGroup fieldGrid checkbox counter counterOver gallery tile tileArt tileHead tileName tileActions linkBtn previewBackdrop previewImg toolGroup toolGrid toolBtn toolLabel toolDesc postPreview postAuthor postHandle postText postCard srOnly`).
