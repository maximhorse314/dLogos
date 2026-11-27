# Tech debt: onboarding

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S3][ux] The favorites prompt appears after hydration on the static pages (2026-10-22)

What: on `/explore`, `/speakers` and `/podcasts` the band (`FavoritesPromptSlot`) mounts after hydration, once
the follow lists answer, with no reserved box, so the page below moves for a fan who follows nothing. The fan's own
profile no longer does (its owner hole renders the band and the page's viewer fit reserves it). Fix: a static page
has no viewer hole; reserve the band through the viewer region pattern (`ViewerSwap` with the band's skeleton while
the hint says signed in), or show it out of the flow. Files: `app/_shared/onboarding/FavoritesPromptSlot.tsx`.

## [S3][gap] Favorites-and-swipe round leftovers (2026-10-20)

What: gaps this round left. `/start` signs in by email code only; X and Google need their callbacks to
return to `/start` and continue the flow there. The speaker step keys follows on `x_handle` (as before), so an
X-less person nominated on a picked show is dropped from the speaker grid; `setSpeakerFavorite` already takes a
slug, so the grid could key on slug. The grids page by `offset` over a live ranking: a row a vote moves across a
page boundary between two reads can show twice (dropped client-side, by key) or be skipped (it stays findable by
search). A keyset cursor (votes, id) would close the skip. The name step's avatar upload has no picker any more (`selectedFile` is never
set), so `uploadAvatar` / `handleFileChange` in `OnboardingFlow.tsx` are dead, and `OnboardingHost`'s toaster is
there only for them. (The shared pieces moved to `ui.tsx`, `StepFrame.tsx` and `tiles.tsx` in the redesign.)
Files: `app/(standalone)/start/_components/StartFlow.tsx`, `app/_shared/onboarding/OnboardingFlow.tsx`.

## [S3][gap] App Router: "Add favorites" opens the whole onboarding flow to show two of its steps (2026-10-01)

The sidebar's "Add favorites" (`app/(app)/_components/shell/sidebar/FavoritesPanel.tsx`,
`openAddFavorites`) and nominate's Favorites-tab CTA (`PickerStage` → `FavoritesOnboarding`)
have no picker of their own: they mount `app/_shared/onboarding/OnboardingFlow.tsx` at step 2
(podcasts, then step 3 speakers), inherited from production's `components/LeftSidebar.tsx`.
Both stay behind `next/dynamic` (`ssr: false`, rendered only after the tap), so no page load
pays for it, but a tap downloads ~2k lines of flow plus framer-motion and the swipe deck
to show two pickers. Fix: extract steps 2–3 into a standalone `FavoritesPicker` used by
onboarding, the sidebar and nominate, and lazy-load only that from the two buttons.

## [S3][gap] Onboarding rewrite (BLD-2354) (2026-07-17)

- **No `onboarding_completed` DB flag.** "New user" is still the v1 60-second
  `isUserNew` heuristic (`utils/auth.ts`) and completion is inferred from the `?auth=`
  param, never persisted. Onboarding can re-trigger whenever the param is set. Add a
  durable per-profile completion flag so re-entry is intentional (e.g. a "Refine your
  feed" entry point) rather than heuristic.
- **`onboarding_v2:` analytics only partly migrated.** `started`, `nameSkipped`,
  `ahaVoted`, `ahaSeeNomination`, `completed` are now in `ANALYTICS_EVENTS.onboarding`;
  `step_viewed`, `podcasts_followed`, `speakers_followed`, `profile_completed`,
  `podcaster_claim`, `interests_selected` are still inline literals in
  `OnboardingFlow.tsx`. Migrate the rest when next touched.
- **Aha vote capture is per-surface, not a chokepoint.** The aha `ahaVoted` event fires
  from `OnboardingFlow`'s `onVote` callback and the Engage step has its own vote capture;
  neither lives in `postNominationSignature`. Fold both into the write chokepoint per the
  capture-at-chokepoint rule.
- **Welcome link arrows are static-anchored.** Connector arrows use each avatar's base
  `xPct/yPct`, not its live physics float, so they don't track the ±few-px idle motion.
  Fine at this fidelity; revisit if the constellation is reworked.
