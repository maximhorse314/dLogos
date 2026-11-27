# Nomination Section Headers — Standardize with V3 Pattern

**Date:** 2026-04-28
**Branch:** feature/bld-1957
**Status:** Spec — pending user review

## Goal

Bring the nomination page (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`) section headers into parity with the V3 podcast page pattern: every section gets a heading, optional subheading, optional right-side CTA, and a sticky-on-scroll collapsed state. Where a nomination section has no subheading today, none is added.

## Non-goals

- Adding subheadings to sections that don't have one today (context, updates, related, etc.).
- Making nomination sections collapsible — V3 uses click-to-collapse; nomination sections stay always-open.
- Refactoring section bodies, admin controls UX, or any data flow beyond the header swap and the two new public CTAs.
- Building a new admin tool for nomination embedded media.

## Source pattern: `V3SectionHeader`

[`components/podcast/v3/V3SectionHeader.tsx`](../../../../components/podcast/v3/V3SectionHeader.tsx) already provides:

- Title + optional subtitle + optional `rightContent`.
- Sticky on scroll at `md:top-[47px]` (sits below the section nav).
- Title shrinks `text-3xl sm:text-4xl` → `text-xl sm:text-2xl` when stuck.
- Subtitle hides when stuck.
- `rightContent` stays right-aligned and scales `0.88` when stuck.
- Mobile: `rightContent` repositions below the title when not stuck.

It is already shared infra — `CommunityHighlightsV2` uses it.

## Approach

**Extend `V3SectionHeader` with two opt-in props, then reuse it across nomination sections.** Avoids duplication, keeps existing V3 callers untouched, and lets nomination sections keep their existing always-open + admin-editable-heading behavior.

### Changes to `V3SectionHeader`

```ts
interface V3SectionHeaderProps {
  title: string;
  subtitle?: React.ReactNode;        // widened from string → ReactNode (for catalysts rotating subtext)
  badge?: React.ReactNode;
  rightContent?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;

  // NEW
  collapsible?: boolean;             // default true; when false, hides chevron and disables click-to-toggle
  titleNode?: (isStuck: boolean) => React.ReactNode;
  // ^ when supplied, replaces the inner <h2> rendering; receives isStuck so the
  //   caller can swap font sizes (matches V3's own 4xl ↔ 2xl behavior).
}
```

Existing call sites (`V3TopicsQuestions`, `V3NominationLeaderboard`, `V3SpotlightEpisode`, `V3LatestEpisodes`, `V3SimilarPods`, `V3DataInsights`, `V3DiveDeeper`, `V3CommunityLeaderboard`, `CommunityHighlightsV2`) keep working — both new props are optional.

### Changes to nomination sections

Each section's existing `<div className="flex items-center justify-between"><EditableSectionHeading ... /> {adminControls}</div>` block is replaced with a `<V3SectionHeader collapsible={false}>` wrap. The body that follows the header stays inside the wrap as `children`.

`EditableSectionHeading` already accepts a `className` prop — we use it to swap heading sizes based on `isStuck`:

```tsx
<V3SectionHeader
  title={defaultTitle}                       // fallback when stuck — used for accessible label / page-search
  subtitle={existingSubtitleOrUndefined}     // omitted entirely if section has no subtitle today
  collapsible={false}
  titleNode={(isStuck) => (
    <EditableSectionHeading
      ref={headingRef}
      defaultTitle={defaultTitle}
      customTitle={customTitle}
      onSave={onSaveHeading}
      className={isStuck ? "text-xl sm:text-2xl" : undefined /* defaults to text-2xl sm:text-4xl */}
    />
  )}
  rightContent={
    <div className="flex items-center gap-2">
      {publicCTA /* only on shape + voices */}
      {adminControlsNode}
    </div>
  }
>
  {existingBody}
</V3SectionHeader>
```

Section-by-section breakdown:

| Section file | Default title | Subtitle (existing only) | Public CTA |
|---|---|---|---|
| [`NominationContextSection.tsx`](../../../../components/nomination/NominationContextSection.tsx) | "The Case for This Conversation" | — | none |
| [`NominationEmbeddedMediaSection.tsx`](../../../../components/nomination/NominationEmbeddedMediaSection.tsx) (`voices`) | "What People Are Saying" | "Voices already speaking out in support of this conversation." | **"Submit Media"** |
| [`NominationCatalystsSection.tsx`](../../../../components/nomination/NominationCatalystsSection.tsx) | "Key Catalysts" | rotating subtext (ReactNode, requires `subtitle: ReactNode`) | none |
| [`NominationUpdatesSection.tsx`](../../../../components/nomination/NominationUpdatesSection.tsx) | "Updates" | — | none |
| [`ShapeDiscussionSection.tsx`](../../../../components/nomination/ShapeDiscussionSection.tsx) | "Shape What Gets Discussed" | "Suggest topics and questions you want covered" | **"Suggest a topic or question"** |
| [`NominationSupportersSection.tsx`](../../../../components/podcast/v2/NominationSupportersSection.tsx) | "Supporters" | (preserve current — none added) | none |
| [`RelatedNominations.tsx`](../../../../components/nomination/RelatedNominations.tsx) | (existing static h2) | — | none |
| `deep_dive` (inline `Card` block) | n/a — no header today | — | unchanged |

The `voices` section's existing **admin empty state** keeps its dashed-border block, but its inline title is replaced by the same `V3SectionHeader` wrapping; the empty-state body becomes `children`.

### Public CTAs

**Shape ("Suggest a topic or question")** — fires the existing `handleAddTopicOrQuestion` handler that the bottom button currently calls. No new behavior.

**Voices ("Submit Media")** — opens the existing `SubmitHighlightModal` (which is already a generic media submitter), with new props that scope the submission to the nomination. Auth-gated identically to Community Highlights: signed-out users get the auth dialog first, then the modal opens on completion.

Both CTAs use the violet gradient style already used by Community Highlights' "Submit Media" and the V3NominationLeaderboard's "Suggest a Guest":

```tsx
<button
  onClick={...}
  className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
>
  Suggest a topic or question  /  Submit Media
</button>
```

### Bottom CTA removal

Delete [`ShapeDiscussionSection.tsx:778-787`](../../../../components/nomination/ShapeDiscussionSection.tsx#L778-L787) — the gold "Suggest topic or question" button below the topics list. Its handler stays; it now fires from the section header instead.

## Submit-Media-from-nomination wiring

The current `SubmitHighlightModal` posts to `/api/v2/embedded-media/submit`, which **hardcodes** `show_on_podcast=true, show_on_speaker=false, show_on_nomination=false` and computes `order` against the podcast scope only. We extend the contract to support nomination scope without breaking the existing Community Highlights call.

### Schema ([`schemas/podcast.ts`](../../../../schemas/podcast.ts))

```ts
export const SubmitPodcastEmbeddedMediaSchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format"),
  asset_url: z.string().url("Invalid asset URL"),
  description: z.string().max(500).optional().nullable(),
  asset_type: z.enum(["media", "link"]).default("media"),

  // NEW (all optional; defaults preserve current Community Highlights behavior)
  speaker_x_handle: z.string().min(1).optional().nullable(),
  show_on_podcast: z.boolean().optional().default(true),
  show_on_speaker: z.boolean().optional().default(false),
  show_on_nomination: z.boolean().optional().default(false),
});
```

`speaker_x_handle` storage convention follows the existing convention in `podcast_embedded_media` (already used by `PodcastEmbeddedMediaManager`). We do not normalize the leading `@` here — caller passes whatever the rest of the page uses (the nomination page passes `formattedXHandle`, which is the dLogos `@`-prefixed canonical form).

### API ([`pages/api/v2/embedded-media/submit.ts`](../../../pages/api/v2/embedded-media/submit.ts))

1. Read the new fields out of `validationResult.data` with their defaults.
2. If `show_on_nomination` is true, require `speaker_x_handle` (return 400 otherwise) — a nomination-scoped submission without a speaker handle has no nomination to attach to.
3. **Order computation:** compute `resolvedOrder` from the most specific scope:
   - If `show_on_nomination`: count rows with the same `podcast_id` + `speaker_x_handle` + `show_on_nomination=true` + `asset_type`.
   - Else if `show_on_speaker`: count rows with the same `podcast_id` + `speaker_x_handle` + `show_on_speaker=true` + `asset_type`.
   - Else (default — Community Highlights path): existing podcast-scope count.
4. Insert with `show_on_podcast`, `show_on_speaker`, `show_on_nomination` from the input (after defaulting), and `speaker_x_handle` from the input (or `null`).

The existing rate-limit (`5/min`) and auth handling are unchanged.

### `SubmitHighlightModal` component ([`components/podcast/v3/SubmitHighlightModal.tsx`](../../../../components/podcast/v3/SubmitHighlightModal.tsx))

Add four optional props; pass them to the POST body when present. UI strings remain "Submit Media" / "Submit a Highlight" — no copy churn for Community Highlights. The auth dialog title can take an optional override prop so the nomination caller can say "Sign in to submit media" instead of "Sign in to submit a highlight" — but if too small to bother, the spec leaves the default copy.

```ts
interface SubmitHighlightModalProps {
  isOpen: boolean;
  onClose: () => void;
  podcastId: string;
  podcastName: string;
  onSuccess?: () => void;

  // NEW (all optional; defaults preserve current behavior)
  speakerXHandle?: string | null;
  showOnPodcast?: boolean;        // default true
  showOnSpeaker?: boolean;        // default false
  showOnNomination?: boolean;     // default false
}
```

### Nomination call site

In [`NominationEmbeddedMediaSection.tsx`](../../../../components/nomination/NominationEmbeddedMediaSection.tsx) the file currently has no auth state (it's admin-only today). Mirror Community Highlights:

- Import `useAuthState` and `AuthenticationDialog`.
- Add local state: `showSubmitModal`, `showAuthDialog`.
- `handleSubmitClick` → if `!userSignedIn`, set `showAuthDialog=true`; else set `showSubmitModal=true`.
- `handleAuthComplete(result?)` → close auth dialog; if `result` is truthy, open submit modal.
- Mount `<SubmitHighlightModal />` with `podcastId`, `podcastName`, `speakerXHandle={xHandle}`, `showOnPodcast={true}`, `showOnSpeaker={true}`, `showOnNomination={true}`, `onSuccess={() => onMediaUpdate?.()}`.
- Mount `<AuthenticationDialog />` with `title="Sign in to submit media"`.

## Sticky offset verification

V3SectionHeader uses `md:top-[47px]` to align with the V3 nav bar. The nomination page's `NominationSectionNav` is `sticky top-0` with `py-1.5` plus a row of pill buttons — visually similar to V3's. We will measure the actual height in-browser and either:
- Keep `md:top-[47px]` as-is if the heights match within a few pixels, or
- Add a `stickyOffset?: number` prop to V3SectionHeader so callers can override.

This is a small follow-up touch, not a blocker.

## File-level diff summary

| File | Change |
|---|---|
| `components/podcast/v3/V3SectionHeader.tsx` | Add `titleNode`, `collapsible`, widen `subtitle` to ReactNode |
| `components/nomination/NominationContextSection.tsx` | Wrap header in V3SectionHeader |
| `components/nomination/NominationEmbeddedMediaSection.tsx` | Wrap header; add Submit Media CTA + auth gate; mount SubmitHighlightModal |
| `components/nomination/NominationCatalystsSection.tsx` | Wrap header (subtitle = rotating ReactNode) |
| `components/nomination/NominationUpdatesSection.tsx` | Wrap header |
| `components/nomination/ShapeDiscussionSection.tsx` | Wrap header; add Suggest CTA in rightContent; **delete** bottom button (lines 778-787) |
| `components/podcast/v2/NominationSupportersSection.tsx` | Wrap header |
| `components/nomination/RelatedNominations.tsx` | Wrap header |
| `components/podcast/v3/SubmitHighlightModal.tsx` | Add 4 optional props, pass through to POST body |
| `schemas/podcast.ts` | Extend `SubmitPodcastEmbeddedMediaSchema` |
| `pages/api/v2/embedded-media/submit.ts` | Accept new fields; scope-aware order computation; insert show_on_* + speaker_x_handle |

## Testing

- **Manual / visual:** load a nomination page (`/podcasts/[slug]/guests/[xHandle]`) at desktop and mobile widths; scroll past each section and verify the sticky shrunken header appears, CTAs stay right-aligned and shrink, no chevron appears, no layout jump.
- **Manual:** click "Suggest a topic or question" from the sticky header — opens the same modal as the (now removed) bottom button.
- **Manual:** click "Submit Media" signed-out → auth dialog. Sign in, submit a tweet URL → toast confirms; refresh and verify the tweet appears in (a) the nomination's voices section, (b) the podcast page's Community Highlights, (c) the speaker's page if it lists embedded media.
- **Type-check:** `npx tsc --noEmit`.
- **Storybook:** verify any existing V3SectionHeader stories still render; add a story variant for `collapsible={false}` + `titleNode` if helpful (optional).
- **Regression:** Community Highlights' Submit Media flow (the original use of SubmitHighlightModal) still posts with `show_on_podcast=true, show_on_speaker=false, show_on_nomination=false`.

## Risks / open items

1. **Sticky-offset mismatch.** If `NominationSectionNav` is taller/shorter than V3's nav, the sticky header may overlap or have a gap. Mitigated by the optional `stickyOffset` escape hatch.
2. **Catalysts subtitle animation** — currently keyed off `subtextIndex` with `animate-in fade-in`. When passed as `subtitle` ReactNode it should animate identically; if it loses key-driven re-mounts, we keep the existing `<p key={subtextIndex}>` wrapper inside the ReactNode.
3. **Admin controls in `rightContent`** — some sections currently have inline admin buttons (e.g. catalysts has a "Add Catalyst" button next to the dropdown). When stuck, `rightContent` scales to 0.88 — verify admin pencil/dropdown still hits comfortably. If it gets crowded, we can move only the public CTA to `rightContent` and leave admin controls inline below the heading row, but plan to do the simple version first.
4. **`order` for nomination submissions** — recommendation is to count *only nomination-scoped* rows. If product later wants nomination-submitted media to also occupy a slot in the podcast's Community Highlights ordering, we revisit; for now the simple per-scope counter ships.
