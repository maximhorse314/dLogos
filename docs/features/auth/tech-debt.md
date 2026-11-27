# Tech debt: auth

Format and severity: [../../playbooks/docs.md](../../playbooks/docs.md) §3.

## [S2][cleanup] The Send Email hook is still on; `auth-send-email` stays `verify_jwt = false` (2026-10-30)

What: the auth emails are sent by `services/auth` since 2026-10-30, but the Supabase Send Email hook
(Auth → Hooks) still points at `auth-send-email`, so a `signInWithOtp` or `updateUser({ email })` from
anywhere (nothing in the app today) would still send through it. Fix (the engineer, in the dashboard):
switch the hook off on staging, walk the sign-in, then production; then set `auth-send-email` to
`verify_jwt = true` in `supabase/config.toml` and remove this entry. Steps: [deploy.md](../../../deploy.md)
"Auth emails". Files: `supabase/config.toml`, `supabase/functions/auth-send-email/`.

## [S3][security] An address with no profile can be claimed email-only by anyone (2026-10-14)

What: a new address gets a low-trust profile with no proof; when the inbox's owner later signs in
with the code, `deepLoginEmail` attaches their Supabase user to that profile (its name and votes
included). By design for low-trust voting; a decision, not a bug. Fix if wanted: mark email-only
profiles unverified and let the code login offer to reset the name. File: `services/auth/flows.ts`
(`signInEmailCode`).

## [S3][gap] Three App Router screens decide what renders from localStorage (2026-10-16)

What: `useAuthState` (localStorage, starts signed out) picks what shows, against page.md §6a:
`SettingsGate` renders a spinner and "Loading..." then "Authentication Required" from it;
`PledgesDashboard` picks loading vs signed out from it; `NotificationsInbox` redirects to `/` when it
holds no deep session. A stale or cleared store disagrees with the identity cookie. Fix: the server's
answer (settings: the page's viewer hole since 2026-10-22, which already decides owner or denial; the
pledges and the inbox: their token-proven actions) and hint-keyed skeletons. Files:
`app/(app)/profiles/[slug]/edit/_components/SettingsGate.tsx`,
`app/(app)/pledges/_components/PledgesDashboard.tsx`, `app/(app)/notifications/_components/NotificationsInbox.tsx`.

## [S3][cleanup] `/api/v2/generate-jwt` stays for `getFEAccessToken` (2026-10-16)

What: the browser still mints a short-lived API token for `Authorization: Bearer` calls to our own
routes: the Admin Hub (`components/admin/**`, `hubFetch.ts`), `AdminHub.tsx`, `fanAccessToken.ts`,
`notificationsLive.ts`, `DashboardBoard.tsx`, `OwnerPledges.tsx`. Fix: retire the route when those
calls become Server Actions (their packages). File: `app/api/v2/generate-jwt/route.ts`.

## [S3][behaviour] A claim deletes a user row that holds the handle with no address (2026-10-16)

What: `claimX` kept the old behaviour: when the X handle is held by a `user` profile with no
address, that row is deleted and the claimer takes the handle, without moving its content (a
nominee row there would block the delete). Fix: fold it like a reserved profile
(`mergeReservedProfile` with `onlyReserved: false`). File: `services/auth/flows.ts` (`claimX`).

## [S3][ux] A signed-in hint whose session is gone paints the signed-in layout, then shifts (2026-10-21, narrowed the same day)

What: since the proxy split (U, `283ab0ede`) nothing clears a stale hint before the HTML runs; the viewer
clears it after hydration. With `dlogos_signed_in=1` and no session (demo, `check:skeletons`) the nomination page
lays out signed in and moves 20 px, CLS 0.095 at 1440; `/` goes to `/home` and back, CLS 0.139 / 0.084
(`7f3dba3eb`, before the split: 0.0002 / 0.0006 / 0). It was common: the browser wrote the hint for 365 days
(the identity lasts 30) and rewrote it from the stored user alone on any page with `useAuthState`, so a visitor
back after 30 days had a stale hint on every load. Fixed 2026-10-21: one lifetime for both
(`SESSION_MAX_AGE_SECONDS`), only the server writes a signed-in hint beside the identity cookie, and the
viewer's repair writes it for the seconds the identity has left. Measured on the demo: a repaired hint now
expires with its identity (was 29 days later); a stored user without a session leaves no hint (was a 365-day
one on `/pledges` and the nomination page). Left, through the client repair (cleared once, on the first page):
hints written with 365 days before this deploy (each visitor once, after their identity expires); a
`DLOGOS_USER_COOKIE_SECRET` rotation (every signed-in visitor once); the identity cookie deleted alone (the
browser's site-data tools, rare). No server-side session invalidation exists. Fix if it matters: clear the
hint in the proxy when the identity is missing or invalid (`proxy.ts`). Files: `utils/authHint.ts`,
`app/_shared/islands/viewer/ViewerProvider.tsx`, `proxy.ts`.

## [S3][security] The preview site wall is client-side (2026-10-21)

What: accepted by the engineer when the proxy was split: the non-production wall
(`app_configs.password_protection_enabled`) is the `SiteWall` island, so a preview page's HTML
(and its RSC payloads) is readable without the password; the island only sends a browser to
`/password-login`. Pitch and vision stay server-gated. Fix (if previews must be private): Vercel
Deployment Protection, a project setting the engineer makes with the lead's review; then the
island and the flag can go. Files: `app/_shared/islands/siteWall/`, `app/layout.tsx`.

## [S3][security] The auth emails' rate limits are per instance (2026-10-30)

What: `generateLink` skips Supabase's per-address and per-IP limits, so the actions keep them in our
store (`lib/rateLimit/store.ts`, memory, per Vercel instance): a burst spread over instances can send
an address more than one email a minute. The email-only sign-in charges the address's budget even for
a new address (no email sent), so a second email-only call for it within a minute is refused. Fix: a
shared store (one line, the store's own note). Files: `app/_shared/auth/actions.ts` (`limitAddress`),
`lib/rateLimit/store.ts`.

## [S3][gap] The secure email change is not handled (2026-10-30)

What: `sendEmailChangeLink` mints `email_change_new` only, matching `double_confirm_changes = false` in
`supabase/config.toml`. If the hosted projects have "Secure email change" on (the dashboard default),
following the new address's link only half-confirms the change. By decision (2026-10-30) nothing
extra is built: the email change keeps the one link the old flow had, now sent by the service. Fix,
when it matters: confirm the dashboard setting on both projects; if on, also mint
`email_change_current` and send it to the current address, or switch the setting off. File:
`services/auth/emailChange.ts`.

## [S4][cleanup] The wallet login is retired; its leftovers remain (2026-10-14)

What: the "wallet (Dynamic) login cannot verify anyone" entry was resolved by retirement on
2026-10-14: `/api/v2/auth/web3` moved to `legacy/pages-router/api/v2/auth/web3.ts`, and `useAuth`'s
wallet calls and the settings form's wallet "connect email" are gone. Left, all harmless: the
legacy handler's `Web3AuthSchema` (`schemas/auth.ts`) and `WEB3_AUTH_ACTIONS` (`constants.ts`), the
`dynamic_user_id` branches in `utils/authServer.ts` and `utils/apiSecurity.ts`, and the "wallet"
last-sign-in hint (`utils/auth/lastSignInMethod.ts`). Fix: delete them when the legacy handler goes.

## [S4][perf] A signed-in visitor without the hint paints signed out once per session (2026-10-21)

What: the hint repair moved from the proxy (fixed before the HTML ran) to `ViewerProvider`: with no
hint but a stored user, the first page paints signed out and corrects after hydration; `/` stays on
the landing that once. Rare: production sets the hint on every client sign-in since 2026-05. Fix:
none planned. Files: `app/_shared/islands/viewer/ViewerProvider.tsx`.
