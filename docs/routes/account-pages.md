# /notifications, /pledges, settings

_Account pages (notifications, pledges, settings) — App Router_

## Architecture

**Status: Built, in QA** (2026-09-29, branch `perf/app-router-cutover`). The App Router twins of
the signed-in account pages, beside the untouched Pages routes. One doc for the family: all
five are per-viewer, `noindex`, and share one design problem — the fan's data is readable only
with a verified Supabase session, which the server does not have.

| App Router path | Pages route | Files |
|---|---|---|
| `/notifications` | `legacy/pages-router/pages/notifications.tsx` → `components/notifications/NotificationsPage.tsx` | `app/(app)/notifications/` |
| `/pledges` | `legacy/pages-router/pages/pledges.tsx` → `legacy/pages-router/components/pledges/PledgesDashboard.tsx` | `app/(app)/pledges/` |
| `/pledges/[id]/complete` | `legacy/pages-router/pages/pledges/[id]/complete.tsx` | `app/(app)/pledges/[id]/complete/` |
| `/pledges/[id]/update-card` | `legacy/pages-router/pages/pledges/[id]/update-card.tsx` | `app/(app)/pledges/[id]/update-card/` |
| `/profiles/[slug]/edit` | `legacy/pages-router/pages/profiles/[username]/edit.tsx` → `components/profile/UserSettingsForm.tsx` (deleted 2026-10-21) in `AuthProtectedPage` | `app/(app)/profiles/[slug]/edit/` |

**In use (§2a):** reached from the signed-in chrome (bell, profile menu → Settings), the fan
profile (View my pledges, Settings, the owner's pledge strip), notification rows, and
emails (`/pledges`, `/pledges/<id>/update-card` from the Stripe decline email built in
`services/pledges/webhook/shared.ts` — that URL shape is a contract and is unchanged).

### Design pillars

1. **The cookie is identity for chrome, not proof for private data.** `dlogos_user` can be
   minted through the shallow (email-only, unverified) login for any existing email, so the
   server uses it only to decide *which shell* to render (redirect, owner vs visitor, unread
   count — the shell bell already reads that count). Everything private is proven with the
   fan's **Supabase access token**: the settings form in the browser (the fan's RLS-scoped
   client); the notification inbox and the pledges dashboard through their Server Actions, which
   take the token as an argument and verify it (`guard` `auth: "fanToken"`, `resolvePledgeBacker`,
   the same proof the pledge routes require); `services/notifications` (Drizzle) then scopes every
   statement to that profile's `supabase_user_id` in SQL. One bounded exception: the
   pledges pages' and the inbox's skeleton fits (one viewer hole each) read the cookie's profile's
   pledges or first inbox page on the server and write layout numbers only (how many cards, how tall
   each part is), never an amount, a name, a word or an id. The settings card is the cookie's to
   decide (owner or not, and the form's own row, as before), so it is a server viewer hole
   (2026-10-22, "Server holes" below).
2. **The server decides what it can, first.** Notifications: no identity cookie, or a profile
   with no Supabase user → a real 307 to `/` before anything renders (Pages: a client
   redirect after hydration). Settings: unknown slug → real 404; a visitor → "Access Denied" in
   the first HTML.
3. **The pledges dashboard and the engine are both unfrozen** (PR 16; the engine 2026-10-16,
   services.md §7). `/pledges` reads (list, detail, beneficiaries, receipts) and writes (revoke,
   renew, reaffirm, reactivate) through `_lib/actions.ts` over `services/pledges`, each on `guard`
   (`auth: "fanToken"`) + `callService`: a refusal answers the registry code (`sign_in` shows the
   signed-out state) with the engine's sentence, and the action words each success. Revoke stays non-optimistic (a charge in flight defers it): the card shows "Revoking…"
   (`useOptimistic`), then the server's canonical row, and `clearLocalPledge` runs only when the
   revocation landed. Each write is captured on the server (`pledges_v1:revoked` / `renewed` /
   `reaffirmed` / `reactivated`).
4. **The per-pledge Stripe screens write through Server Actions** (`/pledges/[id]/complete`,
   `/update-card`): the retry and card-update intents are `retryPledgeChargeAction` /
   `prepareCardUpdateAction` (`guard` `fanToken` + `callService` over `services/pledges/recovery.ts`;
   the `POST /api/v2/pledges/[id]/{retry,update-card}` routes went to `legacy/app-router/` on
   2026-10-16) and Stripe Elements. Their reads are the dashboard's Server Actions
   (`_lib/pledgeScreen.ts`: `usePledgeDetail` over `loadPledgeDetail`; the retry's webhook poll,
   `waitForPledgeConfirmation`, over `loadPledgeConfirmation`, one look per call). No client cache.

### Sections / islands

| Page | Server | Client island(s) |
|---|---|---|
| notifications | the static frame (`explore.module.css` `.root` + `notifications.module.css`), `HexagonGradientDefs`, `BrowsePageEffects` (page view, tracked links); the `fit` viewer hole (`_lib/viewerHoles.tsx`, `_lib/inboxFit.ts`) | `InboxView` (`ViewerView` over `loadNotificationsInbox`, the fan's token) → `NotificationsInbox` (header, filters, rows, Show older) |
| pledges | the static frame and skeletons (`PledgesFrame`, `PledgesDashboardSkeleton`); the `fit` viewer hole (`_lib/viewerHoles.tsx`) | `PledgingUiGate` → `PledgesDashboard` (list, detail, renewal panel; receipt and revoke dialogs on intent) |
| complete / update-card | metadata; the screen skeleton (`PledgeScreenSkeleton`) and its `fit` viewer hole; the id read inside the `<Suspense>` | `CompletePledge` / `UpdateCard` (+ Stripe Elements, `/pure`, lazily) |
| settings | slug gate (`settingsGate` over `loadProfileGate`, shared with the profile page); the `settings` viewer hole (`_lib/viewerHoles.tsx`: owner check + the form's own row, or the denial; signed out the denial) | `SettingsGate` (the `AuthProtectedPage` states) → lazy `UserSettingsForm` |

### Reads

| Read | Page | Source | Where | Invalidation |
|---|---|---|---|---|
| the inbox's first page + the fan's `supabase_user_id` | notifications | `loadNotificationsInbox(token)` (`_lib/actions.tsx`: `guard` fanToken, then `services/notifications` `listInbox` beside `loadViewerProfile`, one wave) | Server Action, after hydration (`InboxView`) | per visit |
| notification rows (50 / page, cursor) | notifications | `loadInboxPage(token, cursor)` (`_lib/inboxActions.ts`: `guard` fanToken → `callService`) → `services/notifications` `listInbox`: ONE statement (`inboxPageQuery`: the page, each row's assets joined by its metadata keys, the unread count on page 1) | Server Action | realtime channel + focus refetch (page 1), Show older |
| unread count (shell bell) | shell | `loadUnreadNotificationCount(profileId)` → `services/notifications` `countUnread` (one count, 0 on a failed read) | server | per request; realtime in the browser |
| unread count, live | shell bell | `GET /api/v2/notifications?limit=1` (`notificationsLive.ts`; a native `guardRequest` route over the same `listInbox`; no live Supabase session, a wallet-only fan included, is an empty inbox, never `sign_in`; PATCH dropped 2026-10-16) | browser, bearer: HTTP by design (a shell-wide poll on every realtime change and focus would queue behind the page's own actions) | realtime channel + focus |
| skeleton fit: the fan's pledges, the selected one's timeline | pledges | `pledgesViewerHoles` → `listBackerPledges` beside `getSelectedBackerPledgeDetail` (the deep link when it is theirs, else their newest; one wave; service role, the identity cookie's profile) | server viewer hole, uncached, after `connection()` | per request |
| skeleton fit: the pledge in the URL | complete, update-card | `pledgeScreenViewerHoles` → `getBackerPledgeDetail` (the same, as the viewer's own) | server viewer hole, uncached, after `connection()` | per request |
| pledges + beneficiaries + nominee slugs + the opened pledge's detail | pledges | `loadPledgesDashboard(token, ?pledge)` → `getPledgesDashboard` (`listBackerPledges`, `listVerifiedOrganizations`, `listBackerNomineeSlugs`, `getSelectedBackerPledgeDetail`: six statements, one wave) | Server Action, after hydration | per visit; again after a write |
| one pledge's timeline + transactions | pledges | `loadPledgeDetail(token, id)` → `getBackerPledgeDetail` (row, ledger, timeline: three statements, one wave, each scoped to the backer inside itself, `backerPledgeRef`) | Server Action, on select | per selection; dropped after a write |
| receipts (D10) | pledges | `loadPledgeCommunications(token, id)` → `listPledgeCommunications` | Server Action, when the dialog opens | per open |
| pledge, detail | complete, update-card | `loadPledgeDetail(token, id)` → `getBackerPledgeDetail` | Server Action, after hydration | per visit; again after a card is saved |
| pledge confirmation (retry) | complete | `loadPledgeConfirmation(token, podcastId, id)` → `getPledgeStatus`, then `getBackerPledgeDetail` once confirmed | Server Action, polled (12 × 1.2 s) | per look |
| profile by slug (gate) | settings | `loadProfileGate` (the profile page's entity tier; one indexed read) | server | per request |
| own profile row (the form's values) | settings | `settingsViewerHoles` → `getOwnProfile` (one statement: the row and the reserved-handle check, since 2026-10-22), beside the gate (one wave) | server viewer hole, uncached, after `connection()` | per request |
| skeleton fit: the fan's first inbox page | notifications | `notificationsViewerHoles` → `listInbox` (the identity cookie's profile; layout numbers only) | server viewer hole, uncached, after `connection()` | per request |

**Caching strategy (documented, not built):** none of these pages is cacheable as a shared
render — every one is viewer-scoped. The only server reads (viewer profile, unread count,
profile gate) are already the shell's / profile page's rows in
[app-router-caching.md](../archive/2026-10-app-router-docs/app-router-caching.md); the gate would be `profile:<id>` tagged as on
the profile page. Nothing new to tag.

### v2 caller spec (§16)

| Read | Today | Subject | Fields rendered | Note |
|---|---|---|---|---|
| notification inbox page | `services/notifications` `listInbox`: one Drizzle read scoped by a `supabase_user_id` subselect + `enrichNotifications` (≤ 4 batched lookups) | `(to = the profile's auth user id, cursor)` | `id, type, severity, message, metadata, read, read_at, created_at` + assets | viewer-scoped; a `get_notifications_page` would fold the enrichment in. Implied index `notifications (to, created_at DESC)` and `(to) WHERE read = false` — verify with `EXPLAIN` first |
| pledge list → nominee slug | `PledgeContract` has `nominee_profile_id` + `guest_x_handle`, no slug | pledge | `nominee_slug` | the contract still carries no slug; the dashboard reads the backer's nominee slugs beside the list (`listBackerNomineeSlugs`, same wave) |

### Writes

| Action | Chokepoint (unchanged) | Analytics |
|---|---|---|
| mark one read / mark all read | `markInboxRowRead(token, id)` / `markInboxAllRead(token)` (`_lib/inboxActions.ts`) → `services/notifications` `markRead` / `markAllRead` (`guard` fanToken → `callService`; `not_found` for a row that is not the fan's); optimistic, rolled back by a refetch with a toast on failure. The one-row write is sent before the row's link navigates; every notification target is an App Router page now (a soft navigation keeps the request alive), so the Pages-era `keepalive` is gone | none on Pages either |
| revoke pledge | `revokePledgeAction(token, id)` → `services/pledges` `revokePledge` (the cancel-later route's logic) | `pledges_v1:revoked`, server |
| renew / reaffirm / reactivate | `affirmPledgeAction(token, id, action)` → `renewPledge` / `reaffirmPledge` / `reactivatePledge` | `pledges_v1:renewed` / `reaffirmed` / `reactivated`, server |
| retry charge | `retryPledgeChargeAction(token, id)` → `prepareChargeRetry`, `stripe.confirmPayment`, `waitForPledgeConfirmation` | `pledges_v1:retry_prepared` / `refused` (reason `retry`), server |
| replace card | `prepareCardUpdateAction(token, id)` → `prepareCardUpdate`, `stripe.confirmSetup` | `pledges_v1:card_update_prepared` / `refused` (reason `card_update`), server |
| save settings / avatar / email change / X link-unlink | browser Supabase client (RLS), `profileService.uploadAvatar`, the `requestEmailChange` Server Action (2026-10-30: `services/auth` sends the new address Supabase's confirmation link), `useTwitter` (the wallet add-email went with the wallet login, 2026-10-14: an account with no email sees a "No email connected" note, no control) | none on Pages either; sign-in captures come from the shared auth hooks |
| sign in / verify (settings) | `SignInDialog` (shared auth hooks) | `auth_v1:*` via `useAuth` |

Every one of these user actions is **untracked on the Pages route too** (no `captureEvent` in
the notifications, pledges or settings components or hooks) — a capture gap to close at its
chokepoints (tech-debt), not introduced here.

### Copied components (§2c)

| Pages source | App Router copy | Converted |
|---|---|---|
| `NotificationsPage` + `useNotifications` + `useNotificationActions` | `notifications/_components/NotificationsInbox.tsx`, `_lib/inboxApi.ts` | SWR → local state + Server Actions (`_lib/inboxActions.ts`, 2026-10-15; were direct route calls); realtime lazily imported, own channel name; buckets relative to the read time |
| `NotificationRow`, `NotificationMark`, `EmptyState` | `notifications/_components/*` | `SiteLink` rows; App Router `Marks` / `BlinkerArrow` / hexagon; lottie split out |
| `PledgesDashboard` | `pledges/_components/PledgesDashboard.tsx` | router query → prop; selection derived; takeover → `/nominate` pledge step; slug links; artwork proxied; clock via `useMinuteClock` |
| `PledgeRenewalPanel`, `PledgeCommunicationsList`, `usePledgeCommunications` | `pledges/_components/*` | `SiteLink`; `now` required (no clock in render) |
| `V3Primitives.GreenRingAvatar` | `pledges/_components/GreenRingAvatar.tsx` | hook-free (initials under the image) |
| `legacy/pages-router/pages/pledges/[id]/complete.tsx` | `[id]/complete/_components/CompletePledge.tsx` | `@stripe/stripe-js/pure`; title via `document.title`; `useUserPledgeDetail` / `usePodcastPledge` → `_lib/pledgeScreen.ts` over Server Actions |
| `legacy/pages-router/pages/pledges/[id]/update-card.tsx`, `PledgeCardUpdateForm` | `[id]/update-card/_components/*` | same (`usePledgeDetail`; the card's save re-reads the pledge) |
| `legacy/pages-router/pages/profiles/[username]/edit.tsx`, `AuthProtectedPage`, `UserSettingsForm` | `(app)/profiles/[slug]/edit/page.tsx`, `_components/SettingsGate.tsx`, `UserSettingsForm.tsx` | server gate + owner check; Pages auth dialogs → `SignInDialog`; form lazy; react-hook-form → `useActionState` + Zod (2026-10-21) |

Imported, not copied (pure modules): `components/notifications/{notificationCopy,notificationTreatments}.ts`,
`components/pledges/{pledgeActions,pledgeOutcome,pledgeStatusTag,pledgeSurfaceCopy,pledgeWindow,eventDescription,renewalPanelState,deepLink,authedFetch}.ts`
(the copy registers and state resolvers — forking them would fork the money copy), and the
stylesheets `notifications.module.css`, `explore.module.css`.

### Deviations from the Pages routes

- **Notifications redirect on the server** (cookie + `supabase_user_id`), then the Pages
  client check (`useAuthState`) still runs. A deep session that exists only in localStorage
  with no identity cookie is redirected (AppShell's known limit).
- **The bell and the inbox are two islands.** On Pages one SWR key kept them in step; here the
  bell follows through its realtime channel after a mark-read (a moment later, not the same frame).
- **"Change pledge" / "Start a new pledge" navigate** to `/nominate?entry=pledge&…&back=/pledges`
  instead of opening a takeover over the dashboard. Before the nominee slug arrives (or with
  none) they link to the nomination page's `#pledge` entry.
- **Links name nominees by slug** (Pages built handle URLs that 308).
- **Selecting a pledge sticks** across refetches (Pages re-applied `?pledge=` whenever the list
  changed, overriding a click).
- **Settings:** unknown slug → 404 (Pages: "Profile not found" with 200); the page is keyed by
  slug, not username; it has a title ("Account Settings | dLogos"; Pages had none); after a
  verification sign-in the session is re-checked (Pages stayed on "Verification Required" until
  a manual refresh); the profile is re-read when the account changes, not on every auth-state
  broadcast.
- **Per-pledge screens** show their skeleton (fitted to the pledge) until the pledge is read,
  instead of a "Loading" line; a malformed or foreign id still gets 200 + "We couldn't find that
  pledge." (a 404 would disclose which ids exist), and the fit already draws that box.
- **Canonical URLs** are the real paths (Pages' default `SEOHead` pointed `/notifications` and
  `/pledges` at `/`, `index,follow`). These pages must stay `noindex` after the cutover.

### Verification (2026-09-29, dev server :3100, staging data)

Signed out only — no signed-in session was obtainable in this environment (no browser tool, no
OTP inbox), so the signed-in states, realtime, the dashboard with pledges, Stripe Elements and
the settings form were **not** exercised.

| Check | Result |
|---|---|
| `/notifications` signed out | 307 → `/` (Pages: 200, client redirect) |
| `/pledges` (localhost, allowlisted host) | 200, dashboard SSR with "Checking your account." |
| `/pledges/<uuid>/complete`, `/update-card` | 200, frame + "Back to pledges", titles |
| `/profiles/dario-amodei-335acb/edit` signed out | 200, "Access Denied" + site footer, canonical `/profiles/<slug>/edit`, `noindex` |
| unknown slug `/profiles/<none>/edit` | 404 |
| Googlebot on `/pledges` | title, canonical `/pledges`, og, `noindex, nofollow` |
| `tsc`, eslint (files), jest (links test, `mocks/demo`, `pagesRouterReach`) | clean / green |

### Strengths & weaknesses, for the next refactor

**Strengths:** the notifications redirect and the settings access decision are server-side and
instant; Stripe.js and the settings form stay out of first-load JS; no new write path — every
money write is the Pages chokepoint.

**Weaknesses / next:**
- **Almost everything is client-rendered**, by necessity: the verified-session rule. The fix is
  an identity the server can trust — a Supabase session cookie (`@supabase/ssr`) read in
  Server Components — after which the inbox's first page, the pledge list and the settings
  values can be server reads (the inbox and pledge reads and writes are already Server Actions
  that take the token; the settings writes are not). That is cross-cutting (auth), not a page
  change.
- **The settings form writes `profiles` from the browser** (RLS) — no API route, no service,
  no analytics; a `services/profileSettings` + route would give it one chokepoint.
- **No analytics on any account action** (see Writes).

```mermaid
flowchart TD
    R["request /…"] --> N["notifications: static shell + InboxSkeleton"]
    N -.->|"loadNotificationsInbox(token): first page, one wave"| NA["services/notifications (+ realtime)"]
    N -.->|no session / no Supabase user| X["redirect → /"]
    R --> P["pledges: static shell + skeletons"]
    P -.->|viewer hole, same response| FH["fit: a sub-500 B style of layout numbers (identity cookie)"]
    P --> G{"PledgingUiGate (host / flag)"}
    G -->|off| H["router.replace /"]
    G -->|on| D["PledgesDashboard (?pledge= from the URL)"]
    D -.->|"loadPledgesDashboard(token, ?pledge): list + opened detail, one wave"| PA["services/pledges (the engine's functions)"]
    D --> F["/nominate pledge step (slug)"]
    N -.->|viewer hole, same response| NFH["fit: the inbox's height (identity cookie)"]
    R --> E["settings: settingsGate(slug)"]
    E -->|missing| NF["404"]
    E -->|"viewer hole, same response: gate + own profile, one wave"| SV{"owner?"}
    SV -->|visitor| AD["Access Denied"]
    SV -->|owner| SG["SettingsGate → UserSettingsForm"]
```

## Working notes

### Server holes (2026-10-22, page.md §6a "Where the viewer is read")

The engineer's rule: every page that belongs to one visitor reads the viewer in server holes; `ViewerView` stays
only where the identity cookie cannot authorize the read.

- **Settings: a server viewer hole.** The page is `ViewerHoles` + one `ViewerSlot` (`settings`, pending
  `SettingsSkeleton`, picked by the hint). Signed in, `settingsViewerHoles` (`_lib/viewerHoles.tsx`) reads the gate
  beside `getOwnProfile` (one wave) and answers the owner's card with the form, or the denial; a failed own-profile
  read answers the card's failed state (`SettingsFailed`). Signed out the slot's default is the denial, after the
  gate. A denial answer carries a small `<style>` that swaps the owner's card skeleton for the denial's box
  (`SettingsDeniedView`), so a signed-in visitor on someone else's page, or a hint whose session is gone, measures
  equal too; it lands in the same chunk as the denial. `getOwnProfile` read the reserved-handle check as a second
  statement keyed by the row's handle; it is now a correlated `exists` in the row's statement (one wave for a fan
  with an X handle; `profileWrites.pglite.ts`). The saved page now holds the skeleton rather than the card (the card
  is the hole's); the page is `noindex` and owner-only. Gone: `_lib/actions.tsx` (`loadSettingsView`) and its rate
  limit (a page render is not rate-limited). `SettingsGate`'s browser session checks are unchanged.
- **Notifications: stays browser-loaded, by name** (page.md §6a): the inbox is proven by the fan's Supabase token,
  which only the browser holds; the identity cookie can be minted by the email-only sign-in, so it is not that proof
  and the inbox moves only with a Supabase session cookie (an auth change, not made here). What changed: the page has
  one viewer hole, `fit` (`_lib/viewerHoles.tsx`, `_lib/inboxFit.ts`), which reads the cookie's profile's first page
  (`listInbox`, one statement) and streams the list part's height (`--nf-l-m/d`) as a sub-500 B `<style>`: layout
  numbers only, the pledges fit's bounded exception. The list's bones keep their box unseen until it lands (`--nf-v`).
  The document now runs a viewer hole on every visit: it is a resumed per-request response (`private, no-store`),
  no longer a pure CDN shell (the cost the proposal named; approved 2026-10-22). The buckets ("Today", "This Week")
  are cut in the server's time zone for the fit and in the browser's for the inbox, so near midnight a long inbox's
  fit can be one heading (54.5 px) off, below the fold.
- **Row times drawn at once.** A notification row's time was `TimeAgoDisplay`, empty until mounted: the rail widened
  after the row painted and rows grew under the reader (CLS 0.05 at 390 on a 24-row inbox, 0.01 at 1440). The inbox is
  rendered only in the browser (the view's action), so the row now draws `formatRelativeTime(created_at, loaded.at)` in
  its first render, relative to the read instant the buckets already use; it refreshes with the inbox (realtime, focus)
  instead of every minute. The last unread row's 8 px margin stays inside the inbox (`display: flow-root`), so the
  fit counts it.
- **Measured** on the demo build (`CIRCLE_NODE_TOTAL=5`, `DEMO_STRICT=1`, 2026-10-22) with a local, uncommitted fixture: the event show with Maya as its manager and 14 responses, and a 24-row inbox for Maya; `check:skeletons` at 1440 and 390 (the inbox with a storage-state copy of Maya's demo session, as the 2026-10-21
  pass did). Settings: signed out (the denial, screen-tall) 76 / 900 and 64 / 844 equal; Maya's own card 1330 and 1406
  equal; Dev on Maya's page (the denial) equal; CLS 0 (0.0003 signed in at 1440: the shell's top bar). `/notifications`,
  Maya, 24 rows: the inbox 2283 and 2434 px equal to its fitted skeleton, the footer in place, CLS 0 at both widths
  (before the row-time fix: 0.01 / 0.05). A stale hint: settings heights equal and the regions 20 / 7 px lower once the
  shell's provider corrects the frame (`/explore`'s baseline: the same 20 / 7 px), CLS 0.086 / 0.008, all the shell's
  content column; before the denial kept a screen-tall frame it pulled the footer into view (CLS 0.51 / 0.59);
  `/notifications` on a stale hint goes to `/` (the view's redirect). Signed out (no hint) the page's first node
  sends the visitor to `/` before the frame paints (`SIGNED_OUT_HOME_SCRIPT`, as `/home`): a full load of the
  landing, CLS 0, where the hop after hydration shifted the landing's column (testnet QA F8: 0.053 / 0.076). Documents: `private, no-cache, no-store` on both
  pages, signed in and out; `next build`: `/notifications` and the settings route `◐`.
- **Proof.** `viewerWaves.pglite.ts`: 1 wave each, signed out and in (settings signed in: the layout's statement,
  the gate, the own profile; the inbox signed in: the layout's and the fit's). `viewerReveal.pglite.ts`: the frame
  before any read; the settings hole on its two reads (about 348 ms at 300 ms per round trip), the inbox's `fit` on
  its read (about 352 ms). Unit tests: `edit/_lib/__tests__/viewerHoles.test.tsx` (one wave, owner, denial, failed,
  signed out), `notifications/_lib/__tests__/inboxFit.test.ts`.

### Data path (2026-10-21, page.md §19)

Re-audited on develop (c8695cf4c), counted from the code's awaits. W = a database round trip on the critical
path; A = a Server Action (a browser → server round trip after hydration). These are per-viewer pages: the
frame is the static shell (CDN) and the viewer's data comes after it, so the method here is: the frame paints
without the viewer read, each region awaits only its own read, and every read (a render's or an action's) is
one wave keyed by what the request already has (the session's profile, the URL's id or slug).

| Page | Region | Awaits, before | Reveals at, before | Awaits, after | Reveals at, after |
|---|---|---|---|---|---|
| /notifications | frame, header skeleton | nothing | shell | nothing | shell |
| | inbox view | A1: cookie viewer → profile (W1) → unread count (W2) | A1 W2 | A1: fan token → profile ∥ first page (rows + assets + unread: one statement) | A1 W1 |
| | inbox rows | A2 after A1 commits: rows (W1) → assets (podcasts ∥ pledges ∥ handles) + unread (W2) → people by id (W3); "Loading your notifications." meanwhile | A2 W3 | in A1 | A1 W1 |
| /pledges | frame, card skeletons | nothing | shell | nothing | shell |
| | `fit` hole (same response) | session → pledges (W1) → selected row (W2) → ledger ∥ timeline (W3) | W3 | session → pledges ∥ opened detail (row ∥ ledger ∥ timeline) | W1 |
| | list card | A1: pledges ∥ directory (W1) → nominee slugs (W2) | A1 W2 | A1: pledges ∥ directory ∥ slugs ∥ opened detail | A1 W1 |
| | detail card | A2 after A1: row (W1) → ledger ∥ timeline (W2) | A2 W2 | in A1 (another pledge on select: A2 W1) | A1 W1 |
| /pledges/[id]/complete, /update-card | frame, screen skeleton | nothing | shell | nothing | shell |
| | `fit` hole | session → row (W1) → ledger ∥ timeline (W2) | W2 | session → row ∥ ledger ∥ timeline | W1 |
| | screen | A1: row (W1) → ledger ∥ timeline (W2); Stripe's React bindings in the screen's chunk | A1 W2 | A1 W1; the payment form, Elements and its bindings a chunk loaded once the intent is prepared | A1 W1 |
| /profiles/[slug]/edit | card skeleton (one boundary) | gate (W1, the profile page's entity read; `generateMetadata` the same) | W1 | unchanged | W1 |
| | settings view | A1: cookie viewer → gate (W1) → own profile (W2) | A1 W2 | A1: gate ∥ own profile | A1 W1 |
| /links | the whole page | nothing (deploy tier, no reads, no viewer) | shell | unchanged: meets the method | shell |

Ranked fixes (all done in this change):

| # | Await that gated | Rule broken | Fix | Gain |
|---|---|---|---|---|
| 1 | the inbox rows behind a second action and three waves | services.md §4 rules 1–2; page.md §5 (no loading message) | the first page with the view (`loadNotificationsInbox(token)`); `listInbox` one statement (`inboxPageQuery` + `withNotificationAssets`) | one browser → server round trip and 4 waves fewer; no "Loading" line |
| 2 | the pledges dashboard's detail behind a second action; the slugs behind the list | rules 1–2 | `getPledgesDashboard` reads the opened pledge (`getSelectedBackerPledgeDetail`, `backerPledgeRef`) and the slugs by the backer (`listBackerNomineeSlugs`) in its one wave | one action and 3 waves fewer |
| 3 | the `fit` hole's three waves (two on the screens) | rules 1–2 | list ∥ opened detail; the detail's row ∥ ledger ∥ timeline | /pledges 3 → 1 wave, screens 2 → 1 (`viewerWaves.pglite.ts`, measured with the base's code too) |
| 4 | the settings view's profile behind the gate | rule 2 | both at once | 1 wave |
| 5 | Stripe's React bindings in the screens' first chunk | services.md §0 (heavy SDKs load on use) | `RetryPayment`, `CardUpdatePayment` via `next/dynamic` | the screens' first-load JS without `@stripe/react-stripe-js` |

- **Proof.** `viewerPages.pglite.ts`: the inbox page and the backer's reads byte-identical to the frozen base
  reads (`_oracle/inbox.ts`, `_oracle/pledgesBacker.ts`) through PGlite and the live client over the wire, and
  one wave each (the dashboard 6 statements, a detail 3, the inbox 1). `viewerWaves.pglite.ts`: every route's
  uncached first visit is 1 wave signed out and in (base: /pledges 3, the screens 2, signed in).
  `viewerReveal.pglite.ts`: each page's frame is complete before any read answers; the `fit` hole and the
  settings region complete on their own reads, within one round trip.
- **Behaviour differences.** The inbox's view now proves the fan with their Supabase token (it read the
  identity cookie): a browser with a cookie but no Supabase session goes to `/` from the view, as the island
  already sent it. A notification whose metadata names an id that is not a uuid costs only its own row's
  picture (the base sent each key set whole, so one malformed id dropped that lookup for the whole page). Rows
  with the same `created_at` are ordered by id (was unspecified). The `fit` hole ignores a `?pledge=` that is
  not a uuid (it fitted the first pledge either way).
- **Browser caching (caching.md §11, per-user pages).** Unchanged: the shell's chrome comes from the browser
  tier; the page's data is its Server Action per visit (POST, never HTTP-cached), nothing else kept in the
  browser. A write shows at once (the inbox's optimistic mark-read; the dashboard's revoke shows "Revoking…"
  then the server's row, money never optimistic).
- **Skeletons and CLS** (demo `next start`, `DEMO_STRICT`, Maya signed in through the real email sign-in, so her
  profile has a Supabase user; `check:skeletons` with a storage-state copy in the scratchpad, since the pages read
  the browser's Supabase session). Signed in, 1440 and 390: `/pledges` list 253/219 and detail 253/655 (1440),
  274/247 and 647/675 (390), every region equal to its skeleton, CLS 0; the screens equal and CLS 0 except
  `/update-card` at 390 (+20 px: the demo's "Pledging is paused" refusal wraps to two lines where the fit reserves
  the one-line "Preparing" box, the open "[S4][gap] The card and retry screens' Stripe form is not fitted" entry);
  `/notifications` CLS 0.21 / 0.33 → 0 and `/profiles/[slug]/edit` 0.32 / 0.54 → 0. Signed out every page CLS 0
  (`/notifications` redirects to `/`). Fixed on the way: the inbox and its skeleton share a screen-tall box
  (`.inbox`; the skeleton is six rows whatever the inbox holds, so a short inbox let the footer rise into view, and a
  per-viewer fit hole is on the proposals list: it would turn the CDN shell into a per-request resume), the empty
  state reserves its Lottie player's 200 px box, and the settings skeleton is picked by the sign-in hint (signed out
  the denial's box, signed in the owner's card at the form's measured height, card and skeleton at least a screen
  tall). The inbox view's action is passed from the server page: imported from a client module, the inbox it renders
  was missing from the route's client manifest ("Could not find the module ... NotificationsInbox").
- **Numbers.** Measured at the end, by the coordinator, across all pages.
- **/nominate** (its own doc): audited this round, changes waiting on #2579 and the IdRef builders of #2578,
  profile and home (the coordinator's proposals list).

### Viewer in the browser (PR 12)

- `/notifications`: a static shell; `loadNotificationsInbox` (`_lib/actions.tsx`) redirects without
  a deep sign-in and returns the inbox (`InboxSkeleton` until then). Since 2026-10-21 it takes the
  fan's token and returns the first page with the view (Data path, above). It no longer exports
  `instant = false`.
- Settings (`/profiles/<slug>/edit`): until 2026-10-22 the owner check was `loadSettingsView(slug)`, a
  `ViewerView` Server Action after hydration; now the page's viewer hole ("Server holes" above).
- `/pledges` reads nothing in its render (unchanged); see PR 16 below.

### The dashboard on Server Actions (PR 16)

- `next build`: `/pledges` is `○` (was `ƒ`, it awaited `searchParams`); `?pledge=` is read by the dashboard
  (`useSearchParams`) inside the page's one boundary, whose fallback is the frame and the cards' pending state.
- Before the session is known, the hint picks each card's state (bones signed in, the signed-out notice signed out),
  so a signed-out visitor never sees bones: CLS 0 at 1440 and 390 (it was 0.56 / 0.69 before that fix). Signed in
  (a test-mode e2e account, one pledge), skeleton vs final: list 223/222 px and detail 869/869 at 1440, 250/250 and
  909/909 at 390. The heights follow the fan's data; they were tuned to one pledge (fitted per fan
  since 2026-10-14, next note).
- Walked signed in, read-only: the list (one pledge), the detail's timeline and the receipt dialog's receipts, all
  through the page's actions; no charge, no revoke. First-load JS 895 → 832 KB; no TanStack in its scripts.

### Skeleton fit (2026-10-14)

- **Per viewer.** `/pledges`, `/pledges/[id]/complete` and `/update-card` each have one viewer hole,
  `fit` (`_lib/viewerHoles.tsx`): it reads the signed-in fan's rows by the identity cookie's profile
  (service role) and streams a sub-500 B `<style>` (`_lib/skeletonFit.ts`, the shared
  `app/_shared/lib/skeletonFit.ts`) in the page's own response. `/pledges`: three card slots, each
  with its notes' height (the amount line's wrap, the disbursement line, the window notice), one
  block of card-height bones for the rest, the detail's five variable parts for the selected pledge
  (`?pledge=` when it is the fan's, else the first), or both empty notices for a fan with none. The
  screens: the blurb, the summary box and the box under it, or the not-found box. Line counts come
  from `app/_shared/lib/textLines.ts` (Segoe UI's advance widths); every other height is the layout's own.
  The busiest fit is pinned under 500 B (`_lib/__tests__/skeletonFit.test.ts`).
- **Request time only.** Each renderer awaits `connection()` before its reads: a runtime
  prerender (the one `cachedNavigations` ran after every render until 2026-10-20) resolves the cookie store, and the
  reads it started there were rejected when it ended (`[pledges] list failed: During prerendering,
  fetch() rejects…` on every signed-in visit, until 2026-10-15). In that prerender the slot stays
  pending; the request render answers it (`_lib/__tests__/viewerHoles.prerender.test.tsx`).
- **Nothing painted is resized.** The fit streams after the static shell, so signed in the
  dashboard's grid is not laid out (`--sk-g`) and a screen's skeleton is invisible (`--sk-sv`)
  until it lands; every answer of the hole sets them (a fan with no fit gets the defaults), and the
  frame is at least a screen tall, so the footer stays below the fold meanwhile.
- **Fixed on the way:** the list cards' columns are `minmax(0, …)` (a long show name made a phone's
  column 429 px wide in a 390 px window, so the cards were clipped and text that should wrap did
  not); a card's button is a block (an inline-block's baseline added 3 px under a text-xs last line).
- **The screens are frame first** (`instant = false` gone): the id is read inside the screen's
  `<Suspense>`; a `SAVED_PAGES` sample id is prerendered so the shell's nav knows the pathname. The
  islands show the same skeleton until the pledge is read (no "Loading" line). `next build`:
  `/pledges` `◐` (was `○`), both screens `◐` (were blocking).
- **Measured** (local `next start` of the merged branch, 16.3.6, staging data, internal test
  accounts with 0, 1, 2, 4, 5 and 19 pledges; signed in by a minted identity cookie, the dashboard's
  two read actions answered with each fan's own rows read through the same services, because a
  Supabase session cannot be minted here: tech debt below). Skeleton vs final, page px (top /
  height), every region:

| Fan | 1440: list | 1440: detail | 390: list | 390: detail | CLS 1440 / 390 |
|---|---|---|---|---|---|
| 0 pledges | empty notices (no region) | | empty notices | | 0.0011 / 0 |
| 1 | 253/219 = 253/219 | 253/1139 = 253/1139 | 274/247 = 274/247 | 647/1199 = 647/1199 | 0.0011 / 0 |
| 2 | 253/454 = | 253/889 = | 274/510 = | 910/929 = | 0.0011 / 0 |
| 4 | 253/828 = | 253/1105 = | 274/876 = | 1276/1205 = | 0 / 0.0004 |
| 5 | 253/1063 = | 253/1165 = | 274/1103 = | 1503/1265 = | 0.0011 / 0 |
| 19 | 253/4041 = | 253/697 = | 274/4133 = | 4533/753 = | 0.0011 / 0 |

  Signed out (the official `check:skeletons`, no cookie): `/pledges` and both screens (an id that
  is no one's) match, CLS 0 at both widths. Before this change, signed in, the one-pledge fan's
  detail had grown to 1139 px against an 869 px skeleton, and every other fan's heights differed
  from the one-pledge skeleton by up to 3,800 px.

## Tech debt

## [S3][gap] Parity and conformance gaps open after PR 18 (2026-10-13)

What: the App Router parity audit's open items for this route, each with its file and fix: the
[gap register](../features/app-router-parity.md#profile-landing-fan-dashboard-and-account-pages). Items marked **fixed** there are done (PR 18, PR 19); the rest are
open. Fix: work through them; delete this entry when none is left.

## [S4][ux] `/notifications` on a stale sign-in hint still leaves after hydration (2026-10-22)

What: a visitor with no hint goes to `/` before paint (`SIGNED_OUT_HOME_SCRIPT`), but one whose hint says signed in
while the session is gone (or a hint with no deep session) still waits for the inbox's own check
(`NotificationsInbox`, `router.replace("/")` after hydration), the soft hop that shifted the landing's column
(testnet QA F8, CLS 0.053 / 0.076). Fix: answer it from the `fit` hole's signed-out default the way `/home`'s board
does (`SignedOutHome`: clear the hint, `location.replace("/")`). Files: `app/(app)/notifications/page.tsx`,
`app/(app)/home/_components/dashboard/islands/SignedOutHome.tsx`.

## [S4][perf] The pledges skeleton fit guesses line wraps from one system font (2026-10-14)

What: the pages use the system font stack, so `app/_shared/lib/textLines.ts` counts lines with Segoe UI's
advance widths (Windows, where it was measured). On macOS, Android or Linux a text near a line end
can wrap one line differently, and between `sm` and `lg` (not measured) the detail and screen boxes
are wider than the 1440 values the fit assumes: a card or part off by one line (16 or 20 px). Fix: a
web font for these pages' body text, or measure the other platforms and widen the tiers. Files:
`app/_shared/lib/textLines.ts`, `app/(app)/pledges/_lib/skeletonFit.ts`.

## [S3][gap] check:skeletons cannot load the signed-in dashboard by itself (2026-10-14)

What: `/pledges` and the per-pledge screens read the fan's pledges with the browser's Supabase
session; `check:skeletons --cookie` sets the identity cookie only, so the final render is the
signed-out notice and every fitted region reports "gone". The 2026-10-14 measurements used a
harness that answered the pages' two read actions with the fan's own rows (Working notes). Fix: a
`--storage` (localStorage) option and a way to mint a test fan's Supabase session for measurement,
or server reads once the session is a cookie (Strengths & weaknesses). Files:
`scripts/check-skeletons.mjs`.

## [S4][gap] The card and retry screens' Stripe form is not fitted (2026-10-14)

What: on `/pledges/[id]/update-card` (a replaceable card) and `/complete` (a failed later charge)
the skeleton reserves the "Preparing" line; after load the prepare call returns and Stripe's
Payment Element replaces it at its own height, which moves the footer. Fix: reserve the form's
measured height once prepared (as the nominate flow's card step does). Files:
`app/(app)/pledges/[id]/{complete,update-card}/_components/*`.

## [S3][gap] The account pages' islands still branch on loading and on `useAuthState` (2026-10-21)

What: page.md §5 and §6a: asynchronous data renders inside `<Suspense>` with its skeleton, and no client render
branches on `useAuthState`. Still owed here: `PledgesDashboard` (`load.status === "loading"` → skeleton; `!authLoaded`
/ `!userSignedIn` branches in render), `usePledgeDetail` (`isLoading` → the screen skeleton), `SettingsGate`
(`isLoaded` / `userSignedIn` branches and a spinner with "Loading..." while the session check and the form's chunk
load), `NotificationsInbox` (a redirect effect on `useAuthState`). Found in the 2026-10-21 data-path pass, not
changed there (behaviour, not data path). Fix: with the `ViewerView` / `ViewerSwap` conversion (page.md §5), read each
island's action through `use(promise)` inside its region's boundary, and gate sign-in on the action's answer (settings:
on the viewer hole's answer, which the card now is, 2026-10-22).
Files: `app/(app)/pledges/_components/PledgesDashboard.tsx`, `app/(app)/pledges/_lib/pledgeScreen.ts`,
`app/(app)/profiles/[slug]/edit/_components/SettingsGate.tsx`, `app/(app)/notifications/_components/NotificationsInbox.tsx`.

## [S4][gap] Settings renders its whole body in one boundary (2026-10-21)

What: page.md §2 bans a boundary around the whole body. `/profiles/[slug]/edit` renders the settings card
(back link, card header) and "Access Denied" in one `<Suspense>` with `SettingsSkeleton`, because the frame differs
for the owner (the card) and anyone else (the denial, its own frame) and the back link names the canonical slug the
gate reads. The page is `noindex` and owner-only, so no crawler reads the fallback. Fix: render the owner's frame
(container, card header) statically, the back link and the card body in their own boundaries, and the denial inside
the card body (a design change: the engineer's call). Files: `app/(app)/profiles/[slug]/edit/page.tsx`,
`_components/SettingsViews.tsx`.
