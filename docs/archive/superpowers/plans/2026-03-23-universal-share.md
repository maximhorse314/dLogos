# UniversalShare Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a standalone 3-step engagement modal (Vote → Shape → Rally) accessible from the podcast slug page, that will eventually replace the existing V3ShareModal.

**Architecture:** Single top-level component `UniversalShare` composed of 5 sub-components (one per screen), sharing state via a parent controller. Each step is its own file. Shared primitives (stepper, social buttons, confetti) extracted into small utilities. Uses existing design system components (`GoldRingAvatar`, `PodcastGradientBorder`, `BlinkerArrow`) and existing API endpoints.

**Tech Stack:** React, TypeScript, framer-motion, lucide-react, Tailwind CSS, SWR, existing Supabase API routes.

**Spec:** `docs/superpowers/specs/2026-03-23-universal-share-design.md`

---

## File Structure

```
components/podcast/v3/universal-share/
├── UniversalShare.tsx          # Parent controller: state machine, portal, responsive shell
├── UniversalShareStepper.tsx   # Reusable stepper bar (Vote/Shape/Rally dots + lines)
├── UniversalShareHeader.tsx    # Header row (stepper + close) + title block
├── StepVote.tsx                # Step 1: guest nomination form
├── StepVoteShare.tsx           # Post-vote share interstitial
├── StepShape.tsx               # Step 2: topic/question form (guest-specific or general)
├── StepShapeShare.tsx          # Post-shape share interstitial
├── StepRally.tsx               # Step 3: rally with customize panel + share
├── ShareButtons.tsx            # Reusable social share button row (X, WA, Copy, More)
├── SpeakerCarousel.tsx         # Horizontal scrolling nominee chips
├── TopicsList.tsx              # Upvotable topic/question rows with icons
├── ConfettiOverlay.tsx         # Subtle confetti CSS animation
├── OGPreviewCard.tsx           # SEO preview card for Rally step
├── CustomizePanel.tsx          # Tone selector + include toggles
├── shareMessageUtils.ts        # Message generation per tone + included items
├── types.ts                    # Shared types for the modal
└── constants.ts                # SHARE_HEADLINES, TONES, social platform configs
```

**Also modify:**
- `components/podcast/v3/V3PodcastPage.tsx` — add temporary trigger button + wire UniversalShare

---

## Task 1: Types, Constants, and Message Utils

**Files:**
- Create: `components/podcast/v3/universal-share/types.ts`
- Create: `components/podcast/v3/universal-share/constants.ts`
- Create: `components/podcast/v3/universal-share/shareMessageUtils.ts`

- [ ] **Step 1: Create types file**

```typescript
// components/podcast/v3/universal-share/types.ts
import type { Podcast } from "@/interfaces/podcast";

export type UniversalShareStep = "vote" | "vote-share" | "shape" | "shape-share" | "rally";
export type ToneType = "casual" | "hype" | "thoughtful";
export type TopicAction = "submitted" | "upvoted";
export type TopicKind = "statement" | "question";

export interface ProfileSearchResult {
  id: string;
  first_name?: string;
  last_name?: string;
  x_handle: string;
  bio?: string;
  image_url?: string;
  fields?: string[];
}

export interface TopicItem {
  id: string;
  text: string;
  type: TopicKind;
  upvotes: number;
  hasVoted?: boolean;
}

export interface VoteResult {
  nominee: ProfileSearchResult;
  votesCount: number;
}

export interface ShapeResult {
  topicText: string;
  topicType: TopicKind;
  topicAction: TopicAction;
  upvotes: number;
  speakerXHandle?: string | null;
}

export interface UniversalShareProps {
  isOpen: boolean;
  onClose: () => void;
  podcast: Podcast;
  initialStep?: "vote" | "shape" | "rally";
  initialNominee?: ProfileSearchResult;
}
```

- [ ] **Step 2: Create constants file**

```typescript
// components/podcast/v3/universal-share/constants.ts
import type { ToneType } from "./types";

export const TONES: { id: ToneType; label: string; emoji: string }[] = [
  { id: "casual", label: "Casual", emoji: "💬" },
  { id: "hype", label: "Hype", emoji: "🔥" },
  { id: "thoughtful", label: "Thoughtful", emoji: "🤔" },
];

export const SHARE_HEADLINES = [
  "Important conversations don't happen by accident",
  "Don't let your friends miss this",
  "Champion dialogue that matters",
  "Turn your vote into real impact",
  "One share reaches ~200 people on average",
];
```

- [ ] **Step 3: Create shareMessageUtils**

Build message generation functions that take tone, included items (voter count, topic, question), and context (nominee name, podcast name, handles) to produce share text. Reference the pattern in `pages/podcasts/nominate.tsx:1540-1576` for tone-based message generation (note: that file has 4 tones including `data-driven` — we intentionally use only 3 per spec). Also add `getShareUrl()` helper based on `V3ShareModal.tsx:48-73`.

```typescript
// components/podcast/v3/universal-share/shareMessageUtils.ts
import type { ToneType, VoteResult, ShapeResult } from "./types";
import type { Podcast } from "@/interfaces/podcast";

interface ShareMessageOptions {
  tone: ToneType;
  podcast: Podcast;
  voteResult?: VoteResult | null;
  shapeResult?: ShapeResult | null;
  includeVoterCount: boolean;
  includeTopic: boolean;
  includeQuestion: boolean;
}

export function generateShareMessage(options: ShareMessageOptions): string {
  // Build message based on tone and included items
  // Casual: "I just voted for @handle to go on @podcast..."
  // Hype: "🔥 Just voted for @handle..."
  // Thoughtful: "I'd love to see @name discuss..."
  // Include voter count, topic, question based on toggles
  // Always end with share URL
}

export function getShareUrl(podcast: Podcast, nomineeXHandle?: string): string {
  const base = typeof window !== "undefined" ? window.location.origin : "https://dlogos.xyz";
  if (nomineeXHandle) {
    const handle = nomineeXHandle.replace(/^@/, "").toLowerCase();
    return `${base}/podcasts/${podcast.slug}/guests/${handle}`;
  }
  return `${base}/podcasts/${podcast.slug}`;
}
```

- [ ] **Step 4: Commit**

```bash
git add components/podcast/v3/universal-share/types.ts components/podcast/v3/universal-share/constants.ts components/podcast/v3/universal-share/shareMessageUtils.ts
git commit -m "feat(universal-share): add types, constants, and message utils"
```

---

## Task 2: Stepper, Header, and Shared UI

**Files:**
- Create: `components/podcast/v3/universal-share/UniversalShareStepper.tsx`
- Create: `components/podcast/v3/universal-share/UniversalShareHeader.tsx`
- Create: `components/podcast/v3/universal-share/ShareButtons.tsx`
- Create: `components/podcast/v3/universal-share/ConfettiOverlay.tsx`

- [ ] **Step 1: Build the stepper component**

3 dots with labels (Vote / Shape / Rally) connected by lines. Props: `currentStep` and `completedSteps`. Reference the spec header row section for exact styling.

```typescript
// UniversalShareStepper.tsx
interface StepperProps {
  currentStep: "vote" | "shape" | "rally";
  completedSteps: Set<"vote" | "shape">;
}
```

Dots:
- Inactive: `w-[7px] h-[7px] rounded-full bg-[#2a2a2a]`
- Active: `bg-white shadow-[0_0_6px_rgba(255,255,255,0.4)]`
- Done: `bg-green-400`

Labels: `text-[9px]`, active `text-white font-semibold`, done `text-green-400`, inactive `text-[#444]`

Lines: `flex-1 h-px bg-[#222]`

- [ ] **Step 2: Build the header component**

Wraps stepper + close button in header row, plus title block below.

```typescript
// UniversalShareHeader.tsx
interface HeaderProps {
  currentStep: "vote" | "shape" | "rally";
  completedSteps: Set<"vote" | "shape">;
  title: string;
  subtitle: string;
  onClose: () => void;
}
```

Layout: `flex items-center justify-between` for stepper + X, then title block below with `font-author font-bold text-[17px]` and subtitle `text-[11px] text-[#666]`.

- [ ] **Step 3: Build ShareButtons row**

Reusable social share buttons used in all interstitials and Rally step. Reference `V3ShareModal.tsx:20-37` for the SVG icons (XIcon, WhatsAppIcon, FacebookIcon, TelegramIcon, etc). Accept `shareUrl`, `shareText`, and `onCopy` callback.

```typescript
// ShareButtons.tsx
type SharePlatform = "x" | "whatsapp" | "facebook" | "telegram" | "copy" | "native";

interface ShareButtonsProps {
  shareUrl: string;
  shareText: string;
  platforms?: SharePlatform[];  // defaults to ["x", "whatsapp", "copy", "native"]
  size?: "sm" | "md";  // sm=w-[38px] for Rally "other", md=w-[42px] for interstitials
}
```

Default platforms for interstitials: `["x", "whatsapp", "copy", "native"]`. Rally "other" row uses: `["whatsapp", "facebook", "telegram", "native"]` with `size="sm"`.

- [ ] **Step 4: Build ConfettiOverlay**

CSS-only confetti using radial gradients and `translateY` keyframes. Applied as a `position: relative` wrapper with `::before` and `::after` pseudo-elements. Colors: gold `#d4a843`, purple `#a78bfa`, teal `#5eead4`, green `#4ade80`. Duration: 3s ease-out.

```typescript
// ConfettiOverlay.tsx
export function ConfettiOverlay({ children }: { children: React.ReactNode }) {
  // Wrapper div with confetti CSS animation classes
}
```

Use a CSS module or inline style object for the keyframes (since Tailwind can't do radial gradient background-image animations). Reference the spec animation table.

- [ ] **Step 5: Commit**

```bash
git add components/podcast/v3/universal-share/UniversalShareStepper.tsx components/podcast/v3/universal-share/UniversalShareHeader.tsx components/podcast/v3/universal-share/ShareButtons.tsx components/podcast/v3/universal-share/ConfettiOverlay.tsx
git commit -m "feat(universal-share): add stepper, header, share buttons, confetti"
```

---

## Task 3: Speaker Carousel and Topics List

**Files:**
- Create: `components/podcast/v3/universal-share/SpeakerCarousel.tsx`
- Create: `components/podcast/v3/universal-share/TopicsList.tsx`

- [ ] **Step 1: Build SpeakerCarousel**

Horizontal scrolling row of nominee chips. Each chip shows avatar (using `GoldRingAvatar` from `@/components/v3` when selected), name, and gold vote count. Label: "Trending nominations".

```typescript
// SpeakerCarousel.tsx
import type { V3Nominee } from "../types";

interface SpeakerCarouselProps {
  nominees: V3Nominee[];
  selectedXHandle?: string | null;
  onSelect: (nominee: V3Nominee) => void;
}
```

Scroll container: `overflow-x-auto scrollbar-hide scroll-snap-type-x-mandatory gap-[10px]`. Each chip: `scroll-snap-align-start`, avatar `w-11 h-11`, name `text-[9px]`, vote count `text-[9px] text-dld-gold2`. Selected chip: gold gradient ring via `GoldRingAvatar`, name `text-white`. Use `getHighResTwitterAvatar()` from `utils/utils.ts` for images.

- [ ] **Step 2: Build TopicsList**

Upvotable topic/question rows with proper icons. Used in Step 2 (both variants).

```typescript
// TopicsList.tsx
import type { TopicItem } from "./types";

interface TopicsListProps {
  topics: TopicItem[];
  onUpvote: (topicId: string) => void;
  votedIds: Set<string>;
  label: string;  // "or upvote existing questions for this guest:" etc.
}
```

Each row: `ChevronUp` icon (lucide) for upvote arrow — `text-[#444]` default, `text-dld-violet` when voted. Count `text-[10px]`. Type icon: `HelpCircle` (`text-cyan-500`) for questions, `Lightbulb` (`text-amber-500`) for topics — matching `V3TopicsQuestions.tsx:194-197` (use the curated section colors, NOT the fan-submitted section at lines 254-256 which uses different colors). Text: `text-[12px] text-gray-400`.

- [ ] **Step 3: Commit**

```bash
git add components/podcast/v3/universal-share/SpeakerCarousel.tsx components/podcast/v3/universal-share/TopicsList.tsx
git commit -m "feat(universal-share): add speaker carousel and topics list"
```

---

## Task 4: Step Vote + Step Vote Share

**Files:**
- Create: `components/podcast/v3/universal-share/StepVote.tsx`
- Create: `components/podcast/v3/universal-share/StepVoteShare.tsx`

- [ ] **Step 1: Build StepVote**

Guest nomination form. Contains: avatar row (placeholder `?` → `GoldRingAvatar` + `BlinkerArrow` + `PodcastGradientBorder`), search input with debounced profile search, `SpeakerCarousel`, "why great" textarea, "🪄 Vote" CTA, "Skip for now" link.

```typescript
// StepVote.tsx
interface StepVoteProps {
  podcast: Podcast;
  nominees: V3Nominee[];
  onVote: (result: VoteResult) => void;
  onSkip: () => void;
}
```

Profile search: same pattern as `GuestSuggestionModalV2.tsx:136-164` — debounced 300ms, hit `/api/v2/profiles/search`, show dropdown results. Vote submission: `POST /api/v2/podcasts/{id}/nominations/{xHandle}/signatures` — same as `GuestSuggestionModalV2.tsx:191-318`.

Search icon: `Search` from lucide (`text-gray-400`). CTA uses `Wand2` from lucide. `BlinkerArrow` from `@/components/ui/atoms/blinker-arrow/BlinkerArrow`.

- [ ] **Step 2: Build StepVoteShare**

Confirmation interstitial. Shows `ConfettiOverlay`, green check circle, "Vote recorded!", nominee → podcast names, vote count, `ShareButtons`, "Suggest topics and questions" CTA.

```typescript
// StepVoteShare.tsx
interface StepVoteShareProps {
  podcast: Podcast;
  voteResult: VoteResult;
  onContinue: () => void;
}
```

Avatar row: `GoldRingAvatar` (nominee initials) → `BlinkerArrow` → `PodcastGradientBorder`. Share message: "I just voted for {name} to appear on {podcast}...". Uses `getShareUrl()` from `shareMessageUtils.ts`.

- [ ] **Step 3: Commit**

```bash
git add components/podcast/v3/universal-share/StepVote.tsx components/podcast/v3/universal-share/StepVoteShare.tsx
git commit -m "feat(universal-share): add vote step and vote share interstitial"
```

---

## Task 5: Step Shape + Step Shape Share

**Files:**
- Create: `components/podcast/v3/universal-share/StepShape.tsx`
- Create: `components/podcast/v3/universal-share/StepShapeShare.tsx`

- [ ] **Step 1: Build StepShape**

Two variants based on `voteResult` prop:
- **Guest-specific (2a):** title "What should {firstName} discuss?", avatar row with gold→purple, topics filtered by `speaker_x_handle`, placeholder "What would you ask {firstName}?"
- **General (2b):** title "What should {podcast.name} cover next?", centered podcast image only, all podcast-level topics, placeholder "Ask a question or suggest a topic…"

```typescript
// StepShape.tsx
interface StepShapeProps {
  podcast: Podcast;
  voteResult?: VoteResult | null;  // null = general mode (2b)
  onShape: (result: ShapeResult) => void;
  onSkip: () => void;
}
```

Topic submission: `POST /api/v2/topics` with `{ title: topicText, podcast_id, speaker_x_handle }` (field name is `title`, not `text` — per `CreateTopicSchema`). Auto-classifies type. Upvote: `POST /api/v2/topics/{id}/votes`. Fetch existing topics via SWR: `GET /api/v2/topics?podcast_id={id}&speaker_x_handle={handle}&sort=most_upvoted&limit=5`.

Uses `TopicsList` component. `Lightbulb` and `HelpCircle` icons for type indication.

- [ ] **Step 2: Build StepShapeShare**

Confirmation interstitial. Dynamic copy:
- `topicAction === "submitted"` + `topicType === "question"` → "Question submitted!"
- `topicAction === "submitted"` + `topicType === "statement"` → "Topic submitted!"
- `topicAction === "upvoted"` + `topicType === "question"` → "Question upvoted!"
- `topicAction === "upvoted"` + `topicType === "statement"` → "Topic upvoted!"

Share prompt: guest-specific → "Share to get your question answered", general → "Share to get your topic covered".

```typescript
// StepShapeShare.tsx
interface StepShapeShareProps {
  podcast: Podcast;
  shapeResult: ShapeResult;
  voteResult?: VoteResult | null;
  onContinue: () => void;
}
```

- [ ] **Step 3: Commit**

```bash
git add components/podcast/v3/universal-share/StepShape.tsx components/podcast/v3/universal-share/StepShapeShare.tsx
git commit -m "feat(universal-share): add shape step and shape share interstitial"
```

---

## Task 6: OG Preview Card + Customize Panel

**Files:**
- Create: `components/podcast/v3/universal-share/OGPreviewCard.tsx`
- Create: `components/podcast/v3/universal-share/CustomizePanel.tsx`

- [ ] **Step 1: Build OGPreviewCard**

SEO preview card for Rally step. Dark gradient bg with decorative purple + gold radial glows. Shows `PodcastGradientBorder` podcast artwork, name in `font-author font-bold`, "Help shape the next episode" in `text-dld-violet`, stats row (★ votes gold, ▲ topics teal), URL bar.

```typescript
// OGPreviewCard.tsx
interface OGPreviewCardProps {
  podcast: Podcast;
  totalVotes?: number;
  totalTopics?: number;
}
```

- [ ] **Step 2: Build CustomizePanel**

Collapsible panel with `AnimatePresence`. Toggle button: `Pencil` icon (lucide, `text-dld-gold2`) + "Customize" + `ChevronDown`/`ChevronUp`. Expanded content: tone selector (pills from `TONES` constant) + include toggles (voter count, topic, question, why it matters) with gold checkboxes.

```typescript
// CustomizePanel.tsx
import type { ToneType } from "./types";

interface CustomizePanelProps {
  selectedTone: ToneType;
  onToneChange: (tone: ToneType) => void;
  includeVoterCount: boolean;
  includeTopic: boolean;
  includeQuestion: boolean;
  includeWhyItMatters: boolean;
  onToggle: (key: "voterCount" | "topic" | "question" | "whyItMatters") => void;
  // Preview data
  voterCount?: number;
  topicPreview?: string;
  questionPreview?: string;
}
```

Tone pills: selected `bg-dld-gold2/20 border-dld-gold2/50 text-dld-gold2`, unselected `border-[#222] text-[#666]`. Checkboxes: gold `border-dld-gold2 bg-dld-gold2/30` with `Check` icon when checked.

- [ ] **Step 3: Commit**

```bash
git add components/podcast/v3/universal-share/OGPreviewCard.tsx components/podcast/v3/universal-share/CustomizePanel.tsx
git commit -m "feat(universal-share): add OG preview card and customize panel"
```

---

## Task 7: Step Rally

**Files:**
- Create: `components/podcast/v3/universal-share/StepRally.tsx`

- [ ] **Step 1: Build StepRally**

Left-aligned layout. Contains:
1. **Recap card** — "YOUR DIALOGOS IMPACT" label, rows for nomination (★ gold) and topic (▲ teal), conditional on which steps were completed
2. **Customize panel** — collapsible tone + includes
3. **Editable message + OG card** — connected in one bordered container. Message area is a `Textarea` (or div switching to textarea on edit click), OG card below with no gap
4. **"Rally on X"** CTA — purple gradient with XIcon
5. **Copy link** row
6. **SHARE_HEADLINE** — random from `SHARE_HEADLINES`, `text-[11px] text-[#777] italic text-center`
7. **Other share buttons** — left-aligned row (WhatsApp, Facebook, Telegram, native)
8. **"Done"** — centered

```typescript
// StepRally.tsx
interface StepRallyProps {
  podcast: Podcast;
  voteResult?: VoteResult | null;
  shapeResult?: ShapeResult | null;
  onDone: () => void;
}
```

Uses `CustomizePanel`, `OGPreviewCard`, `ShareButtons`, `shareMessageUtils.generateShareMessage()`. Share URL from `getShareUrl()`. Social share handlers: same patterns as `V3ShareModal.tsx:179-205` (open X intent, WhatsApp, etc).

- [ ] **Step 2: Commit**

```bash
git add components/podcast/v3/universal-share/StepRally.tsx
git commit -m "feat(universal-share): add rally step with customize and share"
```

---

## Task 8: Parent Controller (UniversalShare)

**Files:**
- Create: `components/podcast/v3/universal-share/UniversalShare.tsx`

- [ ] **Step 1: Build the parent controller**

State machine managing `currentStep`, results from each step, and step navigation. Portal + backdrop + responsive shell (desktop centered modal / mobile bottom sheet). Body scroll lock. ESC key handler. All patterns from `V3ShareModal.tsx:306-382`.

```typescript
// UniversalShare.tsx
export function UniversalShare({ isOpen, onClose, podcast, initialStep, initialNominee }: UniversalShareProps) {
  const [currentStep, setCurrentStep] = useState<UniversalShareStep>("vote");
  const [completedSteps, setCompletedSteps] = useState<Set<"vote" | "shape">>(new Set());
  const [voteResult, setVoteResult] = useState<VoteResult | null>(null);
  const [shapeResult, setShapeResult] = useState<ShapeResult | null>(null);
  // ... portal, scroll lock, ESC, responsive shell
  // Render the correct step component based on currentStep
}
```

**Step transitions:**
- Vote → `onVote` → vote-share
- vote-share → "Suggest topics" → shape
- Vote → "Skip for now" → shape (with `voteResult = null` → triggers 2b general mode)
- shape → `onShape` → shape-share
- shape → "Skip for now" → rally
- shape-share → "Final Step" → rally
- rally → "Done" → `onClose()`

Desktop wrapper: `hidden sm:flex fixed inset-0 items-center justify-center`, inner `motion.div` with `max-w-md w-full rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-dld-white/10`.

Mobile wrapper: `sm:hidden fixed inset-x-0 bottom-0 rounded-t-2xl`, slide-up `motion.div`, drag handle.

Handle `initialStep` prop: if set, initialize `currentStep` to the given step. If `initialStep="shape"`, start in general mode (2b, no guest context). If `initialStep="rally"`, skip directly to rally with empty recap.

Reset all state when `isOpen` changes to `false`.

- [ ] **Step 2: Create barrel export**

```typescript
// components/podcast/v3/universal-share/index.ts
export { UniversalShare } from "./UniversalShare";
export type { UniversalShareProps } from "./types";
```

- [ ] **Step 3: Commit**

```bash
git add components/podcast/v3/universal-share/UniversalShare.tsx components/podcast/v3/universal-share/index.ts
git commit -m "feat(universal-share): add parent controller with step state machine"
```

---

## Task 9: Wire into Podcast Page

**Files:**
- Modify: `components/podcast/v3/V3PodcastPage.tsx`

- [ ] **Step 1: Add temporary trigger and mount UniversalShare**

Add a `useState` for `showUniversalShare` and a temporary "Shape this podcast" button somewhere visible (e.g. near the existing share button or in the hero). Import and render `UniversalShare` alongside the existing `V3ShareModal` (don't replace it yet).

At the top of `V3PodcastPage.tsx`, add:
```typescript
import { UniversalShare } from "@/components/podcast/v3/universal-share";
```

Add state:
```typescript
const [showUniversalShare, setShowUniversalShare] = useState(false);
```

Add the button somewhere visible in the hero area (near the existing share/nominate buttons around line 993):
```tsx
<button
  onClick={() => setShowUniversalShare(true)}
  className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-dld-violet to-purple-700 text-white rounded-xl font-author font-semibold text-sm hover:opacity-90 transition-opacity"
>
  <Wand2 className="w-4 h-4" />
  Shape this podcast
</button>
```

Render the modal (after the existing `V3ShareModal` around line 1300):
```tsx
<UniversalShare
  isOpen={showUniversalShare}
  onClose={() => setShowUniversalShare(false)}
  podcast={podcast}
/>
```

- [ ] **Step 2: Test manually**

Run: `npm run dev`
Navigate to any v3 podcast page, click "Shape this podcast", verify:
- Modal opens with Vote step
- Stepper shows Vote/Shape/Rally
- Can search for a guest, see carousel
- Can skip through steps
- Mobile bottom sheet works on narrow viewport
- ESC and backdrop click close the modal

- [ ] **Step 3: Run type check**

Run: `npx tsc --noEmit`
Expected: No new type errors

- [ ] **Step 4: Commit**

```bash
git add components/podcast/v3/V3PodcastPage.tsx
git commit -m "feat(universal-share): wire into podcast page with temporary trigger"
```

---

## Notes for Implementer

### V3 Design System — CRITICAL
**All interior styling must follow V3 design tokens, NOT the mockup's hardcoded dark values.** The mockup used `#151515`, `#282828`, `#0f0f0f` for prototyping speed. The real implementation uses the token system:

| What | Mockup (DON'T USE) | V3 System (USE THIS) |
|------|--------------------|-----------------------|
| Card bg | `bg-[#151515]` | `bg-white dark:bg-dld-white/[0.03]` + `dark:backdrop-blur-sm` |
| Borders | `border-[#282828]` | `border-gray-200 dark:border-dld-white/10` |
| Input bg | `bg-[#151515]` | `bg-gray-50 dark:bg-white/[0.06]` |
| Hover bg | n/a | `dark:hover:bg-dld-white/[0.05]` |
| Hover border | n/a | `hover:border-gray-300 dark:hover:border-dld-white/20` |
| Primary btn | gradient | `bg-dld-violet text-white font-author active:scale-95` |
| Voted state | custom | `bg-dld-violet/20 text-dld-violet border-dld-violet/30` |
| Active pill | custom gold | `bg-dld-violet/15 text-dld-violet border-dld-violet/30` |
| Text primary | `#fff` | `text-gray-900 dark:text-white` |
| Text secondary | `#666` | `text-gray-500 dark:text-gray-400` |
| Text tertiary | `#444` | `text-gray-400 dark:text-gray-600` |
| Card shadow | none | `shadow-sm dark:shadow-none` |

Use `GlassCard` component or match its exact pattern for all card-like containers. Use `V3SearchInput` for search fields. Use V3 filter pill pattern for tone selector pills.

### Key Files to Reference
- **V3 Design System:** `components/v3/V3Primitives.tsx` — `GoldRingAvatar`, `PodcastGradientBorder`, `GlassCard`, `V3SearchInput`
- **Card pattern:** `V3TopicsQuestions.tsx` topic cards, `V3NominationLeaderboard.tsx` nominee cards — same `GlassCard` base
- **Upvote pattern:** `V3TopicsQuestions.tsx:194-197` (curated section, NOT fan section at 254-256) — `Lightbulb` amber, `HelpCircle` cyan
- **Button pattern:** `V3Hero.tsx:285-291` — primary button with `gradient-btn` class, `font-author`, `active:scale-95`
- **Filter pills:** `V3TopicsQuestions.tsx:9-18` — active/inactive pill pattern
- **Modal shell:** `V3ShareModal.tsx:306-382` — portal, scroll lock, ESC, desktop/mobile responsive
- **Guest search:** `GuestSuggestionModalV2.tsx:136-164` — debounced profile search, dropdown results
- **Activity icons:** `V3ActivityFeed.tsx:13-15` — vote=`Wand2`, topic=`Lightbulb`, question=`HelpCircle`
- **Share tones:** `pages/podcasts/nominate.tsx:84-139` — TONES and SHARE_HEADLINES (note: we use 3 tones, not 4)

### API Endpoints
- `GET /api/v2/profiles/search?name={q}&limit=8` — profile search
- `POST /api/v2/podcasts/{id}/nominations/{xHandle}/signatures` — cast vote
- `GET /api/v2/topics?podcast_id={id}&speaker_x_handle={handle}&sort=most_upvoted&limit=5` — fetch topics
- `POST /api/v2/topics` — create topic `{ title: topicText, podcast_id, speaker_x_handle }`
- `POST /api/v2/topics/{id}/votes` — upvote topic

### Auth
- Voting requires shallow login (email-only)
- Topic creation requires deep login
- Use `useAuthState()` hook and `getFEAccessToken()` from existing auth patterns
- Wrap API calls in auth check; if not authenticated, trigger auth dialog

### SWR Data
- Nominations for carousel: pass `nominations` prop down or use SWR key `nominations-{podcastId}`
- Topics: fetch inside `StepShape` with SWR, keyed by `topics-{podcastId}-{speakerXHandle}`
- Always include `keepPreviousData: true` per CLAUDE.md

### Avatar Sizing
`GoldRingAvatar` sizes: `sm`=32px, `md`=40px, `lg`=48px, `xl`=64px. Use `lg` for avatar row (closest to mockup 52px). Use `sm` for carousel chips.

### Two Nominee Types
- `V3Nominee` (from `components/podcast/v3/types.ts`) — carousel, has `rank`, `voteCount`, `xHandle`
- `ProfileSearchResult` (from local `types.ts`) — search results, has `x_handle`, `first_name`
- Carousel selection: convert `V3Nominee` → `ProfileSearchResult` for vote flow

### Deferred (out of scope for MVP)
- Share tracking endpoints — don't exist yet
- `?action=shape` URL entry point
- `data-driven` tone

### Visual Prototype
- HTML mockup at `.superpowers/brainstorm/45464-1774313266/universal-share-v3.html`
- **Mockup is for UX flow reference only** — styling must follow V3 tokens, not mockup colors
