# Onboarding

**Status:** Active · **Ticket:** BLD-2354 (first build), favorites-and-swipe round 2026-10-20

The first-run flow. A signed-in fan is told why we ask (pick shows, pick guests, vote for the
match), then guided through a name step, a podcasts picker, a speakers picker that leads with the
people nominated on the shows they just picked, and a **swipe deck** of real nominations matched
to their picks, so their choices pay off before they reach the app.

## Design pillars

- **Say why before asking.** The welcome (and `/start`) states the reason for picking favorites
  in three numbered lines: pick 3 podcasts, choose the guests you'd want on them, vote for your
  match. Every step's heading repeats its part of that. The words live once, in
  `app/_shared/onboarding/copy.ts`.
- **Several doors, one flow.** A new sign-up (`?auth=` + the per-tab record), the sidebar's "Add
  favorites", the favorites prompt on `/explore`, `/speakers`, `/podcasts` and the fan's own
  profile, and the `/start` link all open the same `OnboardingFlow`.
- **Picking favorites is not onboarding.** The doors that are about a fan's favorites (the sidebar's
  "+", nominate's Favorites tab, the live panel's "Pick favorites") open the flow for `favorites`: the
  same two pickers with no minimum and no step numbers, a two-step progress, then Done. No vote deck.
  The favorites prompt opens the whole onboarding: it is for fans who follow nothing, and its line
  promises the nominations.
- **The picks visibly matter.** The speaker step leads with the people nominated on the picked
  shows, most votes there first; the last step deals the nominations on the picked shows and
  people first. A card's count is always the person's or the show's votes on every show, so it
  means the same thing on every card.
- **The pickers don't run out.** Both grids load the next page as the fan scrolls (`GridEnd`), each
  page's tiles rising in one after another, until every nominated show or person is shown; then a
  line points at search.
- **Derive, don't rebuild.** The last step is `/swipe`'s full-size deck (`SwipeFull`) on the same
  controller, votes and sheets, so swiping behaves the same everywhere.
- **Hosts talk to a person.** "I'm a podcaster" finds the show, then books a call with Brian. No
  email form: the call is the claim.
- **One frame, phone first.** Every step sits in the same frame: a header that stays put while steps
  slide under it (back, where the fan is, close), a body that scrolls, and on the pickers a footer
  pinned to the bottom with the picks so far and Continue. Tap targets are 44px, text fields 16px (no
  zoom on focus), and the header and footer keep clear of the notch and the home indicator.
- **The steps keep the welcome's numbers.** 01 podcasts (violet), 02 guests (gold), 03 vote (teal): each
  step wears its number and tone, and the header's progress fills in the same colors.

## Flow

```mermaid
flowchart LR
  SU[Sign-up ?auth=] --> C{OnboardingFlow overlay}
  AF["Sidebar +, nominate Favorites tab, panel Pick favorites"] --> FAV[Pickers alone: podcasts, speakers, Done]
  FP[Favorites prompt] --> PC
  ST["/start?name= + email code"] --> N
  C --> W[Welcome: why + 01/02/03]
  W -->|Let's go| N[Name, skippable]
  W -.I'm a podcaster.-> P1[Find your podcast]
  P1 --> P2[Book a call with Brian]
  N --> PC[Podcasts, min 3]
  PC --> SP[Speakers: picked shows' nominees first, no minimum]
  SP --> SW[Swipe deck: matches first, then the site]
  SW -->|card tap| DS[Details sheet]
  SW -->|Done| HOME[The page it opened over, or home from /start]
```

X/Google users who already have a first name skip the name step (`shouldSkipProfile`). "Min 3"
podcasts holds whenever three or more can be picked; when fewer exist Continue takes all there are
(`app/_shared/onboarding/picks.ts`). The speaker step has no minimum ("pick as many as you like").

## Core components + files

- **`app/_shared/onboarding/OnboardingFlow.tsx`**: the overlay (`OnboardingView`: a modal dialog, the
  header outside the step that animates), its steps (`goToStep`, `backFor`), the pickers' state and
  favourite writes, and the podcaster branch. Back is hidden on the step the flow opened on (the sidebar's
  "Add favorites" opens on podcasts, `/start` on the name). `initialFirstName` fills the name field.
- **`app/_shared/onboarding/ui.tsx`**: the pieces the flow and `/start` share: `PrimaryButton`,
  `QuietButton`, `IconButton`, `GlassInput`, `CheckBadge`, `StepProgress`, `StepHeading`,
  `OnboardingSteps`, `WelcomeHero`, the marks (`FloatingAvatars` in the gutters from 1280px up, kept out
  of the reading column; `MarkStrip` above the heading below that) and `Ambient`. The welcome's
  entrances (`Reveal`, the fan) are CSS keyframes (`onboarding.module.css`), not framer-motion: they run
  at first paint on the static `/start`, where a framer `initial` would hold the page invisible until
  hydration. Short screens (700px tall or less) get a smaller fan and tighter gaps so the action fits.
- **`app/_shared/onboarding/marks.tsx`**: the house marks themselves (`Mark`, the fan's `STRIP`, the
  static `MarkFan`), with no animation library, so the favorites prompt can show a few on `/explore`.
- **`app/_shared/onboarding/StepFrame.tsx`** (`FrameHeader`, `StepBody` (the scroller,
  `data-onboarding-scroll`), `StepFooter`) and **`tiles.tsx`** (`PodcastTile`, `SpeakerTile`, their
  skeletons, `PicksTray`, `CategoryChips`, `GridEnd`). A tile is the house mark (violet plate, gold ring)
  dimmed until picked, then lit with a check; it rises in after the tiles before it in its page
  (`.tileIn`). `GridEnd` loads the next page when the fan scrolls within 900px of it (an
  IntersectionObserver on the step's scroller) while skeleton tiles hold its place; its button is the
  fallback, and it waits for a tap rather than reading page after page when a page added nothing to see
  (a category filter can do that). The category chips come from the first page, so they stay put while
  later pages load. The footer's count is `pickCountLine` (`picks.ts`).
- **`app/_shared/onboarding/copy.ts`**: every line the flow, `/start` and the prompt say.
- **`app/_shared/onboarding/actions.ts`**: the Server Actions. `loadOnboardingPodcasts` /
  `loadOnboardingSpeakers` (site-wide grids, `listPodcastsByVotes` / `listSpeakersByVotes`; a page reads
  only its own rows of the ranking, by `offset`, plus one to know whether more follow; up to page 500),
  `loadSpeakersFromShows` (`listSpeakersForShows`: the picked shows' nominations merged by person,
  most votes there first, each card counting the person's votes on every show, `countSpeakers`),
  `loadPodcastTotals`, and
  `loadOnboardingSwipeDeck` (`listPickRooms`, i.e. `listRecommendedNominations` as swipe rooms, put
  ahead of the cached site deck by `picksFirst`).
- **`app/_shared/onboarding/OnboardingSwipe.tsx`**: the last step. `useSwipeController(rooms,
  "full", "onboarding")`, `SwipeFull` + `SwipeOverlays` with the sheets portalled into the step.
  Votes carry surface `onboarding_swipe`. Leaving (Done, Back, the overlay's close, a link in a
  sheet) sends the pending vote first (`voting.flush`), since the deck holds a vote for a few
  seconds so it can be undone and an unmount would drop it.
- **`lib/swipe/swipeLogic.ts`**: `picksFirst` and the `pick` rank `orderDeck` puts first.
- **`app/_shared/onboarding/FavoritesPrompt.tsx`** (+ `promptRules.ts`, `FavoritesPromptSlot.tsx`,
  `FavoritesPromptBand.tsx`, `FavoritesPromptSkeleton.tsx`, `promptDismissal.ts`): the band for a signed-in fan who
  follows no podcast and no speaker, led by a small fan of shows and guests (`MarkFan`). Its button calls
  `openOnboardingAt(2)`; "Not now" is remembered per account in this browser in a cookie
  (`dlogos_favorites_prompt_dismissed`, the last five accounts), which the session reader carries
  (`SessionViewer.favoritesPromptDismissed`). Two doors to one band (`PromptBand`): on `/explore`, `/speakers` and
  `/podcasts` the slot downloads it only for a signed-in visitor and it decides in the browser (`useFollowsAnyone`,
  one row of each list); on the fan's own profile the owner hole renders it on the server in its place
  (`FavoritesPromptShown`, from the page's lists and the cookie), the page's viewer fit reserving its box
  (`FavoritesPromptSkeleton`), and a favourites write on the page hides it and sets the cookie.
- **`app/(standalone)/start/`**: `/start?name=Brian`. "Welcome, Brian!" (or "Welcome to
  dLogos!"), the welcome's question, "Three steps, about a minute.", the three lines, an email field
  and "Let's get started", then a code screen ("Send a new code", "Use a different email"), then the
  flow from the name step. A new account starts with the link's first name (Supabase sign-up metadata).
  The page is static: the name is read in the browser after load (`useSyncExternalStore`), no Suspense
  fallback, and the form is `inert` until then, so a tap before the script runs cannot submit it
  natively and reload the page. Runs for any account, onboarded or not; finishing goes home. Noindex; `start$` is in the
  profile catch-all's exclusions.
- **`components/ui/otp-input.tsx`** (shared): the first box asks the phone for the emailed code
  (`autocomplete="one-time-code"`) and takes the whole code; a paste into any box fills from the start;
  `showHint={false}` drops its own hint where the page says it.
- **`app/_shared/onboarding/podcaster.ts`**: the booking link, the picked show in cal.com's
  `notes`.
- **`app/_shared/onboarding/trigger.ts`** + `OnboardingLauncher`: when the overlay opens on `(app)`
  pages (`?auth=` and the per-tab pending record; `markOnboarded` once per account per browser).
  `openOnboardingAt(step, purpose)` (the prompt; `openFavoritesPicker()` is the sidebar's "+", purpose
  `favorites`) keeps its request until the launcher takes it: the launcher hydrates in its own boundary, so a button can be clicked before it
  listens, and the event alone was lost (seen in the browser walk, 2026-10-20).
  `(standalone)` pages never open it from a sign-up; nominate carries `auth` on its exits.

## Trade-offs

- **The swipe deck is the site's deck with the matches in front**, not a deck built only from the
  picks. A fan can keep voting past their matches, at the cost of one cached site read per step.
- **Match ranking is signature-weighted, not ML.** `listRecommendedNominations` boosts pairings
  of a picked show and a picked person, then person-sourced, then show-sourced rows. The rule is one
  SQL builder (`recommendedNominationsQuery`, one statement, the people looked up inside it), shared
  with `/home`'s suggestions bundle (2026-10-22).
- **The prompt appears after the page loads.** `/explore`, `/speakers` and `/podcasts` are built at
  deploy, so whether this fan follows anyone is a browser read; the band slides in once it answers
  and is never drawn while the read is out.

## Strengths & weaknesses

- **Strength:** one swipe implementation across `/swipe`, page embeds and onboarding.
- **Strength:** the reason for picking is stated once (`copy.ts`) and reused by every door.
- **Weakness:** "new user" is still the 60-second `isUserNew` heuristic and there is no DB
  `onboarding_completed` flag; completion is inferred. See `docs/tech-debt.md → Onboarding`.
- **Weakness:** speaker follows in the flow are keyed on `x_handle`, so an X-less speaker nominated
  on a picked show is left out of the grid.

## Feedback & improvements

- `/start` offers the email code only. X / Google could join once their callbacks return to
  `/start` and continue the flow there.
- Remaining `onboarding_v2:` analytics literals (`step_viewed`, `podcasts_followed`,
  `speakers_followed`, `profile_completed`) should move into `ANALYTICS_EVENTS.onboarding`.
