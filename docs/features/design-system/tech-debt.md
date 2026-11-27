# Tech debt: design-system

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S2][perf] The root layout preloads all six font files on every App Router page (2026-10-06)

`app/layout.tsx` puts every `lib/fonts` variable on `<html>`, so next/font preloads Author (normal +
italic), DM Sans and Playfair Display on every page: 6 files, 228 KB on `/links`, which only uses Author
normal (36 KB). DM Sans and Playfair have a handful of call sites. Fix: `preload: false` on the faces
few pages use (an earlier try on the nomination page made FCP worse because that page uses the italic,
so measure per face), or scope the rarely used variables to the segments that need them.

## [S2][bug] the page weighed 36 MB, and none of it was a regression (2026-09-17)

The Lighthouse run after the LazyMount fix scored **0.35**, down from 0.67: LCP and
Speed Index both went to **zero** and the page went from 2,263 KiB to **37,196 KiB**
across 523 requests. **33.5 MB of that — 88% — was images**, essentially all of them
un-resized originals: supabase 20.7 MB, cloudfront 6.1 MB, twimg 1.8 MB, imgix 1.4 MB.
The worst single case was a **2418×2880 avatar (3.79 MB) painted at 34×40**.

None of it was new code. It was newly *reachable* code: the ten sections the previous
entry restored to the SSR HTML had never had their images, embeds or hydration measured,
because they were never in the document. #2197–#2200 optimised what Lighthouse could
see; this was everything it could not.

**Two mechanisms, both now closed on the nomination page:**

1. **`getProxiedImageUrl` does not resize.** It returns `supabase.co`, `cloudfront.net`,
   `imgix.net`, `buzzsprout.com` and the rest of `TRUSTED_CDN_DOMAINS` *untouched*, and
   the proxy route forwards without transforming. `next/image` is the only thing in this
   codebase that changes the pixels on the wire. Any raw `<img>` — or any `<Image>`
   carrying `unoptimized` — ships the original file whatever the proxy did.
2. **Four of the seven SSR lists had no LIMIT.** See the entry below.

**Still owed → now done.** The repo-wide sweep this entry deferred landed in the
2026-09-17 entry below; `@next/next/no-img-element` is an **error** repo-wide.

Three admin-gated, dynamically imported modals are excluded from the scoped rule:
`ManageSponsorsModal` (genuinely correct — it previews a not-yet-uploaded `File` through
`URL.createObjectURL`, and `next/image` cannot optimize a `blob:` URL), `ManageHostsModal`
and `ReplaceSpeakerPhotoModal`. None of them load for an anonymous visitor.

**Separately:** `/dLogos_logo.svg` is **47 KB** and `/dLogos_full_text_{black,white}.svg`
are **66 KB each**, and the logo renders ten times on this page. Vector assets that large
are a drawing that should have been simplified, not an optimizer problem.

## [S2][bug] every Carousel on the site was invisible in its own server-rendered HTML (2026-09-17)

`components/ui/carousel.tsx` rendered its content behind `opacity-0` until an effect,
fired after Embla mounted, flipped it to `opacity-100` ("Carousels fade in after Embla
initializes to prevent layout jitter" — the old CLAUDE.md line). No effect runs during
server rendering, so the class that reached the wire was always `opacity-0`: the markup
was correct — real data, real `next/image` srcset, already optimized — and invisible to
anything that doesn't run our JS. Reported as "the hero carousel image is still empty"
and "more voices / where else should appear are still empty"; both were this ONE shared
component, confirmed by fetching the page as Googlebot and finding `class="...opacity-0"`
wrapping a fully-formed card in both cases.

The fade-in existed for a real reason, just the wrong tool for it: `responsive` slide
counts (e.g. 1 column on the server's default width down to 3 on desktop) are resolved by
reading `window.innerWidth` in a passive `useEffect`, which commits AFTER the browser has
already painted the server's 1-column layout — so removing the fade-in naively would have
traded invisible content for a visible reflow on wide viewports.

Fixed by moving that resolution into a layout effect instead of hiding the carousel:
`useIsomorphicLayoutEffect` (`useLayoutEffect` on the client, `useEffect` — a no-op
substitute — on the server, so it doesn't warn on every SSR render) runs the correction
before paint, so there is nothing to see reflow. `isReady`/the opacity gate is gone
entirely. Guarded by `components/ui/__tests__/carousel.ssr.test.tsx`, which renders to
static markup (no effects run) and asserts the content is not hidden — a testing-library
mount would have passed against the bug, since mounting is exactly what the old code
depended on. `components/nomination/__tests__/relatedNominationsSsr.test.tsx` pins the same
assertion at the actual call site the bug was reported against, so a future change on
either side of that boundary that reintroduces the gate fails there too.

**Separate, still open:** the hero share carousel renders however many of the nomination's
`custom_share_templates` rows have `carousel_position` (`hero_order`) set — the RPC has no
LIMIT and returns all of them. On the nomination this was reported against, only one row
had a position set, so one slide is correct given the data. Worth checking whether the
admin UI that sets `carousel_position` makes it easy to configure more than one, since a
one-slide "carousel" is effectively decorative chrome around a single image.

## [S2][perf] The nomination card's ticker skips video testimonials (2026-08-18)

The card's ticker (`listNominationActivity`, `services/discovery/feeds.ts`) reads the activity
core (`services/discovery/activity.ts`) with `SITE_KINDS` (votes, topics, questions) only. The
core has a `video` kind, so a fan who recorded a message shows up in the guest page's own feed
and not in the card's ticker.

**Fix:** add `"video"` to the ticker's kinds and check that its actor is named.

## [S2][bug] Speaker-avatar initials fallback — sprawl + deferred spots (2026-07-27)

- **At least six separate two-letter-initials implementations exist**:
  `utils/utils.ts` has both `getInitials` (mixed one/two-letter) and `initialsFromName`
  (canonical two-letter, `"?"` fallback) side by side; `GoldRingAvatar`/`NomineeAvatar`/
  `WebPersonCard`/`WebPeopleResults` each re-derive the same two-letter logic locally
  instead of importing `initialsFromName`. Collapse onto `initialsFromName` opportunistically
  when each is next touched — do not add a seventh.
- **Fixed this pass (broken-image bugs — raw `<img>`/`<Image>` with no `onError`, so a dead
  `image_url` rendered the browser's broken-icon instead of falling back):**
  `NominationMasonryGrid.tsx`, `SearchOverlay.tsx` (nomination/podcast/speaker rows),
  `HeroVisualGrid.tsx`, `SpeakerSearchCombobox.tsx`, `SpeakerLookup.tsx`, `KOLTooltip.tsx`,
  `HostsAvatarStack.tsx`, `SpeakerCardHero.tsx` (shared by `OtherNomineesSection`/
  `CrossVoteSection`), `FeaturedSpeakerHero.tsx`. Several of these also referenced
  **fallback image paths that don't exist as static assets** (`/images/default-avatar.png`,
  `/placeholder-guest.jpg`, `/placeholder-podcast.jpg`, `/placeholder-avatar.png`) — swapped
  for real assets (`/defaultProfile.jpg`, `/images/podcast_banner.png`). Also fixed the main
  speaker-profile-hero `Avatar.tsx`/`DesignAvatar` (used by `KOLProfileView.tsx`): its fallback
  was single-letter with a lighter amber-50/amber-700 palette; now two-letter via
  `initialsFromName` with the canonical `from-amber-900/30 to-amber-800/20` / `text-dld-gold2`
  gradient.
- **Deferred (style-only mismatch, not a broken-image bug — has a working fallback, just
  wrong letter-count/colors/no ring vs. the canonical `GoldRingAvatar` look). Fix when each
  file is next touched:**
  - `components/petition/SpeakerCard.tsx` / `SpeakerCardDialog.tsx` — plain gray fallback
    (`bg-background`/`bg-primary/5`), no amber, no ring.
  - `legacy/pages-router/components/PodcastCard.tsx` (nominee row), `components/KOLSearch.tsx` — Radix
    `AvatarFallback` with no color classes at all (inherits gray `bg-muted`).
  - `components/LeftSidebar.tsx` (favorites sidebar) — purple/blue gradient
    (`from-purple-500/20 to-blue-500/20`), not amber.
  - `legacy/pages-router/components/profile/FanProfileView.tsx` (5 spots: activity feed + favorite lists) —
    violet gradient (`from-dld-violet to-dld-violetLight`), not amber; gold ring present on
    only 2 of 3 branches.
  - `components/podcast/v2/GuestSuggestionModalV2.tsx` (5 spots) — lighter
    `amber-100/200` gradient instead of the dark `amber-900/30→amber-800/20`, no ring; one
    spot (line ~566) is single-letter, inconsistent even with the rest of the same file.

## [S3][cleanup] Show plates on the standalone pages, and the initials copies (2026-10-15)

Every podcast mark on the app pages, the browse and swipe registers, the landing and the podcasters
finder is `ShowArtwork` (playbook: V3 Avatar & Image Borders). Left on their own plate and initials
(a failed image is hidden by `ImageFallbacks`, so none shows a broken icon):
- **Standalone marketing pages**: `sponsors/_components/marks.tsx` `Plate`, `for-guests` `LiveView`,
  `for-beneficiaries` `CampaignView` (initials only), `about-us` `sections.tsx`, the polls
  `PollCard` show subject, and the speakers prototype's `ShowPlate`. Move each when its page is next
  touched (dark-only pages pass `SHOW_TILE_ON_DARK`).
- **Initials copies**: `initialsOf` exists four more times (`footerLogic.ts`, `lib/explore`,
  `lib/landing`, `lib/nominate`) beside `getInitials`, `initialsFromName`, `twoInitials`,
  `nomineeInitials` and the podcasters `letterInitials`; only `app/_shared/lib/browseLogic.ts`'s skips
  symbols and emoji.

## [S3][cleanup] Rank medal: two copies left beside the shared one (2026-09-28)

`RankBadge` in `components/v3/V3Primitives.tsx` (sizes sm / md / lg) is the rank medal the podcast page's Guest
Leaderboard and the hero podium share. Two copies remain: `SpeakerRankBadge` in `legacy/pages-router/components/profile/KOLProfileView.tsx`
(28px, a lighter silver) and `RankBadge` in `prototypes/v3-dwarkesh/components/V3Shared.tsx` (28px, still imported by the
v3-explore prototype). Move both onto the shared badge with `size="lg"`.

## [S3][dx] Avatar initials split emoji in half (14 more `.charAt(0)` sites) (2026-09-26)

`name.charAt(0)` / `name[0]` return half a surrogate pair when a name starts with an emoji. The
server serializes that as "" and the browser as "�", so every such avatar is a hydration
mismatch (it took the whole nomination page to client rendering in dev). Fixed at the shared
helpers (`utils/utils.ts` `firstChar`, now used by `getInitials`, `initialsFromName` and
`V3ActivityFeed`). About 14 component call sites still build initials with `.charAt(0)`
(`grep -rn "charAt(0)" components | grep -i initial`), plus the private copy in
`components/v3/V3Primitives.tsx::getAvatarInitials`. Move them onto `firstChar` /
`getInitials` when touched.

## [S3][cleanup] NominationCard.hideEmptyStats has no production consumer (2026-08-19)

The fan-home board redesign resolves every row's vote count server-side, so the one
consumer of `hideEmptyStats` is gone; only the card's own test still references it.
Delete the prop (and its test case) next time `legacy/pages-router/components/nomination/card/NominationCard.tsx`
is touched — carrying a dead knob on the shared card invites a seventh variant.

## [S3][cleanup] Button atom: secondary is the home page's soft fill; gold/black retired (2026-08-17)

`secondary` on `components/ui/atoms/button/Button.tsx` is now the landing's
`.btnSecondary` (soft `--dld-btn2` fill, `--dld-ink` text, no border, 12px corner at
`lg`), `ghost` is the hairline done/quiet state, and the `gold` + `textGradient`
variants and the `.gradient-border-btn` CSS are gone. Left knowingly:

### 1. Two secondary recipes still exist in CSS modules

`app/(app)/(home)/_components/landing/landing.module.css` `.btnSecondary` and
`components/explore-delphi/explore.module.css` `.btnSecondary` (which adds a hairline
ring and hovers to `--surface2`) are the SOURCE the atom now copies, not consumers of
it. Same fill/ink, so the app reads as one system, but a token retune has to land in
three places. Fold both onto the atom's tokens (`--dld-btn2` etc.) or point the modules'
`.btnSecondary` at the atom.

### 2. The atom's type scale is heavier than the home page's

Atom `lg` is 48px / 18px text; the landing's buttons are ~42px / 15px, 500 weight. The
recipe (fill, ink, corner) matches; the size does not. A separate decision, since it
moves every primary in the app.

### 3. `primaryDark` survives only for `/for-fans`

Black wrapper + gold-gradient text; its last live consumer is the always-dark legacy
`/for-fans` landing via `SpeakerCarousel`'s trending preset (plus `Hero` /
`PodcasterBanner` / `FeaturesBanner` / `ShowcaseCover` prop types that only stories
exercise). Delete the variant with `/for-fans` (t89's decision 5).

### 4. Gold-as-selection chips and gold text links were left alone

`AtomicTopics` / `TopicsList` / `AskStepContent` upvote pills use a gold outline for
the *selected* state, section navs use gold favourite/share icons, and a handful of
`text-dld-goldInk` links remain (episode hero, V3Hero hosts, `/podcasts/next` "View
all"). These are accents, not buttons; the light-mode AA problem with gold text on
paper is t89's open decision.

### 5. Dead cluster not deleted with the rest: `components/dwarkesh/`

`DwarkeshFieldLeaderboards.tsx` (hand-rolled gold-outline Vote/Shape/Rally) and
`DwarkeshPodcastPage.tsx` are never rendered, but `DwarkeshGuestSuggestionModal.tsx`
(used by two prototypes) imports a type from the page. Deleting the pair needs that
type moved first. Deleted in this pass instead: `components/feedback/FeedbackWidget.tsx`
(never mounted despite the sitemap doc), `components/PodcastNominations.tsx` + its
copy-of-a-copy `VoteButton.test.tsx`, `components/podcast/TopicsQuestionsSection.tsx`,
`DynamicShareButton.tsx` + `AskShareButton.tsx`, the whole
`components/ui/organisms/dialog-shaper/` and `components/ui/pages/nominate-mobile/`
clusters, `QuickActionsCard` inside the guest page, and `NominationVoteButton` +
`NominationTableRow` inside `KOLProfileView.tsx` (the last `usePodcastNominationVotes`
WRITE callers — the hook's `toggleVote` now has no consumers; its readers remain).

### 6. Prototype mobile bars still hand-roll the retired gold/black recipe

`prototypes/{conversation,gathering,pledge}` sticky mobile bars use
`bg-dld-black … text-dld-gold2 ring-2 ring-dld-gold3` by hand. Prototype-only, dark
bars; swap to the atom's `secondary` when those prototypes are next touched.
