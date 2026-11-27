# Nomination short links: design

**Status:** Draft for review (2026-09-28). Task t202.
**Architecture doc:** [docs/features/short-links/architecture.md](../../../features/short-links/architecture.md) (Status: Planned).
**Builds on:** the admin hub's `/d/<alias>` links (`url_aliases`, see [admin-hub.md](../../../features/admin-hub/architecture.md)) and the share-card candidates register ([share-cards.md](../../../features/share-cards/architecture.md)).

## 1. Goal

Every nomination (one show x one speaker) gets one stable, readable short link,
`dlogos.xyz/d/michael-on-lex-fridman`, created the moment its first vote lands and
backfilled for every nomination that already has votes. That link is what people share
and what the share-card images print in the footer, where they print `dlogos.xyz` today.

Success means:

1. After the migration, every nomination with at least one vote has exactly one auto alias.
2. A new nomination has its alias in the same statement as its first vote, whichever
   code path wrote the vote.
3. No vote can fail because of alias generation.
4. Every nomination share (copy link, X, WhatsApp, native sheet, ...) sends the short link.
5. Every stored share-card image prints the entity's share link, or `dlogos.xyz` when it
   has none, and is re-rendered when that link changes.

## 2. Rulings (Brian, 2026-09-28)

| # | Ruling |
|---|---|
| R1 | **Naming:** speaker first name + `on` + whole words of the show name up to ~20 characters, cut at a subtitle. `michael-on-lex-fridman`, `dario-on-all-in`, `sam-on-diary-of-a-ceo`. Not the one-word form (`mark-on-my`, `jeff-on-2`). |
| R2 | **Cards:** both. Card share buttons share the short link, AND the share-card images print `dlogos.xyz/d/<alias>` where they print `dlogos.xyz` today. |
| R3 | **Precedence:** an active admin link wins. The share link is the newest enabled admin alias for the entity, else its auto alias. |
| R4 | **Admin change:** creating, disabling or removing a link re-renders that page's stored cards with the new label. |
| R5 | **Release:** merging to main (and to develop for staging) re-renders all stored share cards with their link, driven by the migration. |
| R6 | **Fallback:** an entity with no enabled alias prints `dlogos.xyz`. |

Assumption to confirm in review: R6 applies to *any* alias, so auto aliases print too.
After the backfill almost every nomination has one; `dlogos.xyz` remains for podcasts and
speakers with no admin link, for a nomination whose alias was disabled, and for a label that
does not fit (section 6).

## 3. Why the naming lives in Postgres

Votes reach `nomination_signatures` from at least four writers: the vote route
(`pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts`), the OAuth
callback path, `services/nomineeProfileService.ts` (`create_nomination_signature`),
ops-runner's campaign activation (`ops-runner/src/people/nominationSignatures.ts`) and admin
seeding. A trigger is the one place none of them can skip. The precedent is
`milestone_signatures_crossed` (20260820100003): statement-level, `REFERENCING NEW TABLE`,
and it never raises. `unaccent` is already enabled for `generate_profile_slug`.

The UNIQUE index on `url_aliases.alias` is what rules out collisions, not a pre-check.
Generation tries candidates in order with `INSERT ... ON CONFLICT DO NOTHING` and keeps the
first that inserts.

## 4. Data model (one migration)

`supabase/migrations/<ts>_nomination_short_links.sql`. Needs @arnob's review before it runs
anywhere (n13), and `npm run migrations:check-order` after it is committed (g103).

1. **`url_aliases.source`** `text NOT NULL DEFAULT 'admin' CHECK (source IN ('admin','auto'))`.
   Existing rows are admin rows. Plus a partial unique index
   `(podcast_id, profile_id) WHERE source = 'auto' AND entity_type = 'nomination'`: at most
   one auto alias per nomination, enforced by the table, so two simultaneous first votes
   cannot mint two.
2. **Naming functions** (`SECURITY DEFINER`, `search_path = public, extensions, pg_catalog`):
   - `alias_tokens(text) -> text[]`: `lower(unaccent(x))`, split on `[^a-z0-9]+`, empties dropped.
   - `nomination_alias_speaker(profile_id) -> (first text, full text)`: see 5.1.
   - `nomination_alias_show(podcast_id) -> text`: see 5.2.
   - `ensure_nomination_alias(p_podcast_id uuid, p_profile_id uuid) -> text`: returns the
     existing auto alias if there is one, else walks the ladder (5.3) and returns the winner.
     Idempotent.
3. **Trigger** `nomination_signatures_ensure_alias`: `AFTER INSERT ... REFERENCING NEW TABLE
   AS ins FOR EACH STATEMENT`. For each distinct `(podcast_id, nominee_profile_id)` in `ins`
   with no auto alias, calls `ensure_nomination_alias` inside its own
   `BEGIN ... EXCEPTION WHEN OTHERS THEN RAISE WARNING` block, so one bad pair cannot skip
   the others and nothing reaches the vote. The no-alias check is an index probe; only a
   first vote does real work.
4. **View `share_link_aliases`** `(entity_type, podcast_id, profile_id, alias)`: the one
   winning share link per entity (R3). `DISTINCT ON (entity_type, podcast_id, profile_id)`
   over `url_aliases WHERE NOT disabled`, ordered `source = 'admin' DESC, created_at DESC`.
   This is the single source every reader uses: the share-links route, the vote response,
   the release job. SELECT granted to service_role only, like the table.
5. **Queue `share_card_regen_queue`** `(entity_type, podcast_id, profile_id, reason,
   enqueued_at, attempts, last_error)`, unique on `(entity_type, podcast_id, profile_id)`
   `NULLS NOT DISTINCT` (a podcast or speaker row has a NULL ref, which a plain unique index
   would not dedupe), service-role only. Rows mean
   "this entity's stored cards may print the wrong link".
6. **Backfill**, in the same migration, after the objects above exist:
   - `ensure_nomination_alias` for every distinct `(podcast_id, nominee_profile_id)` in
     `nomination_signatures`, ordered by vote count DESC then first vote ASC, so the
     most-supported nominations get the plainest names (~3.4k pairs on prod).
   - Enqueue every nomination with a vote, plus every podcast and speaker that has an
     enabled admin alias.
   - Re-running the migration's body is a no-op (ensure is idempotent, the queue upserts).

## 5. Naming rule

### 5.1 Speaker part

- Name source, first non-empty: `first_name || ' ' || last_name`, `username`,
  `x_handle` without `@`.
- `alias_tokens`, then drop honorifics `{dr, mr, mrs, ms, sir, prof, professor, rev}`.
- `first` = first token. `full` = all tokens joined with `-`, whole words up to 30 chars.
- No Latin tokens (a Thai or Arabic name folds to nothing): use the handle's tokens, then
  the profile slug without its 6-hex suffix, then `guest`.

### 5.2 Show part

- Cut the podcast name at the first subtitle separator, if at least one word precedes it:
  `:`, `|`, `–`, `—`, ` - `, `(`, ` w/ `, ` with ` (case-insensitive).
- `alias_tokens`; drop leading `{the, a, an}`; drop a trailing `{podcast, pod, show}`.
- Keep whole words while the joined length is at most 20; then drop trailing
  `{of, and, the, a, an, with, on, in, for, to}`.
- Empty: the first token of the uncut name, then the podcast slug without its hex suffix,
  then `show`.

### 5.3 The ladder

Tried in order until one inserts:

1. `{first}-on-{show}`
2. `{full}-on-{show}` (skipped when it equals 1)
3. `{full}-on-{show}-2` ... `-99`
4. `{full}-on-{show}-{6 hex}` (unreachable in practice; guarantees termination)

Every candidate is truncated to 60 on a hyphen boundary and matches the existing
`^[a-z0-9]+(-[a-z0-9]+)*$` CHECK. The shortest is `x-on-y` (6 chars), above the 3-char floor.
A disabled or admin row holds its name, so an auto alias can never take a link someone printed.

### 5.4 Expected output (measured against 60 prod nominations, 2026-09-28)

| Speaker x show | Alias |
|---|---|
| Michael Malice x Lex Fridman Podcast | `michael-on-lex-fridman` |
| Michael Saylor x The Joe Rogan Experience | `michael-on-joe-rogan-experience` |
| Dario Amodei x All-In with Chamath, Jason, Sacks & Friedberg | `dario-on-all-in` |
| Sam Altman x The Diary Of A CEO with Steven Bartlett | `sam-on-diary-of-a-ceo` |
| Elon Musk x This Past Weekend w/ Theo Von | `elon-on-this-past-weekend` |
| Dr John Vervaeke x The Beyond Tomorrow Podcast with Julian Issa | `john-on-beyond-tomorrow` |
| Andrew Huberman x Pod Save America | `andrew-on-pod-save-america` |
| A second "Michael" on JRE | `michael-malice-on-joe-rogan-experience` |

Known weak case: `WTF is with Nikhil Kamath` gives `satya-on-wtf-is`. An admin link fixes
any one case, and wins by R3.

## 6. The printed link on share cards

- **Field:** `CardCta.siteLabel?: string | null`, drawn through one `resolveSiteLabel(cta)`
  in `lib/canvas-share/candidates/copy.ts`. This is the same shape the unmerged BLD-2471
  branch (`feature/bld-2471`, t146) uses for its per-template printed URL, so the two merge
  cleanly. If both exist, BLD-2471's per-template admin text wins, then the share link,
  then `SITE_LABEL`.
- **Label text:** `shareLinkLabel(alias) = "dlogos.xyz/d/" + alias` (lowercase, no scheme,
  as `dlogos.xyz` is printed today). One pure helper in `lib/urlAliases/shareLink.ts`.
- **Draw sites (all three):** `drawFooter` (right-aligned on the CTA midline),
  `drawStackedFooter` (the vote card: centred between hairlines), and
  `draw-podcast-print.ts`'s board footer.
- **Fit rule:** measure the label. If it would overlap the CTA (right-aligned) or run past
  the hairline span (stacked), print `SITE_LABEL` instead. A shrunk URL nobody can read is
  worse than the plain domain. Pinned by a test with a 60-char admin alias.
- **One seam for every surface:** the label rides on the CTA, which every family already
  passes to its footer. It is set in the two places that already resolve per-page
  overrides for every card:
  - stored cards: `withEntityOverrides` in `lib/canvas-share/generate.ts` also resolves the
    share link (`fetchShareLink(entity)`), so the page-mount hook, the vote chokepoint, the
    share modal and the hub's Regenerate all inherit it;
  - on-screen cards: `applyOverridesToCandidate(item, overrides, { siteLabel })`, used by
    the hub gallery (`ShareCardsSection`) and the public share sections (`pageShareLogic`).
  - The rally deck (`prototypes/nominate/components/shareCard.ts`) and the Spin/Swipe decks
    get the label from their data; any deck that does not route through the seam prints
    `dlogos.xyz` until wired, and the plan lists each.

## 7. When stored cards are re-rendered

Stored cards live at deterministic paths (`share/guest/<pod>/<guest>/{gd,gc,gt,gr,gh}.jpg`,
`share/podcast/<pod>/pd.jpg`, `share/speaker/<guest>/sd.jpg`) and are minted by browsers
today: an existence check skips any card already stored. So a card is only redrawn when
something deletes it or overwrites it.

| Event | What re-renders | Mechanism |
|---|---|---|
| First vote | That nomination's cards | Unchanged. The vote route already deletes the variants on every vote; the voter's chokepoint re-mints `gd`, now printing the alias the trigger just created. |
| Admin creates, disables or removes a link | That page's cards | The hub runs its existing Regenerate-all (upsert, no delete, so the page is never without a card) right after the save succeeds. The links route also enqueues the entity as a backstop. |
| Merge to develop / main | Every queued entity | New job after the migration (section 8). |
| Page visit | Missing cards only | Unchanged: `useEnsureShareImages` mints what is absent. |

**Considered and rejected: regeneration on page visit only.** It is what the site already
does for missing cards, and extending it to stale cards needs a per-card record of what it
printed. Its limits decide it: link-preview crawlers (X, Slack, iMessage) never run
JavaScript, so a page nobody opens keeps its old card; forcing a redraw by deleting cards
leaves the og:image missing until someone visits (the live g207 breakage). It stays as the
path for missing cards.

## 8. The release job (server-side renderer)

- **Script:** `scripts/share-cards/regen-queued.ts` (replaces the disabled
  `regen-share-images.ts`, which draws the retired templates). It drains
  `share_card_regen_queue` and renders with the SAME draw code as the browser:
  `drawCandidate` on an `@napi-rs/canvas` canvas, Author registered via `GlobalFonts`,
  images fetched server-side. `loadCandidateImages` gains an injectable image loader; the
  draw code itself does not change. This is the "server-side renderer for the candidates
  register" that share-cards.md lists as owed.
- **Same inputs as a browser mint:** it resolves the entity's `page_config.share_overrides`
  exactly as `applyOverridesToDefaultOpts` does, so an admin's saved images, background and
  CTA survive, and reads the label from `share_link_aliases`. It never touches custom
  uploads (`c1..c9`) or content-hash rally cards.
- **What it writes:** all five nomination tones, `pd` and `sd`, upserted to the
  deterministic paths. On success it deletes the queue row; on failure it records
  `attempts` + `last_error` and leaves the row. It also mints any `gd` that is missing, which
  repairs the g207 broken og:images for every nomination with a vote.
- **Skips:** hidden nominations (`page_config.hidden`) and entities whose page cannot be
  resolved.
- **Workflows:** a new `regen-share-cards` job in `deploy-supabase-to-staging.yaml` and
  `deploy-supabase-to-production.yaml`, `needs: deploy` (so it runs after the migration),
  plus `workflow_dispatch` to re-drain after a failure. An empty queue exits in seconds, so
  later merges cost nothing. New secrets `STAGING_SUPABASE_SERVICE_ROLE_KEY` and
  `PRODUCTION_SUPABASE_SERVICE_ROLE_KEY`; the URL is derived from the existing project-id
  secret. `CI.md` updated in the same change.
- **Cost:** ~3.4k nominations x 5 tones, concurrency 8, show artwork cached per podcast.
  Estimated 10 to 20 minutes, measured on staging before the release.

## 9. Sharing the short link

- **Rewrite at the chokepoint:** `runShare` in `hooks/useShare.ts` rewrites the URL when
  the target has a known share link. `shortShareUrl(url, alias)` (pure, in
  `lib/urlAliases/shareLink.ts`) only rewrites the entity's own root page
  (`/podcasts/<pod>/guests/<guest>`, and `/podcasts/<pod>`, `/profiles/<slug>` for admin
  links), keeps the query string (`?ref=`, `?t=`, `?engage=` survive the 307), and leaves
  anything else alone. No link known: the long URL, unchanged.
- **Where useShare gets the link:** `useShare` looks it up itself from the target it already
  receives (`podcastId` + `nomineeProfileId | nomineeSlug | nomineeXHandle`), so ~20 callers
  change nothing. It is a TanStack query (`shareLinkKeys` in `lib/queryKeys.ts`) whose
  queryFn goes through a small batcher: every share button rendered in the same tick
  becomes one `GET /api/v2/share-links` request (a 24-card grid is one call). `useShare`
  also runs on bare `getLayout` routes with no `QueryClientProvider` (g149), so the query
  passes an explicit client: the context's, or a module-level fallback.
- **Primed where it is already known:** the vote route returns `share_alias` beside
  `signature` (read from the view after the insert, where the trigger has already run), and
  `postNominationSignature` seeds the query, so the rally step right after a first vote
  shares the new link. The nomination page's SSR reads it once and seeds it too.
- **Route:** `GET /api/v2/share-links?n=<kind>~<podcast>~<profile>,...` (max 50),
  `withPublicReadApi`, service-role read of `share_link_aliases`, profile resolved slug
  first then `@handle` (g176). Answers `{ success, data: { [key]: { alias, url, label } | null } }`,
  `s-maxage=60, stale-while-revalidate=300` (the same window `/d/` hits use).
- **Analytics:** `runShare` adds `link_type: "short" | "full"` to the `share_v1:*` event it
  already fires. `docs/analytics-events.md` updated. No new event.

## 10. Admin hub

- The Links panel shows the auto alias with an **Auto** chip, and whichever link is the
  current share link with a **Shared** chip (R3 made this non-obvious).
- Create, remove and a new disable/enable toggle re-render the page's cards (section 7).
- Removing the auto alias is allowed; the next vote mints it again (likely the same name).
  Disabling it keeps the name reserved, which is the right way to retire it.

## 11. Edge cases

- **Rename of a show or speaker:** the alias does not change. The destination follows the
  new slugs (existing `/d/` behaviour), and the alias surviving a rename is the point.
- **Nominee with no profile row:** signatures always carry `nominee_profile_id` since the
  2026-06 consolidation; a NULL is skipped.
- **Hidden nomination:** gets an alias (harmless), is skipped by the release job, and its
  `/d/` link lands on the page's own 404.
- **Merged profiles:** `ON DELETE CASCADE` removes the alias with the losing row; the
  surviving profile's next vote mints its own.
- **CDN freshness:** re-rendered cards upsert to the same path, so the bucket's cache
  (default 1 hour) and X's own card cache (about a week) can show the old image for a while.
  Not addressed here.

## 12. Demo mode

`url_aliases` is already fixtured (empty). Add a few auto rows for the demo nominations and a
`share_link_aliases` fixture so the share-links route and the rewrite are exercised.
`share_card_regen_queue` goes in `OUT_OF_DEMO_SCOPE` (only the links route and a script
touch it). `coverage.test.ts` enforces both.

## 13. Testing

- **pgTAP (on the PR's preview branch):** naming cases from 5.4 incl. honorific,
  non-Latin, subtitle cut, trailing generic word; the ladder under a forced collision; the
  trigger mints exactly one alias on a first vote and none on a second; a bulk insert of
  two votes for a new pair mints one; a naming failure does not fail the vote; view
  precedence (admin newer beats auto, disabled ignored); backfill idempotence.
- **Jest:** `shortShareUrl` (root only, query kept, sub-pages untouched), `shareLinkLabel`
  and the fit rule (60-char admin alias falls back), `useShare` rewrite and fallback, the
  share-links route (envelope, batching cap, slug-first resolution), the links route
  enqueue + chips, the regen script with storage mocked.
- **Pixel parity:** the same three fixtures rendered in Chromium and by the Node renderer,
  mean channel difference under a set threshold, before the job may run anywhere.
- **Gates:** tsc, eslint, jest (same failing set as develop), `next build`,
  `migrations:check-order` after commit, the demo coverage test.
- **End to end on testnet after merge to develop:** the job drains; a sampled `gd.jpg`
  prints its alias; a share from the nomination page sends `/d/<alias>`; that link 307s to
  the page with `?ref=` intact; a first vote on a new pair returns `share_alias`.

## 14. Out of scope

- Auto aliases for podcasts and speakers (admin links for them still print and share).
- Tighter cache control on stored cards.
- Anonymous overwrite of stored cards through `/api/v2/share-image/upload`
  (pre-existing; worth its own ticket).

## 15. Risks

| Risk | Mitigation |
|---|---|
| Node and browser render differently (fonts, text metrics) | Same draw code; pixel-parity gate first; spike on one card is the plan's first task |
| PR #2244 (perf) deletes Author `.ttf` files | The renderer prefers woff2 if `@napi-rs/canvas` loads it; otherwise keep the TTFs; coordinate with @arnob |
| Prod service-role key in GitHub secrets | The workflow already holds the prod DB password; scope the key to the one job |
| A bad naming rule ships to every nomination at once | pgTAP cases + a staging run + reviewing the staging alias list before main |
