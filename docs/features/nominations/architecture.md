# Nominations: architecture

A nomination is a pair: one show and one person (`podcast_id`, `nominee_profile_id`). Its votes
are rows in `nomination_signatures` (written only by [`services/votes`](../votes/architecture.md));
everything else about the pair goes through `services/nominations` (architecture revision P1,
2026-10-16). Rules: [services.md](../../playbooks/services.md) §0 (core + variants, Drizzle, throw
`AppError`), [actions.md](../../playbooks/actions.md) §2. The page itself: [nomination route
doc](../../routes/nomination.md).

## Design pillars

- **The pair is ids.** A person is a profile id and a profile slug, never an X handle (the
  engineer's rule of 2026-10-16). `resolvePair(db, { podcastId | podcastSlug, nominee })` turns a
  URL or a request into the pair once (`profiles.resolvePerson`: slug, else handle for legacy URLs,
  else id); every read and write after it takes `{ podcastId, nomineeProfileId }`.
- **Hidden pairs live in SQL.** `notHidden(podcastId, nomineeProfileId)` (`hidden.ts`) is in the
  `where` of every Drizzle read that lists or counts pairs: a hidden nomination is in no row and no
  total. `listHiddenPairs` serves the reads SQL cannot filter yet (the remaining RPCs and the search
  index), transitional (`app/_shared/lib/hiddenNominations.ts`).
- **One list core, two subjects.** `listPodcastNominations` (a show's board) and
  `listSpeakerNominations` (a person across shows) are thin variants of one core, the builders
  `nominationListColumns` / `toNominationList` (`lists.ts`, one statement), over the one ranking core
  `discovery.rankNominationsQuery` (D10): counts (every signature, private ones included), a recent
  window, the page's status and tags, the nominee and show, and opt-in newest public signatures
  (`votes.newestSignaturesQuery`, a correlated column per row). The subject is an `IdRef`, so a page
  bundle keyed by its slug adds the columns to its own statement; `extra` adds per-row columns. Money is
  the caller's (`services/pledges`: `nominationPledgeTotalsQuery`, `services/boosts`: `paidBoostRowsQuery`).
  The podcast page's board statement (`services/podcasts` `getPodcastBoard`) reads the list with each
  row's four newest faces (`newestSignaturesQuery`, private ones as nameless faces) and the show's money.
- **The page's other lists.** `listSupporters` (a Supporters tab's first page: the sections bundle's
  rows, redaction and money flags) and `listRecentlyVotedNominations` ("Trending nominees": the most
  voted pairs among the newest signatures, site-wide, each with its newest public voter).
- **The page's reads throw.** The gate, the four page bundles, the live counts and the share cards
  return plain data and throw; the loaders run them through `callService` and keep their `degrade`.
  A miss is cached for `MISS_LIFE`, a failed read for seconds ([caching.md](../../playbooks/caching.md) §1).
- **Writes take an actor.** Page details (`updateNominationMetadata`) and updates
  (`post/edit/deleteNominationUpdate`) are for staff or the show's manager (`requirePageEditor`:
  `profiles.isStaffEmail`, else `podcasts.canManage`); the actor comes from `guard`, never the body.
- **Page views are profile-keyed.** `recordPageView` upserts `page_views_count` on the pair's
  metadata row (the retired RPC keyed on the handle and skipped X-less nominees).

## Core components

| Piece | Files |
|---|---|
| Service | `services/nominations/{gate,core,sections,discovery,viewer,counts,enrichment,pair,hidden,lists,recent,speaker,metadata,updates,pageViews,access,types,index}.ts` |
| Schemas | `schemas/nominationPage.ts` (metadata patch, update draft and edit) |
| Page loaders | `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/loaders.ts`, `gapLoaders.ts` (`listSupporters`, `listRecentlyVotedNominations`), `loaders/sectionPages.ts` (the section pages statement: cause, Voices, Shape, catalysts, updates; the viewer bundle `loadNominationViewer` carries the star and boost cents); the podcast board `app/(app)/podcasts/[slug]/_lib/loaders/nominations.ts` |
| Page actions | `…/_lib/actions.ts` (`loadInviter`, `recordPageView`, `rallyCatalyst`), `…/_lib/viewerRecoveryActions.tsx` (`recoverVotedPart`), the section swaps and the hidden preview (`getNominationGate` re-read per request) |
| Vote actions | `app/_shared/votes/actions.ts` (`castVoteAction`), `app/(standalone)/nominate/_lib/actions.ts` (backing vote, comment), `app/_shared/sections/play/actions.ts` (`loadPairCatalysts`): the pair by `resolvePair` |
| Other callers | the dashboard board (`services/dashboard` `getHomeBoard`: `rankNominationsQuery({ pairs })` for the favourites' facts), the speaker view (`app/(app)/profiles/[slug]/_lib/loaders/speaker.ts` + `speakerBoard.ts`), the nominate flow and play sections (`getNominationCounts`) |
| Retired (2026-10-16) | `legacy/app-router/api/v2/podcasts/[id]/nominations`, `…/[xHandle]/metadata`, `…/[xHandle]/updates`, `legacy/app-router/api/v2/speakers/[xHandle]/nominations`, `legacy/app-router/api/v2/nominations/favorites/[userId]` |
| Tests | `services/__tests__/pglite/{nominationLists,nominationGate,nominationPage,nominationCounts,hiddenNominations}.pglite.ts` |

```mermaid
flowchart LR
  URL[URL / request] --> RP[resolvePair] --> PAIR((podcastId, nomineeProfileId))
  PAIR --> G[gate + page bundles]
  PAIR --> C[getNominationCounts]
  PAIR --> M[metadata / updates]
  PAIR --> V[recordPageView]
  SHOW[podcastId] --> LP[listPodcastNominations]
  PERSON[nomineeProfileId] --> LS[listSpeakerNominations]
  LP --> CORE[(list core)]
  LS --> CORE
  G --> NH{{notHidden}}
  CORE --> RK[discovery.rankNominations]
  RK --> NH
  NH --> DB[(nomination_signatures + metadata)]
```

## Trade-offs

- The list core ranks through `discovery.rankNominations`, then enriches exactly its rows with three
  small reads (the nominees' profile fields, the pages' status and tags, the newest public
  signatures): four statements a call instead of one bigger join.
- Featured Fans count public signatures by profile only: an email-only signer with no profile is
  not on the board (the board links fans by slug, and a tally names its fan).
- The lists have no cursor: one call takes up to 500 rows, enough for every caller (the board loop
  of the retired route paged by 100 because the route capped there).

## Strengths and weaknesses

- Strength: five routes, three supabase-js services and an RPC (`increment_nomination_page_views`)
  became one Drizzle service; hidden pairs are one predicate.
- The vote actions (`castVoteAction`, the backing vote, the play sections' catalysts) resolve their
  pair with `resolvePair`; `app/_shared/lib/pairEntities.ts` keeps only the nominate flow's cards and
  the catalysts by ids.

## Feedback and improvements

See [tech-debt.md](tech-debt.md).
