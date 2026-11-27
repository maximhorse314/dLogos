# Playbook: design system

UI primitives come from shadcn in `components/ui/*` (CLAUDE.md §3 rule 10); App Router code
never imports from `components/**` except `components/ui/**`. Images are always
`next/image` (rule 11); the image proxy is retired (`imageUrlOr` / `renderableImage` replace it and unwrap old stored proxied URLs).

## Every component: an empty state and both themes

- **Empty state.** Every component that shows data has an empty state designed with it,
  coherent with the design system and the component's UI and UX:
  - the same frame as the filled component;
  - plain copy saying what will appear here and why it is empty;
  - the next action, where one exists;
  - never a blank box or a bare "No data";
  - the same footprint where it sits in a layout (no layout shift).
- **Light and dark.** Every component is built and checked in both the light and the dark
  theme. A signed-out visitor is always light (`SIGNED_OUT_LIGHT_SCRIPT`, `utils/authHint.ts`;
  `useSignedOutLightTheme`), so check dark signed in. When you work on an existing component that lacks a variant (light, dark or empty),
  tell the engineer, design the missing one yourself following the design system, show it
  (screenshots in both themes) and ask them to approve or reject it. An unapproved variant does
  not merge.
- **Enforcement.** Both rules apply to every new component. The engineer can waive one only
  explicitly, and the waiver is noted in the PR.

## Component Organization (Atomic Design)

- **Atoms** (`ui/atoms/`): Single-purpose elements (Button, Text, Avatar). Can compose other atoms.
- **Molecules** (`ui/molecules/`): 2-5 atoms combined (Comment, AvatarGroup).
- **Organisms** (`ui/organisms/`): Complex sections with state/logic (Navbar, SpeakerCard, Hero).
- **Layouts** (`ui/layouts/`): Page structures with slots.
- **Pages** (`ui/pages/`): Route-specific, data-connected.

Feature components live in `components/{feature}/` (not in `ui/`).

## Storybook

- Co-locate stories: `Component.stories.tsx` next to `Component.tsx`
- Always include `tags: ["autodocs"]`
- Title convention: `"Atoms/Button"`, `"Organisms/Cards/SpeakerCard"`
- Use Unsplash for mock images, mapper functions for data transforms
- Import from `@storybook/nextjs`

### V3 Avatar & Image Borders

Speakers/nominees always get a **gold gradient ring**: `bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]` with an inner `bg-white dark:bg-gray-950 p-[2px]` spacer. Fallback initials use the one person tile, the `person-initials` class (`styles/global.css`): the `from-amber-900/30 to-amber-800/20` gradient with `text-amber-900` ink in light and `text-dld-goldInk` in dark, above 5:1 across the gradient in both themes. Every person-initials fallback in `app/**` uses the class (a CSS module: `composes: person-initials from global`); never restate the gradient or the ink. Use `GoldRingAvatar` / `NomineeAvatar` (`app/_shared/primitives/avatars.tsx`) when possible.

Podcast artwork always gets a **purple gradient border**: `linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)` as an inline `background` style on a `rounded-xl p-[2px]` wrapper, with inner `rounded-[10px] p-[3px] bg-white dark:bg-[#0e0b16]` (`PodcastGradientBorder`, `app/_shared/primitives/avatars.tsx`).

**Every podcast mark in `app/**` is `ShowArtwork`** (`app/_shared/primitives/avatars.tsx`, decided 2026-10-15): the show's initials on an opaque violet tile inside the border above, with the artwork on top. Missing art, a placeholder URL and a failed load (hidden by `ImageFallbacks`) all show the tile, in the same box. `frameClassName` draws the border and sizes the whole mark (`h-14 w-14`); without it the tile fills a frame its caller draws (a hero's glow, a section's plate). `width` (+ `sizes` when responsive) sizes the image; `alt` names the mark, "" (the default) when the show's name is written beside it. Initials come from `initialsOf` (`app/_shared/lib/browseLogic.ts`, the browse person mark's rule: first letter or digit of the first two words, `?` when none) and scale with the box. A badge under 24 px (`width`) shows one larger initial, so it still reads (the dashboard pair badge, the progress banner's, the sidebar favourite's corner badge). On a surface dark in both themes (a banner, a closing band, the podcasters page) pass `initialsClassName={SHOW_TILE_ON_DARK}`; `unoptimized` draws an already-final `/_next/image` URL as it is (the swipe deck's preloaded art). A register with its own frame (the browse and swipe plates, the landing plates, episode and event cards) keeps the frame and puts `ShowArtwork` inside it, with `className` for the face's rounding. Never point a podcast image at a fallback file.

Fan/voter avatars use **teal hexagons** via `HexagonVoterAvatar` (`components/ui/atoms/avatars/HexagonVoterAvatar.tsx`) — teal gradient stroke with `#5eead4`/`#14b8a6`/`#0d9488`.

In `app/**` these marks are `app/_shared/primitives/avatars.tsx` (`GoldRingAvatar`, `NomineeAvatar`, `HexagonVoterAvatar`, `PodcastGradientBorder`, and `ShowArtwork`: a show's artwork over its initials tile). Every mark draws its fallback under the picture, in the same box; a picture that fails is hidden by the one fallback path, `ImageFallbacks` ([page.md](../../playbooks/page.md) §9).

### Carousel

Uses Embla carousel (`components/ui/carousel.tsx`). Supports responsive breakpoints, autoplay, and smooth scrolling. Renders visible from first (server) paint — it used to fade in only after Embla mounted, which hid every carousel on the site (hero share images, related-nomination cards, …) from anything that doesn't run our JS: a crawler, a Lighthouse first paint, a slow hydration. The `responsive` slide-count correction that motivated the fade-in runs in a layout effect (before paint) instead, so a wide viewport never visibly reflows from the server's single-column default.
