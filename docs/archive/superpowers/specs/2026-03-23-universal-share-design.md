# UniversalShare Modal — Design Spec

## Overview

A 3-step engagement modal that guides fans through: **Vote → Shape → Rally**. Replaces scattered share modals with a unified flow that drives participation before sharing. Mobile-first bottom sheet / desktop centered modal.

**Visual prototype:** `.superpowers/brainstorm/45464-1774313266/universal-share-v3.html`

---

## V3 Design System Alignment

All styling follows the V3 design system tokens established across the podcast page. This section defines the shared patterns used throughout the modal.

### Card Pattern (GlassCard)
```
rounded-xl bg-white shadow-sm dark:shadow-none
dark:backdrop-blur-sm dark:bg-dld-white/[0.03]
border border-gray-200 dark:border-dld-white/10
```
With hover: `hover:border-gray-300 dark:hover:border-dld-white/20 transition-colors`

### Dark Mode Opacity Progression
- Card bg: `dark:bg-dld-white/[0.03]`
- Input bg: `dark:bg-white/[0.06]`
- Hover bg: `dark:bg-dld-white/[0.05]` → `dark:bg-dld-white/[0.08]` (stronger)
- Borders: `dark:border-dld-white/10` (standard) → `dark:border-dld-white/20` (hover)

### Text Hierarchy
- Primary: `text-gray-900 dark:text-white`
- Secondary: `text-gray-500 dark:text-gray-400`
- Tertiary: `text-gray-400 dark:text-gray-600`
- Accent: `text-dld-violet`, `text-dld-gold2`, `text-cyan-400`

### Button Patterns
- **Primary:** `bg-dld-violet text-white font-author font-medium rounded-lg px-4 py-2 text-sm active:scale-95 transition-all duration-200`
- **Filter pill active:** `bg-dld-violet/15 text-dld-violet border border-dld-violet/30 rounded-md px-3 py-1.5 text-xs font-medium`
- **Filter pill inactive:** `text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 border border-gray-200 dark:border-dld-white/10 rounded-md px-3 py-1.5 text-xs font-medium transition-colors`
- **Ghost/link:** `text-sm text-dld-violet hover:text-dld-violet/80 transition-colors`
- **Skip:** `text-gray-500 dark:text-gray-400 text-xs hover:text-gray-700 dark:hover:text-gray-300 transition-colors`

### Input Pattern
- Use `V3SearchInput` primitive from `components/v3/V3Primitives.tsx` for search
- Textarea: `bg-gray-50 dark:bg-white/[0.06] border border-gray-200 dark:border-dld-white/10 rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none focus:border-dld-violet/50 transition-colors`

### Upvote Button Pattern
- **Voted:** `bg-dld-violet/20 text-dld-violet border border-dld-violet/30 rounded-lg px-2 py-1.5 text-xs font-semibold`
- **Unvoted:** `bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10 rounded-lg px-2 py-1.5 text-xs font-semibold hover:text-gray-700 dark:hover:text-gray-300 transition-all`

### Icon Sizing
- Large: `w-4 h-4` (headers, CTAs)
- Standard: `w-3.5 h-3.5` (list items, pills)
- Small: `w-3 h-3` (metadata)

---

## Layout Structure

### Container
- **Desktop:** Centered modal, `max-w-md`, `rounded-2xl`, `bg-white dark:bg-[#090909]`, `border border-gray-200 dark:border-dld-white/10`, `shadow-2xl dark:shadow-none`, framer-motion scale+fade entrance
- **Mobile:** Bottom sheet, `rounded-t-2xl`, slide-up from bottom, drag handle at top (`w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full`)
- **Portal:** `createPortal` to `document.body`, body scroll lock when open, ESC to close
- **Backdrop:** `bg-black/50`

### Header Row (all steps)
```
[ ● Vote ─── ○ Shape ─── ○ Rally ]  [ ✕ ]
```
- Stepper sits **left of the close button** in the header row
- Padding: `px-5 pt-3 pb-2` (mobile), `px-6 pt-4 pb-3` (desktop)
- Step dots: `w-[7px] h-[7px] rounded-full`
  - Inactive: `bg-gray-200 dark:bg-dld-white/10`
  - Active: `bg-white shadow-[0_0_6px_rgba(255,255,255,0.4)]`
  - Done: `bg-green-400`
- Step labels: `text-[9px]`
  - Inactive: `text-gray-400 dark:text-gray-600`
  - Active: `text-gray-900 dark:text-white font-semibold`
  - Done: `text-green-400`
- Connector lines: `flex-1 h-px bg-gray-200 dark:bg-dld-white/10`
- Close button: `text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors`

### Title Block (below header, per-step)
- Title: `font-author font-bold text-[17px] text-gray-900 dark:text-white`
- Subtitle: `text-[11px] text-gray-500 dark:text-gray-400 mt-1`
- Padding: `px-5 pb-3` (mobile), `px-6 pb-4` (desktop)

---

## Step 1 — Vote

### Title
- **Header:** "Who should come on next?"
- **Subtitle:** "Nominate someone you'd love to hear on the {podcast.name}"

### Avatar Row
- Centered row with `gap-4`, `bg-gray-50 dark:bg-dld-white/[0.03]` background, `py-4 px-5`
- **Speaker placeholder** (before selection): `w-14 h-14 rounded-full border-2 border-dashed border-gray-300 dark:border-gray-600`, "?" in center `text-gray-400`
- **Speaker selected:** `GoldRingAvatar` size `lg` with gold glow
- **BlinkerArrow:** `BlinkerArrow` from `@/components/ui/atoms/blinker-arrow/BlinkerArrow`, size `"lg"`
- **Podcast:** `PodcastGradientBorder` with podcast image inside

### Search Input
- Use `V3SearchInput` primitive with `Search` icon (lucide, `w-4 h-4`)
- Placeholder: "Search by name or @handle…"
- Debounced search (300ms) against `/api/v2/profiles/search`
- Results dropdown: `GlassCard` pattern, profile avatar + name + @handle, click to select

### Speaker Carousel
- Label: "Trending nominations" — `text-[10px] uppercase tracking-wider text-gray-500 dark:text-gray-400`
- Horizontal scroll, `gap-3`, `overflow-x-auto scrollbar-hide`
- Each chip:
  - Avatar: `w-11 h-11 rounded-full`, ring `border-2 border-gray-200 dark:border-dld-white/10`, hover: gold ring
  - Selected: `GoldRingAvatar` size `sm`, name `text-gray-900 dark:text-white`
  - Name: `text-[9px] text-gray-500 dark:text-gray-400`, truncated
  - Vote count: `text-[9px] text-dld-gold2` (gold, number only)
- Tapping a chip pre-selects that nominee

### "Why great" Textarea
- Standard textarea with V3 input pattern
- Placeholder: "Why would they make a great guest?"
- `resize-none`

### CTA
- **Primary:** "🪄 Vote" — V3 primary button pattern with `Wand2` icon (lucide)
- **Secondary:** "Skip for now" — V3 skip pattern

---

## Post-Vote Share Interstitial

### Title
- **Header:** "Who should come on next?"
- **Subtitle:** "Share your vote and help them climb the leaderboard"

### Confirmation
- Subtle confetti animation (gold, purple, teal, green dots, `translateY` fall, 3s)
- Green check circle: `w-11 h-11 rounded-full bg-green-100 dark:bg-green-900/30`, `Check` icon `text-green-600 dark:text-green-400`
- "Vote recorded!" — `font-author font-bold text-sm text-gray-900 dark:text-white`
- "{displayName} → {podcast.name}" — `text-xs text-gray-500 dark:text-gray-400`
- "343 votes so far" — `text-[11px] text-green-600 dark:text-green-400`

### Share Row
- "Share to rally more support" — `text-xs text-gray-500 dark:text-gray-400`
- Social buttons: `w-11 h-11 rounded-full`
  - X: `bg-gray-900 dark:bg-white text-white dark:text-gray-900` — `XIcon` SVG
  - WhatsApp: `bg-[#25D366] text-white` — `WhatsAppIcon` SVG
  - Copy: `bg-gray-100 dark:bg-dld-white/5 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-dld-white/10` — `Copy` icon
  - More: `bg-dld-violet/15 text-dld-violet` — `Share2` icon, only if `navigator.share`

### CTA
- **Primary:** "Suggest topics and questions" — V3 primary button
- **No "Done"** on interstitials

---

## Step 2 — Shape

Two variants based on whether user nominated a guest in Step 1.

### Step 2a — Guest-Specific

#### Title
- **Header:** "What should {firstName} discuss?"
- **Subtitle:** "Suggest topics or questions for {firstName} on the {podcast.name}"

#### Avatar Row
- Same gold ring speaker → BlinkerArrow → purple ring podcast layout

#### Topic Input
- Textarea with V3 input pattern, placeholder: "What would you ask {firstName}?"
- Auto-classified as statement/question via `classifyTopicType()`
- `speaker_x_handle` set to the nominated guest's handle

#### Existing Topics List
- Label: "or upvote existing questions for this guest:" — `text-[10px] text-gray-500 dark:text-gray-400`
- Filtered by `speaker_x_handle` matching the nominated guest
- Each row uses `GlassCard` hover pattern:
  - Upvote button: V3 upvote button pattern (voted/unvoted), `ChevronUp` icon
  - Type icon: `HelpCircle` (`text-cyan-500`) for questions, `Lightbulb` (`text-amber-500`) for topics — per `V3TopicsQuestions.tsx:194-197`
  - Text: `text-sm text-gray-900 dark:text-white leading-snug`

### Step 2b — General (skipped Step 1)

#### Title
- **Header:** "What should {podcast.name} cover next?"
- **Subtitle:** "Suggest topics or questions for upcoming episodes"

#### Podcast Image
- Centered `PodcastGradientBorder` with podcast artwork

#### Topic Input
- Textarea, placeholder: "Ask a question or suggest a topic…"
- `speaker_x_handle` is `null`

#### Existing Topics List
- Label: "or upvote from the community:" — same styling
- Same row format

### CTA (both variants)
- **Primary:** "Shape" — V3 primary button
- **Secondary:** "Skip for now"

---

## Post-Shape Share Interstitial

### Confirmation
- Subtle confetti (same as post-vote)
- Dynamic copy:
  - New topic submitted: "Topic submitted!"
  - New question submitted: "Question submitted!"
  - Upvoted existing topic: "Topic upvoted!"
  - Upvoted existing question: "Question upvoted!"
- Shows topic/question text quoted in `text-sm text-gray-900 dark:text-white`
- Upvote count in `text-[11px] text-teal-600 dark:text-teal-400`

### Share prompt
- **2a (guest):** "Share to get your question answered"
- **2b (general):** "Share to get your topic covered"
- Same social button row

### CTA
- **Primary:** "Final Step: Rally Friends"

---

## Step 3 — Rally

All content is **left-aligned** (not centered like other steps).

### Title
- **Header:** "Rally your friends"
- **Subtitle:** "Every share gets this conversation closer to happening"

### Recap Card — "Your dialogos impact"
- Uses `GlassCard` pattern: `rounded-xl bg-white shadow-sm dark:shadow-none dark:backdrop-blur-sm dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-4`
- Label: "YOUR DIALOGOS IMPACT" — `text-[10px] uppercase tracking-wider text-gray-500 dark:text-gray-400`
- Rows:
  - `★` (`text-dld-gold2`) + "Nominated **{name}**" — `text-sm text-gray-900 dark:text-white`
  - `▲` (`text-teal-400`) + "Suggested **"{topic text}"**" — same styling
  - Only shows completed steps

### Customize Panel
- **Toggle button:** `Pencil` icon (`text-dld-gold2 w-3.5 h-3.5`) + "Customize" `text-sm font-medium text-gray-900 dark:text-white` + `ChevronDown`/`ChevronUp` — uses `GlassCard` hover pattern for the button container
- **Expanded panel** (collapsible, `AnimatePresence`):
  - Container: `GlassCard` pattern with `p-4`
  - **Tone selector:**
    - Label: "Tone" — `text-xs text-gray-500 dark:text-gray-400 font-medium`
    - Options as pills: `💬 Casual`, `🔥 Hype`, `🤔 Thoughtful`
    - Selected: V3 filter pill active pattern (`bg-dld-violet/15 text-dld-violet border border-dld-violet/30`)
    - Unselected: V3 filter pill inactive pattern
  - **Include toggles:**
    - Label: "Include in message" — `text-xs text-gray-500 dark:text-gray-400 font-medium`
    - Checkbox items: checked `border-dld-violet bg-dld-violet/20` with `Check` icon `text-white`, unchecked `border-gray-300 dark:border-gray-600`
    - Items: "Voter count", "Topic", "Question", "Why it matters"

### Share Message (editable, connected to SEO card)
- Label: "YOUR MESSAGE" — `text-[10px] uppercase tracking-wider text-gray-500 dark:text-gray-400`
- Wrapper: single `border border-gray-200 dark:border-dld-white/10 rounded-xl overflow-hidden` container
- **Top half — message:**
  - `bg-gray-50 dark:bg-dld-white/[0.03] p-3 text-sm text-gray-900 dark:text-white`
  - Pre-filled based on tone + included items
  - "✏️ edit" hint: `text-[10px] text-gray-400 dark:text-gray-600`
  - Editable: tapping enters edit mode (switches to `Textarea`)
- **Bottom half — OG preview card** (connected, no gap):
  - Dark gradient background (`linear-gradient(135deg, #1a0f2e, #0e0a1a, #150d22)`)
  - Decorative purple + gold radial glows
  - `PodcastGradientBorder` podcast artwork (64x64)
  - Podcast name in `font-author font-bold text-white`, "Help shape the next episode" in `text-dld-violet`
  - Stats: `★ {n} votes` (`text-dld-gold2`), `▲ {n} topics` (`text-teal-400`)
  - URL bar: `border-t border-gray-200 dark:border-dld-white/10`, `text-xs text-gray-500 dark:text-gray-400`

### Primary CTA
- "𝕏 Rally on X" — V3 primary button with `XIcon` inline

### Copy Link
- Row: `GlassCard` pattern (no hover), URL `text-xs text-gray-500 dark:text-gray-400 truncate` + "Copy" button `bg-gray-100 dark:bg-dld-white/5 rounded-lg px-3 py-1.5 text-xs font-medium`

### SHARE_HEADLINE
- Below copy link: randomly selected from `SHARE_HEADLINES` array (locked at mount)
- `text-[11px] text-gray-500 dark:text-gray-400 italic text-center`

### Other Share Options
- Row of circle buttons (left-aligned): WhatsApp, Facebook, Telegram, native share
- Sized `w-10 h-10 rounded-full`

### Done
- "Done" — V3 skip pattern, centered

---

## Design System Components Used

| Component | Source | Usage |
|-----------|--------|-------|
| `GoldRingAvatar` | `@/components/v3` | Speaker avatars (carousel, avatar row, recap) |
| `PodcastGradientBorder` | `@/components/v3` | Podcast artwork (avatar row, Step 2b, OG card) |
| `GlassCard` | `@/components/v3` | Cards, recap, search dropdown, customize panel |
| `V3SearchInput` | `@/components/v3` | Search field in Step 1 |
| `BlinkerArrow` | `@/components/ui/atoms/blinker-arrow` | Animated arrow between speaker → podcast |
| `Avatar` / `AvatarImage` / `AvatarFallback` | `@/components/ui/avatar` | Search result profiles |
| `Textarea` | `@/components/ui/textarea` | "Why great" and topic input |

## Lucide Icons

| Icon | Usage | Color |
|------|-------|-------|
| `Wand2` | Vote CTA button | `text-white` (on dld-violet bg) |
| `Search` | Search input prefix | `text-gray-400` |
| `Lightbulb` | Topic indicator | `text-amber-500` |
| `HelpCircle` | Question indicator | `text-cyan-500` |
| `ChevronUp` | Upvote arrow | unvoted `text-gray-500`, voted `text-dld-violet` |
| `Share2` | Native share button | `text-dld-violet` |
| `Copy` | Copy link button | `text-gray-500` |
| `Check` | Copied state, checkboxes | `text-green-400` / `text-white` |
| `X` | Close button | `text-gray-400` |
| `Pencil` | Customize button | `text-dld-gold2` |
| `Star` | Vote/nomination recap icon | `text-dld-gold2` |
| `ChevronDown` / `ChevronUp` | Customize toggle | `text-gray-400 dark:text-gray-500` |

## Color Tokens (V3 System)

| Token | Usage |
|-------|-------|
| `dld-gold1..3` | Speaker rings, gold gradient |
| `dld-gold2` | Gold accent text (vote counts, star icon, pencil) |
| `dld-violet` | Primary buttons, voted state, accent links |
| `dld-violet/15` | Active filter pill bg |
| `dld-violet/20` | Voted upvote bg |
| `dld-violet/30` | Active pill/voted borders |
| `dld-white/[0.03]` | Card backgrounds (dark mode) |
| `dld-white/[0.05]` | Hover bg (dark mode) |
| `dld-white/[0.06]` | Input bg (dark mode) |
| `dld-white/10` | Standard borders (dark mode) |
| `dld-white/20` | Hover borders (dark mode) |
| `teal-400` | Topic upvote indicators |
| `green-400` | Confirmations, done step dots |
| `cyan-500` | Question icon color |
| `amber-500` | Topic icon color |

## Typography

| Element | Font | Weight | Size | Classes |
|---------|------|--------|------|---------|
| Modal titles | Author | 700 | 17px | `font-author font-bold text-[17px]` |
| Subtitles | System | 400 | 11px | `text-[11px]` |
| Confirmation headings | Author | 700 | sm | `font-author font-bold text-sm` |
| CTAs | Author | 500 | sm | `font-author font-medium text-sm` |
| Body text | System | 400 | sm | `text-sm` |
| Labels | System | 500 | xs | `text-xs font-medium uppercase tracking-wider` |
| Small labels | System | 400 | [10px] | `text-[10px]` |
| Step labels | System | 400/600 | [9px] | `text-[9px]` |

---

## Data Flow

### Props
```typescript
interface UniversalShareProps {
  isOpen: boolean;
  onClose: () => void;
  podcast: Podcast;
  initialStep?: "vote" | "shape" | "rally";
  initialNominee?: ProfileSearchResult;
}
```

### State
```typescript
currentStep: "vote" | "vote-share" | "shape" | "shape-share" | "rally"
selectedProfile: ProfileSearchResult | null
whyGreat: string
topicText: string
selectedTopicId: string | null
topicAction: "submitted" | "upvoted" | null
selectedTone: "casual" | "hype" | "thoughtful"
includeVoterCount: boolean
includeTopic: boolean
includeQuestion: boolean
includeWhyItMatters: boolean
customShareMessage: string | null
```

### API Calls
- **Vote:** `POST /api/v2/podcasts/{id}/nominations/{xHandle}/signatures`
- **Topic:** `POST /api/v2/topics` with `{ title: topicText, podcast_id, speaker_x_handle }`
- **Upvote:** `POST /api/v2/topics/{id}/votes`
- **Share tracking:** Deferred (endpoints don't exist yet)

### Skip Behavior
- **Skip Step 1:** Jump to Step 2b (general topics, no guest context)
- **Skip Step 2:** Jump to Step 3 (Rally) — recap shows only completed steps
- **Close (✕):** Dismisses entire modal at any point

---

## Animation

| Element | Animation | Duration |
|---------|-----------|----------|
| Modal entrance (desktop) | `scale: 0.95→1, opacity: 0→1, y: 20→0` | 200ms |
| Mobile drawer | `y: 100%→0` | 300ms ease-out |
| Confetti (post-vote, post-shape) | `translateY(-20px→60px)`, `opacity: 0→1→0` | 3s ease-out |
| BlinkerArrow | via `BlinkerArrow` component | 4s pulse |
| Customize panel | `height: 0→auto, opacity: 0→1` | 300ms ease-in-out |
| Step transitions | Cross-fade between step content | 200ms |
| Button press | `active:scale-95` | 200ms |

---

## Responsive Behavior

- **Mobile (< sm):** Bottom sheet, drag handle, full-width, `max-h-[90vh]`, `pb-safe`
- **Desktop (≥ sm):** Centered modal with backdrop, `max-w-md`, `max-h-[90vh] overflow-y-auto`
- Speaker carousel: horizontal scroll, natural on mobile
- Customize panel: stacks vertically on both breakpoints

---

## Entry Point

Standalone component triggered from the podcast page:
- Temporary "Shape this podcast" button on V3PodcastPage hero
- Eventually replaces existing V3ShareModal
