# `/c/[identifier]`: the catalyst page, the catalyst claim and "Championed by"

People who asked for a conversation in public on X get a page that is already about them: a catalyst card
quoting their own post, the nomination, its live count. One tap ("Champion this conversation") puts their name under
"Championed by" on the nomination page and gives them a link whose votes count toward them. Built on develop
(2026-10-13), merged into Architecture v2 on 2026-10-15 (Server Actions, a viewer swap, `SiteLink`), then moved
onto Drizzle, the share-image registry and a server-side champion vote the same day. Migration
`20261020100000_catalyst_claim.sql` comes from develop as it is.

## Architecture

### Design pillars

- **One row per person per nomination.** Inviting someone already listed marks their row. A row from older
  research that was never linked to a profile (about one in five on staging) is found by the X handle in its
  links and linked, so a researched catalyst is never listed twice.
- **No new tables.** A catalyst is a `nomination_catalysts` row. An invite adds `invited_at`, their post
  (`support_proof_url`, `support_quote`, `support_posted_at`) and a `ref_code`; championing sets `claimed_at`,
  `claim_source` (`x` | `admin`) and `supported`. `supported` is the one "champion" flag, already rendered.
- **Proof comes from X, never from us or them.** The claim reads the handle from the Supabase user's
  `identities` (set by the X sign-in), never `user_metadata` or `profiles.x_handle`, which a signed-in user can
  edit. The claim action takes the fan's Supabase access token, never the identity cookie. Every open invite
  for that handle is championed at once.
- **Championing is also their vote** ("voting with X"), cast on the server in the claim's own transaction:
  `services/catalysts` `claimCatalyst` claims the invites, reads what the vote needs (`loadChampionVote`: the
  champion's profile, name and email, the show and guest of each nomination it newly claimed) and casts
  `votes.castPublicVote` on each, so the claim and its votes land together or not at all (2026-10-16; before,
  a failed vote was skipped and the claim stood). `claimCatalystAction`'s `effects` capture
  `engage_quick_vote:created` (surface `catalyst_claim`) per vote and set off a new vote's side effects
  (`afterNewVote`). Counted once (one signature per address; a repeat claim claims nothing new and casts
  nothing), every signature counted, public or private. A champion with no email on file casts no vote. The answer says how many nominations hold their vote (`votesCounted`), never the
  voter's details.
- **Signed in as someone else, the page asks first** (`ClaimAccountDialog`). The claim would act for that account
  (email, Google or another X). When the invited handle is someone's account (`person.hasAccount`), the choice is
  to sign in as them: `signOutViewer` signs out in place, then X sign-in. While it is still a reserved profile,
  a visitor with an email may instead link it to their own account (`startXLink`, the settings' connect-X
  callback, `linkXAccount`). Both come back to the invite link, which champions it by itself; coming back as
  another X account opens the dialog again.
- **Attribution reuses the vote.** Votes through their links carry `referrer_code = ref_code`; "brought" is that
  count minus their own vote. No click table.
- **Every sentence is a fact the page holds** (d7): "you asked for it" only with their post on it, "since"
  counted from the post's date, "counts toward" only with a rally code, a stat only once it is true.
- **Public, but quiet, before they say yes.** An invite with their post on it has a public page (quoting what
  they already said in public) that stays noindex and off "Championed by". A post-less invite shows only on the
  invite link (`?claim`).
- **One card, in the share-image registry.** Their share image is `nomination.catalyst-card`
  (`lib/share-templates/nomination/draw-catalyst-card.ts`, the page's card on canvas): addressed by the lead
  nomination's slugs and their profile slug (`share/nomination/<show>/<guest>/ck-<their slug>.jpg`), drawn and
  stored by the draw route from their catalyst row (`loadCatalystCard`, the page's own counts,
  `lib/catalysts/cardData.ts`), redrawn when next asked once older than ten minutes (`refresh: LIVE`). The
  page's og:image goes through the nomination's og chain (`?t=ck-<slug>`, then the nomination's vote card,
  their photo, the logo), which asks for it on render; "Save your card" opens the stored card.
- **The viewer is read in one server hole** (since 2026-10-22, page.md §6a). The page renders the visitor's
  version from its URL, region by region ("The data path and streaming", below), as the default of its one
  `ViewerSlot` (`page`, `_lib/viewerHoles.tsx`, pending `CatalystSkeleton` for everyone: the stage and the hero
  skeleton the visitor's regions start from, so nothing moves). Signed in, the hole renders the viewer's own
  version in the same response (`renderCatalyst`: the catalyst on their page, an admin's outreach bar, the
  champion preview, a card to make), with the "Also from" list nested on its own read as the visitor's is. No
  render outside the hole reads the session. After a claim the bar re-renders the page (`refreshPage`) and
  carries its "You're championing it" notice across it in `sessionStorage`.
  The X in-app browser check runs in the browser after hydration.
- **Outreach by address.** The invite link names its nomination (`/c/<handle>?claim&nom=<show>/<guest>`). A dLogos
  admin who swaps the handle in it gets that person's card made on the same nomination (`PrepareCard` →
  `inviteCatalystAction`, the action the hub uses: their profile, X photo and rally code), and every invite link
  shows an admin the reply to post and the link to send (`OutreachBar`). Anyone else on a handle with no invite
  gets a 404 (the viewer hole answers an admin on such a link with the card to make before the visitor's regions
  could 404), so editing
  the address makes nothing. That 404 is the detail routes' soft one: 200 + `noindex` and the not-found title for a
  browser, a real 404 for an HTML-limited bot (page.md §10; Tech debt). `&preview=champion` shows an admin the page as the person sees it right after
  championing with X; nobody signs in and nothing changes.

### Core components

| Part | Files |
|---|---|
| Data | `supabase/migrations/20261020100000_catalyst_claim.sql` (columns, checks, unique `ref_code`) |
| Services | `services/catalysts/` on Drizzle (`db: Db`): `add.ts` (`addCatalysts`, the one core every catalyst writer adds rows through: same profile, else an unlinked row carrying their X link, else a new row; a name another row holds is `catalyst_name_taken` for an invite), `invite.ts` (a variant of it: read the post via react-tweet `getTweet`, find or make the profile, the row through `addCatalysts`, then rally code + post + reply draft), `manual.ts` (`addCatalystByHandle`, Rally's + on the share step, and `removeAddedCatalyst`, its ×: only the caller's own plain add; who may call them is their action's guard), `inviteDeps.ts` (X's post data, the X profile lookup through `services/xProfiles` and the photo store; none in demo mode), `claim.ts` (`claimCatalystInvites`, `claimForXUser`, the fold in a transaction), `page.ts` (the page's reads: `getCatalystPageHead`, `listCatalystPageOthers`, and `loadCatalystCard` for the share card, over one rows rule and one facts builder), `admin.ts` (`listCatalystInvites`, `setCatalystClaimed`, `removeCatalyst`), `profiles.ts` (find by the X-proven handle, else `profiles.findOrCreatePerson` with the X followers: fan or kol, no `username`), `list.ts` (`listCatalysts`, the one list read), `rallies.ts`, `research.ts`, `xPost.ts`, `championVote.ts`, `db.ts` (counts, the unique-index check) |
| Actions | `app/(standalone)/c/_lib/actions.ts` (`claimCatalystAction`: rate limit, the fan's token verified, the claim, then the champion's vote through `_lib/championVote.ts`; captures `claim_completed` / `claim_rejected` on the server); `app/_shared/admin/catalystActions.ts` (hub and page: list, invite with `invite_created` captured on the server and a profile it made indexed for search, mark, remove; `guard` `auth: "admin"` + `callService`, the services throw `AppError`; Manage's `hubKeyCatalystsAction` for a dLogos admin or the podcast's manager) |
| Page | `app/(standalone)/c/[identifier]/page.tsx` (metadata, a 404 there when nothing could be shown; the static stage and the hero's boundary), `_components/regions.tsx` (the hero region, the list nested in it), `_lib/loaders.ts` (the two reads, `startCatalystReads`), `_lib/render.tsx` (`catalystModel(req, head, viewer)`, one model for visitor and viewer; `renderCatalyst` for the viewer hole; `CatalystOthersRegion`, the list both nest), `_lib/viewerHoles.tsx` (the page's one viewer hole), `not-found.tsx` (plain), `_components/CatalystView.tsx` (design C: `CatalystHero`, `MoreNominations`), `CatalystSkeleton.tsx` (hero, list, viewer), `islands/ClaimBar.tsx` (the action), `islands/ClaimAccountDialog.tsx` (signed in as someone else), `catalyst.module.css` |
| Admin on the page | `islands/PrepareCard.tsx` (a swapped handle: makes the card, falls back to their post), `islands/OutreachBar.tsx` (reply + link) |
| Card image | the registry's `nomination.catalyst-card` (`lib/share-templates/registry.ts`), template `lib/share-templates/nomination/draw-catalyst-card.ts`, facts `services/shareCards/draw/facts.ts` -> `loadCatalystCard` -> `lib/catalysts/cardData.ts` (pure); address `catalystCardRequest` (`lib/catalysts/paths.ts`). The former `next/og` route is kept, unbuilt, in `legacy/pages-router/share-images/app/c/` |
| Helpers | `lib/catalysts/` (`paths.ts`: `/c/<handle>` or `/c/<slug>`, hyphen = slug, `nom=<show>/<guest>`, the card's registry request; `xIdentity.ts`; `refCode.ts`; `copy.ts`; `cardData.ts`: what the card states; `claimClient.ts`: the X sign-in and the session it leaves) |
| Nomination page | `_lib/championedBy.ts` + `ChampionedByRow.tsx` (champions only, faces link to `/c/` through `SiteLink`), over the page's catalysts read `services/catalysts` `listCatalysts` (Drizzle, `list.ts`), so a claim shows there from the same database it was written to |
| Ops | Admin Hub → **Catalysts** (`components/admin/hub/sections/CatalystsSection.tsx`), nominations, admins only |
| Sign-in | `services/auth/flows.ts` `signInX`: an X sign-in on a profile made from X takes the email X verified (unless another profile holds it), so the identity cookie can be set |
| Demo | `mocks/demo/fixtures/catalystShowcase.ts` (Nora invited, Ellis championing); `NEXT_PUBLIC_DEMO_X_HANDLE` / `_NAME` |
| Routing | `/c/` in `constants/profileCatchAll.js` (not a username) and in `routes.ts` `MIGRATED` (soft links) |

```mermaid
flowchart LR
  P["Their post on X"] -->|ops paste the link| H["Admin Hub: Catalysts"]
  H -->|inviteCatalystAction| R[("nomination_catalysts<br/>invited_at, post, ref_code")]
  H -->|reply under their post| L["/c/handle?claim&nom=show/guest"]
  A["Admin swaps the handle in L"] -->|PrepareCard: same action| R
  L -->|Champion this conversation| X["Supabase X sign-in"]
  X -->|back to the link| C["claimCatalystAction<br/>(handle from identities)"]
  C -->|claimed_at, supported| R
  C -->|their vote: votes.castPublicVote, same transaction| V
  R --> N["Nomination page: Championed by"]
  R --> CP["/c/handle: card + live count"]
  R -->|draw route, ck-slug| CI[("stored catalyst card<br/>og:image, 10 min refresh")]
  CP -->|share| S["/c/handle?ref=code"]
  S -->|vote| V[("nomination_signatures<br/>referrer_code")]
  V -->|brought| CP
```

### Trade-offs

- **Handle, not X user id.** A handle that changes owner between invite and claim could be championed by the
  new owner. The window is days; the id is in the identity and can be stored later (tech debt).
- **Catalyst profiles are `reserved`.** Same as catalyst research's: they can surface in profile search as
  possible guests until someone tells them apart (tech debt).
- **Read per request.** The page is not a saved page: its words follow the link (`?claim`, `nom=`) and its counts
  are live, so it reads per request: one wave of two statements, the hero on the head, the list on its own. The card image is stored and redrawn
  when next asked for once ten minutes old, so an unfurl's count can trail the page by that much.
- **The card has no `?claim` variant.** One stored card per (nomination, catalyst): the invite link's card is
  the same card as the public page's for that nomination. The address is guessable from slugs, as the old
  `?claim` image was from the handle; it states only their name, their own post and the nomination's counts.
- **Drizzle needs the pooler.** The catalyst services have no supabase-js fallback, like every
  service since 2026-10-16: `DATABASE_URL_POOLER` is required in every environment (deploy.md).
- **A handle alone needs Apify; their post does not.** When Apify is down or out of credit the invite is refused
  and `PrepareCard` asks for a link to their post: X's own post data names them and carries their photo.
- **The swap writes on page load, in the browser.** `PrepareCard` calls the action from an effect, never during
  the server render, so a prefetch or a crawler can't create anything; the action checks the admin again.

- **An unknown address is a soft 404, like the other detail routes** (decided by the engineer,
  2026-10-15). `/c/<unknown>` answers 200 with the "Page not found" view and `noindex` (a real 404 only
  for HTML-limited bots), as `/podcasts/<unknown>` and an unknown nomination do; `noindex` keeps it out of
  search. A page-level check cannot set the status (Working notes); a real 404 would need a third
  `proxy.ts` existence check (page.md §10), not taken.

### Strengths and weaknesses

- Strong: one flag for "champion", no schema sprawl, claim proof that a user cannot forge, the page and the image
  state the same facts from one read (the image within its ten-minute refresh), one vote write for every vote,
  the claim and invite tested on real SQL, demo mode covers the page flow (invite, X sign-in, champion).
- Weak: the claim still matches the X handle, not the X user id; the page still carries admin controls (Admin
  Hub tech debt AP9 to AP12). All in Tech debt.

## The data path and streaming (2026-10-21)

The nomination page's method (page.md §19) applied to this page, which stays **read per visit** (no saved page:
caching.md §4; the 2026-10 decision kept). Proof: `services/__tests__/pglite/catalystWaves.pglite.ts` (waves),
`catalystReveal.pglite.ts` (reveal order), `catalystPage.pglite.ts` (byte parity against the frozen
`_oracle/catalystPage.ts`, both drivers).

### Audit (develop at c5fd003dc, from the code's awaits)

| Region | Awaits (in order) | Reads | Reveals at |
|---|---|---|---|
| Stage, top bar | nothing (drawn by the one boundary's skeleton) | none | the shell, as a skeleton |
| The one body boundary (card, words, action, gets, "Also from", fine print) | `params` + `searchParams` → `loadCatalystData` | W1 the person; W2 their rows; W3 shows + nominees (2); W4 8 per nomination (votes, week, code, own, since, topics, voters, peers): 8 to 48 statements | W4 (more on a pool of 10 past one nomination) |
| `generateMetadata` | the same data → `loadOgImage` → `resolvePage` (W5) → storage HEADs | the above + 1 | W5 + HEADs |
| Viewer (`ViewerSwap` action; a server viewer hole since 2026-10-22, below) | `renderCatalyst` → the same 4 waves | the above | after hydration + 4 waves |

| # | Await that gates | Rule broken | Fix | Gain |
|---|---|---|---|---|
| 1 | person → rows → marks → counts | services.md §4 rules 1, 2, 2a | one statement keyed by the identifier (the person and their rows resolved inside it) | 4 waves → 1; up to 52 statements → 2 |
| 2 | the whole body behind one boundary | page.md §2 (no page-wide fallback; regions on their own reads) | a static stage; the hero region on the head; the list nested in it on its own read | the hero never waits for the list's counts |
| 3 | the metadata's og page read after the data | page.md §10, services.md §4 rule 1 | the og facts (`nominationFactsColumns` by the lead's slugs, inside the statement) ride in the head | metadata: 2 waves → 1 + HEADs |

### The bundle map

| Statement | Runner | Parts | Awaited by |
|---|---|---|---|
| head | `getCatalystPageHead(db, identifier, { invite, focus })` | the person; the rows rule (`pageRowsSql`: newest 100, on the page, first 6, nominee with a slug; led by the link's nomination, then champions, the newest invite to the ms, the newest row); the lead with its facts (`factsJson`: votes, the week's, through their code, their own, since their post, fan topics, 12 newest public voters, the card's "No."); `claimed`; how many others; the og chain's facts for the lead (`nominationFactsColumns`, its slugs as SQL); the lead's pledge offer's facts (`pledgeOfferPairColumn` on its ids, the shared facts once: the Vote links the step the flow opens, [nominate](nominate.md), "Callers link the step") | the hero region (and the list's skeleton count), `generateMetadata`, the viewer action |
| others | `listCatalystPageOthers(db, identifier, { invite, focus })` | the same rows rule; each other row with its vote count | the "Also from" region, the viewer action |
| card | `loadCatalystCard(db, { podcastSlug, guestSlug, catalystSlug })` | the row by three slugs; the same row and facts builders | the share card's draw (`services/shareCards/draw/facts.ts`) |

Each is one scalar JSON statement (`runBundle`). Behaviour is kept byte for byte (parity on every demo catalyst plus
a seeded person with eight nominations, two invites in one millisecond, an undated row, a rally code), with one edge:
the card's "No." counted at most 500 peers (an unordered read); it now counts them all.

**Not folded: "Also from" into the head** (a round-6 proposal, weighed 2026-10-22). It would save one pooled
connection and no wave, but the hero would then await the other nominations' vote counts: below-the-fold
work on the hero's critical path (services.md §4 rule 3), and the wave rule being revised keeps the first
wave to the statements the top of the page needs. The list stays its own statement (a later pass may move it
to the second wave).

### The waves (two waves per request, 2026-10-22)

The top of the page first (services playbook §4, "Two waves"): the head (person, lead, og facts: the hero, the card, the metadata)
in wave 1, the "Also from" list (below the hero) once it has settled (`_lib/loaders.ts`
`startCatalystReads`, `inWave2`). Measured on the podcast page (warm visits, n = 48 each): the gate alone answered in 94 ms instead of 184 ms beside its five siblings, the hero painted 128 ms sooner (1657 → 1529 ms, p = 0.013), the last region unchanged.

| A visit (`catalystWaves.pglite.ts`) | before (one wave) | after (two waves) |
|---|---|---|
| waves, signed out / as the catalyst | 1 / 1 | 2 / 2 |
| the page's own statements per wave | [2] | [1, 1] |

- **The hero (or the catalyst's own viewer hole) completes on wave 1 alone** (`catalystReveal.pglite.ts`);
  the list starts as the head answers. The table below is the one-wave measurement it replaces.

### Waves (catalystWaves.pglite.ts, 500 ms per round trip)

| Visit | Waves | The page's own first-wave statements | Besides |
|---|---|---|---|
| `/c/<champion>` | 1 (develop: 5, the page's 13 statements as [1, 1, 2, 8, 1]: person, rows, marks, counts, og) | 2 (head, others) | the root layout's prefetch (instance-wide) |
| `/c/<invited>?claim&nom=…` | 1 | 2 | the same |
| the viewer action (`renderCatalyst`) | 1 (develop: 4, 12 statements) | 2 | none |

### Reveal order (catalystReveal.pglite.ts)

| Region | Awaits | Completes at |
|---|---|---|
| Stage, top bar | nothing | the shell |
| Hero (`CatalystHeroRegion`: card, momentum, words, action, gets, fine print) | `params`, `searchParams`, the head | the head's answer (507 ms of 500; with the list answering first, still the head's 1100) |
| "Also from" (`CatalystOthersRegion`, nested in the hero) | the others statement (its first name from the hero) | its own answer (1122 ms of 1100), never before the hero, which holds it |
| `generateMetadata` | `params`, `searchParams`, the head; the og chain's storage checks | the head + HEADs |

`searchParams` in the metadata is the listed exception (caching.md §3): the link picks the lead and which invites show.

### Skeleton fit

The hero's skeleton (`CatalystHeroSkeleton`, `data-skeleton="catalyst-hero"`) is static, measured to a page nobody
has championed yet (the common case: every invite before its yes; demo `/c/noraquinn`): the card, the momentum line,
the words, the bar and "Champion it and". A per-entity fit cannot reach the reader before the hero itself: the page
is read per visit, so its first read is the hero's own (page.md §5's fit needs an entity-tier cached read; a proposal
for the engineer). CLS stays 0 by construction: nothing sits below the hero's skeleton in the shell, and the list's
skeleton (`catalyst-others`) appears only with the hero, sized by the head's count of rows. The viewer's pending
skeleton (`CatalystSkeleton`) is the same stage and hero skeleton.

`check:skeletons` (demo `next start`, signed out and signed in as Ellis, 4× CPU and Fast 3G for CLS):

| Reference page | 1440 | 390 | CLS out / in |
|---|---|---|---|
| `/c/noraquinn` (public, unclaimed) | 0 px | +1 px | 0 / 0 |
| `/c/noraquinn?claim&nom=…` (invite: a longer headline) | +29 px | +87 px | 0 / 0 |
| `/c/ellisward` (championed: no "Champion it and") | −203 px | −448 px (signed in, his own page: −386) | 0 / 0 |

Before (develop's skeleton, sized by eye, no targets): not measurable; with the targets added it was −58 / −87 px on
`/c/ellisward` and +145 / +362 px on `/c/noraquinn`. The page is always dark (the stage), so there is no light variant.

### Browser caching (caching.md §11)

A per-visit page with a viewer hole: no document caching (Next's `private, no-store` on a response that read the
session); a link back within `staleTimes.dynamic` (5 min) and Back/Forward reuse the router's copy; the viewer's
own version comes in the page's own response (since 2026-10-22; the page mounts no `ViewerProvider` any more, so a
signed-in visit makes no viewer call); a claim refreshes (`refreshPage`). Nothing new is kept in the browser.

### Server hole (2026-10-22)

Until 2026-10-22 a signed-in viewer's version came from `CatalystViewerSwap` (a `ViewerSwap` over
`loadCatalystViewerView`, after hydration, only when the hint said signed in) and, on the 404, `CatalystPreview`
(the admin's card-making screen). Both, the action and the page's `ViewerProvider` are gone: the page's one viewer
hole renders that version in the same response (page.md §6a). The hole renders the hero as soon as the head answers
and nests the "Also from" list on its own read (the swap's render waited for both).

| | Before | After |
|---|---|---|
| Signed in: the viewer's version | after hydration: a viewer call, then the swap's action (one wave, head ‖ list), the whole page at once | the same response: one wave (head ‖ list, 3 statements with the layout's, `catalystWaves.pglite.ts`) |
| Signed in, reveal (`catalystReveal.pglite.ts`, head 500 ms, list 1100 ms) | the swap's page after both reads | the hole at ≈512 ms (the head), the list at ≈1117 ms (its own read); and the other way round |
| Signed out | the visitor's regions at once (the hint says out) | the same stage and hero skeleton, then the visitor's regions as the hole answers (no read) |
| Admin on a card-making link with no page | the 404, then the preview island's action | the card to make, in the page's response |
| `check:skeletons`, `/c/noraquinn?claim&nom=…` (1440 / 390) | hero +29 / +87 px (the invite's longer headline: the per-entity gap the engineer chose to keep) | the same +29 / +87 px signed out, signed in and on a stale hint (the skeleton is the same for everyone); CLS 0 in every case |

Measured on the demo build (`CIRCLE_NODE_TOTAL=5`, `DEMO_STRICT=1`, 2026-10-22) with a local, uncommitted fixture: the event show with Maya as its manager and 14 responses, and a 24-row inbox for Maya; `check:skeletons` at 1440 and 390. The document is `private, no-cache, no-store`.

### Numbers

Measured at the end, across all pages, by the coordinator.

## Working notes

- **Shipped a bug, found by running it (develop):** an X sign-in on a profile we made from X left it without an
  email, and the sign-in route only sets the identity cookie for a profile with one. Fixed with
  `adoptedProfileEmail` (only when the profile has none and nobody holds it).
- **Found on testnet:** inviting a researched catalyst whose row had no profile link would have added a second
  row; the invite now adopts the row by X handle, and the result carries `newInvite`.
- The card reads the logo and fonts from constant paths (`loadCardLogo`), so file tracing ships them by name.
- **v2 merge (2026-10-15):** the page read the identity cookie and headers in its render, the claim went through
  `POST /api/v2/catalysts/claim` with a TanStack mutation, and the admin preview through
  `/api/v2/admin/catalysts`. Now: a visitor render plus a viewer hole (a `ViewerSwap` until 2026-10-22), `claimCatalystAction`, the admin actions;
  the routes are retired to `legacy/pages-router/api/v2/{catalysts,admin/catalysts}` with their tests.

- **Architecture v2 decisions (2026-10-15):** the card moved into the share-image registry (decision 1), the
  champion's vote onto the server (2), the services onto Drizzle with PGlite tests (3,
  `services/__tests__/pglite/catalysts.pglite.ts`). Decision 4 (no admin controls on the page) was narrowed by
  the engineer to flagging: the controls stay and are listed as AP9 to AP12 in the Admin Hub tech debt. The X
  user id (5) is not stored anywhere (no column on `nomination_catalysts` or `profiles`), so matching on it needs
  a migration; the debt stays.
- **Found by the PGlite tests:** Drizzle's error message quotes the SQL, so "the error mentions `ref_code`" was
  true of every unique violation on that update and the claim retried a fold as a code collision. The check now
  reads the driver's error and names the index (`nomination_catalysts_ref_code_unique`).
- The nomination page's `ShareImageGate` asks only page-scope `ssr` images: the catalyst card is a param entry,
  asked for by its own page's og chain.
- **"Championed by" on Drizzle (2026-10-15):** `services/catalysts` (Key Catalysts and "Championed by") reads through Drizzle, so a claim (a Drizzle write) shows under "Championed by" in demo mode too. The list counts rallies
  (`nomination_catalyst_rallies`), not signatures, and pictures only champions (who said yes), never voters, so
  the signature rule (every signature counted, only public voters pictured) has nothing to apply to here. Tested on
  PGlite (`services/__tests__/pglite/catalystList.pglite.ts`, and the claim-to-face test in
  `catalysts.pglite.ts`). The row shows after the claim on the next read of the page's content tier (no
  invalidation, caching playbook §6): at once for a page not read in the last five minutes. On the saved nomination page
  (demo: Lex Fridman x Sam Altman) the first request after a claim once the shell was stale logged React #418 and
  re-rendered the row on the client on Next 16.3.6: its resume bug, fixed in 16.4.0 (caching playbook §1), not this
  read.
- **`/c/<unknown>` status, measured (2026-10-15, demo `next start`):** `/c/nobodyhere` and `/c/nobody-here-123abc`
  answer 200 to a browser, curl and HEAD, with "Page not found | dLogos" and `noindex`; GPTBot gets 404. Tried at
  page level: `instant = false` with the existence read awaited before any `<Suspense>`, `notFound()` from the page
  itself: still 200 (the root layout's static shell is sent first, as on `/d`), so it was not kept. A real 404 for
  everyone needs an existence check in `proxy.ts`, a third exception to page.md §10's rule: the engineer's call
  (Tech debt).
- **The "60 s load" on `/c/nobodyhere` was the walk, not the page (2026-10-15):** Playwright's `load` fires at
  about 0.1 s (no request open past 1 s); the earlier walk then waited on `meta[property="og:image"]` and `article`,
  which a 404 has neither of, for Playwright's default 30 s each (timed step by step: 0.09 s, then 30.00 s and
  30.01 s). Curl's 2 s was the first request after start (PGlite starting); the next answer in 0.03 s. Nothing to
  fix in the page.

## Tech debt

## [S2][security] The claim matches the X handle, not the X user id (2026-10-13)

What: `claim.ts` matches invites to the Supabase X identity's handle; a handle that changes owner between invite
and claim can be championed by the new owner. Fix: store `xIdentityOf().xUserId` on the invite and match on it.
Checked 2026-10-15: no X user id is stored anywhere yet (the invite reads it from the post, `XPostAuthor.xUserId`,
but nothing keeps it), so the fix needs a migration.
Related: `PUT /api/v2/profiles` lets a user set their own `profiles.x_handle`; the claim never trusts it, but audit
other readers and make the handle server-written only. Files: `services/catalysts/claim.ts`.

## [S3][gap] The "Also from" skeleton is unmeasured (2026-10-21)

What: `CatalystOthersSkeleton` draws the head's count of rows at one row's height (names on one line); a row whose
names wrap is taller, which moves the fine print below it (below the fold). No demo catalyst has a second nomination,
so `check:skeletons` cannot measure it. Fix: a demo catalyst with two nominations (fixtures), then measure; size wrapped
rows with `textFit` if they differ (the head would carry the other rows' names).

## [S3][gap] Catalyst leftovers from develop (2026-10-13)

- Catalyst profiles are `profile_type = 'reserved'`, so a fan who posted once can surface in profile search and
  the nominate picker as a possible guest.
- Author Variable Italic draws curly double quotes as single ticks (`lib/fonts/Author-VariableItalic.woff2`); the
  card sets its quote marks upright; any other italic quote shows single marks.
- `ChevronSymbol` renders a bare `<symbol>`, invisible outside an `<svg>`: export only `SvgDefs`.
- The X callback's `buildUpdateData` overwrites a profile's names with the X display name on every X sign-in, so a
  catalyst's card name changes when they champion it. Fill names only when empty (`services/auth/flows.ts`).
- The reply under their post is posted by hand; posting it would use the milestone poster in ops-runner.
- The hub's Catalysts list skips champions with no linked profile (older admin tools); a backfill linking the 95
  unlinked staging rows by X handle would close it.
- Handle-only invites need Apify; while the account is over its monthly limit every such invite is refused.
