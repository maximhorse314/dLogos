# Playbook: auth

Two tiers of login, a server-verified identity cookie, one auth service, the password gates, and
`proxy.ts`. Design: [architecture.md](architecture.md). Debt: [tech-debt.md](tech-debt.md).

## Authentication

Two tiers:
- **Shallow (email-only)**: a new address typed with a name, no code. Low trust: voting,
  commenting, a boost's attribution. Never proof for money ([services.md](../../playbooks/services.md) §7).
- **Deep (verified)**: the email code (Supabase OTP), X or Google OAuth. Everything else.

Auth state is stored in localStorage and synced across tabs (`useAuthState`); the server's truth
is the identity cookie. On App Router pages nothing renders from `useAuthState`: what shows signed
in or out comes from the viewer holes or `ViewerProvider`, and `useAuthState` only hands a handler
the stored user's details ([page.md](../../playbooks/page.md) §6a).

## The auth service (`services/auth`)

| Function | File | Who calls it |
|---|---|---|
| `signInEmailOnly(db, input)` | `flows.ts` | `signInWithEmailOnly` (`utils/auth/shallowLoginEmail.ts`, `useAuth`) |
| `signInEmailCode(db, input)` | `flows.ts` | `signInWithEmailCode` (`useAuth`: the code step, `GoogleCallback` with `provider: "google"`) |
| `signInX(db, input)` | `flows.ts` | `signInWithX` (`XCallback`, signed out) |
| `claimX(db, input)` | `flows.ts` | `claimWithX` (`XCallback`, signed in by email) |
| `linkX(db, input)` | `flows.ts` | `linkXAccount` (`LinkXCallback`, from the settings) |
| `sendEmailSignInCode(db, input)` | `emailCode.ts` | `requestEmailSignInCode` (the sign-in dialog's code step, `hooks/useOtpVerification`) and `signInEmailOnly` |
| `sendEmailChangeLink(db, input)` | `emailChange.ts` | `requestEmailChange` (the settings' "Change Email", `UserSettingsForm`) |
| `sendWelcomeEmail(db, input)` | `emails.ts` | the deep sign-in actions' effects, in `after()`, when the flow answers `firstLink` |
| `mintSessionToken(identity)` | `token.ts` | `/api/v2/generate-jwt` |
| `signIdentityToken(identity, ttl)` | `token.ts` | `mintSessionToken`; `callOwnApi` (`app/_shared/lib/viewerApi.ts`) |
| `identityToRestore(db, { user, cookie })` | `identityCookie.ts` (Drizzle) | `withApiSecurity`: restores a missing or stale `dlogos_user` only for a verified Supabase user, never from our own token |

- **One Server Action per flow** (`app/_shared/auth/actions.ts`): `guard` (strict input, rate limit)
  then `callService(flow, input, effects)`; the effects set `dlogos_user` and its hint
  (`cookies().set` with `identityToken(profile)`, `IDENTITY_TTL_SECONDS`) and capture the sign-in on
  the server (`auth_v1:*`). The verified flows take the Supabase access token as an argument; the
  service verifies it (`verifiedUser`, through `verifySupabaseAccessToken`) and reads the X handle
  and address only from Supabase's user. No sign-in logic lives in an action or in `utils/`.
- **Every flow answers the profile** (`SignedInProfile`, `services/auth/profiles.ts`), plus
  `hadXHandle` for the X flows (the callback skips X onboarding when the account already had X)
  and `unconfirmedHandle` when a never-signed-in handle-holder joins (one analytics event).
- **The auth emails are the service's** (2026-10-30, [architecture](architecture.md#the-auth-emails)).
  Supabase mints and verifies (`backendSupabaseAdminAuth().generateLink`); `emails.ts` holds every
  template and the one sender (`sendAuthEmail`: Resend, loaded on use; skipped and logged in demo
  mode; no `RESEND_API_KEY` throws). A new auth email is a template and a `send…Email` function there,
  never a second sender. The browser never sends a code itself: no `signInWithOtp`, no
  `updateUser({ email })` (the Send Email hook would send it).
- **Their actions keep Supabase's limits:** `guard` `limit` on the fan's IP, then `limitAddress` (the
  exported `limit` step on `email:<address>`, one a minute per action key), its refusal worded
  `WAIT_FOR_EMAIL`. A new action that makes Supabase mint a code does both.
- **The welcome email is an effect, never the service's:** a flow answers `firstLink`
  (`SignInOutcome`); `welcomeOnFirstLink` in the actions sends it through `callService` in `after()`
  (a failure is reported, the sign-in stands). A new flow that sets `supabase_user_id` answers it.

## The email-only sign-in

`signInWithEmailOnly` answers one of two things:

| The address | Answer | Identity |
|---|---|---|
| has no profile | the new profile (low trust) | `dlogos_user` set in the same response |
| has any profile (any `profile_type`, any sign-in history, letter case ignored, `_` and `%` literal) | `{ code_sent: true, email }`, message "This email has an account. We sent you a code." | none |

- It never grants an existing profile. It calls `sendEmailSignInCode` (the regular email login,
  one implementation; [services.md](../../playbooks/services.md) §0) and the caller continues in
  the sign-in dialog's code step: `SignInDialog codeSentTo={email}` opens on the code entry, and
  the verified code signs in through `signInWithEmailCode` like any code login.
- Nothing typed reaches the owner's account: no names on the existing row, no names in the code's
  metadata (a new Supabase user would store them and the code login would copy them to the profile).
- Client: `utils/auth/shallowLoginEmail.ts` returns `{ status: "signed_in" }` or
  `{ status: "code_sent", email, message }`. Callers with a code step: the nomination page's
  `VoteForm` and the nominate flow's boost step (`useBackingVote` `codeSentTo`, then
  `ensure(fields, { verifiedIdentity: true })`). Callers without one show the message.

## The API token (`/api/v2/generate-jwt`)

- Signs `{ email, profile_id, role: "anon" }` for 1 hour, **only for the caller's identity cookie**;
  the body is ignored. No cookie (or a forged one): 401 `not_signed_in`. Never a `dynamic_user_id`.
- A brand-new email-only sign-up has its cookie from its own sign-in response, so the next mint
  works without any exception in the mint.
- The client (`createCustomSession` in `utils/userStorage.ts`) treats 401 as "signed out" (null,
  no log).

## The proxy

**A cross-cutting check runs only on the routes that need it; nothing sits ahead of the CDN for
every page** (engineer, 2026-10-21). `proxy.ts` (Next 16's name for `middleware.ts`) runs before the
CDN answers, so on every request it matches it costs a function start and two hops (measured
≈190 ms on the shell and again before the resume). Its `config.matcher` names the only requests
it sees, pinned by `__tests__/proxyMatcher.test.ts` (compiled with Next's own build code):

| Job | Where it runs | Why there |
|---|---|---|
| Pitch and vision password (every environment) | the proxy, matched to `/pitch`, `/pitch.pdf`, `/vision`, `/vision.html` in any letter case (Next matches rewrites case-insensitively) | a real server-side gate: the files are static, nothing else can stop them; the redirect is `private, no-store` |
| podcastshaper.com routing | the proxy, matched on that host (`has: [{ type: "host" }]`, podcastshaper.local in dev) | a host rewrite and redirect |
| 404 for a missing profile address | the proxy, matched to `/profiles/<segment>` and every dotless top-level segment that is not a route (the list in `constants/profileCatchAll.js`; the test fails on drift); one indexed read memoized per instance, 1 s timeout, fail open to the page, a miss rewritten to `/404` with status 404. The only other lookups are the short links' (next row) | a streamed page cannot send 404 once its shell went out as 200 ([page.md](../../playbooks/page.md) §10) |
| `/d/<alias>` short links and the events' (`/d/beyond-tomorrow*`) | the proxy, matched to `/d/<alias>`; one indexed read (an alias, or the event's show by its slugs in order: `eventDestination`), its answer kept per instance 60 s (a miss 10 s, a failed read never), 1 s timeout: a hit is the 307 to its destination (`private, no-store`), a miss the `/404` rewrite with status 404, a failed read falls through to the page, which reads again ([flow-pages.md](../../routes/flow-pages.md)) | the same read decides both answers, so the redirect costs no page function and no second read; a streamed page could not send the 404 |
| `/` → `/home` for a signed-in visitor | the landing: `HOME_REDIRECT_SCRIPT` (`utils/authHint.ts`), its first node, reads the hint before the landing renders | `/` is built at deploy; `/home` clears a stale hint (its board hole's signed-out answer, `SignedOutHome`) so it never loops, and sends a signed-out hint to `/` from its first node (`SIGNED_OUT_HOME_SCRIPT`) |
| The site-wide password wall (`app_configs.password_protection_enabled`, non-production only) | `SiteWall` in the root layout, mounted only when `NEXT_PUBLIC_SITE_WALL` is `"true"` (not a Vercel production build: compiled out of production); once per session it asks `siteWallAction` (the flag, a cached `services/appConfig` read, content lifetime, `FORCE_PASSWORD_PROTECTION` when unreadable; and the `site-access` cookie) and sends a visitor who needs it to `/password-login` | read once, never awaited by a render |
| Auth-hint repair | the viewer: `ViewerProvider` / `AuthHintCheck`, after hydration: a stale hint cleared, a missing one written for the seconds the identity has left (`sessionSecondsLeft`) | where the session is read anyway (below). The hint expires with the identity (one lifetime, `SESSION_MAX_AGE_SECONDS`), so only a deleted identity cookie or a secret rotation leaves a stale one: the page paints signed in, then moves once (tech debt) |

- **The preview wall is client-side (accepted by the engineer, 2026-10-21):** a page's content is
  in its HTML, and the wall only sends the browser to the gate (a short flicker). It keeps
  reviewers and crawlers out of the preview UI, not its data. For a real server-side gate on
  previews use Vercel Deployment Protection (a project setting: the engineer makes it, with
  the lead's review). Pitch and vision stay server-gated in every environment.
- API routes never went through the wall; they handle their own auth (`withApiSecurity`, `guard`).
  The `/password-login` page and its `verifySitePassword` action are unchanged.
- **A new proxy job** is matched to its own paths (or host) and added to the matcher test; a job
  that a page can do (a redirect from a hint, a client check) belongs to the page. It reads the
  database only through `getProxyDb()` ([services.md](../../playbooks/services.md) §3, "The proxy reads through `getProxyDb()`").

## The identity cookie and the layout hint

- `dlogos_user` (HttpOnly, 30 days) is built and cleared only in `utils/serverIdentity.ts`
  (`buildIdentityCookie`, `buildClearedIdentityCookie`, `identityToken`, `IDENTITY_TTL_SECONDS`),
  used by the sign-in actions and `utils/apiSecurity.ts`. On App Router pages it is read only through `readSessionViewer`
  (`app/_shared/lib/viewer/session.ts`): by Server Actions, and by a detail page's viewer holes
  (`app/_shared/lib/viewer/slots.tsx`). Layouts, the shell, static pages and metadata never read
  it (`noServerSession.test.ts`; which page reads it where:
  [../../playbooks/caching.md](../../playbooks/caching.md) §1, §3). Client viewer state only
  changes what is shown; every action authorizes on its own.
- A readable hint cookie (yes or no only, no secret) is set and cleared in the same two
  helpers with the same lifetime (`SESSION_MAX_AGE_SECONDS`, `utils/authHint.ts`; a test pins it), on
  the server, beside the identity cookie. The browser never writes a signed-in hint from its stored
  user (it outlives the session); it only clears one on sign-out. An inline script in the root layout reads it before first
  paint and sets `html[data-auth]`, which picks the signed-in or signed-out chrome. It is a
  layout signal, never a security check. The browser asks for the viewer only when it says
  signed in, so it must not lag the session: `ViewerProvider` (or `AuthHintCheck` outside the
  shell) clears it when a signed-in hint's session is gone, and repairs a missing one: no hint but a
  stored user in this browser (`userInfo`, a session from before the hint or a dropped hint) is
  asked once per session (`HINT_REPAIR_KEY`), and a signed-in answer sets it for the seconds the
  identity has left. Until then that
  visitor's first page paints signed out and corrects after hydration (the proxy used to fix it
  before the HTML ran). Every sign-in sets the hint on the server, so the case is rare. Until
  2026-10-21 the browser also wrote it (365 days, and from the stored user alone), which left a
  stale hint on every visitor back after the identity's 30 days (tech debt, the S3 hint entry).
- A sign-in (`SignInDialog`) and a sign-out (`SignOutButton`) call `refreshViewer({ shell: true })`,
  so the shell reads the new session; the page's own `router.refresh()` re-renders its viewer
  holes.
- The browser reads the hint only through `readAuthHint()` (`utils/authHint.ts`). Links to the
  site's home follow it (`HomeLink`, through `SiteLink`): `/home` signed in, `/` signed out, so a
  signed-in visitor never prefetches the `/` that redirects to `/home`
  ([page.md](../../playbooks/page.md) §11).
- The sign-in actions set and clear both together (`setIdentity`, `signOut`); a route sets both
  with `identityCookies(profile)` / `clearedIdentityCookies()`, never `buildIdentityCookie` alone.
- **The verified-user claim (`sb`, 2026-10-22).** A deep sign-in (email code, Google, X, the X claim
  and link) returns the Supabase user it verified in that request (`SignInOutcome.verifiedUserId`);
  `setIdentity(profile, verifiedUserId)` → `identityToken(profile, verifiedUserId)` signs it into the
  cookie as `sb` only when it is the profile's linked user (`profiles.supabase_user_id`). The email-only
  sign-in and the legacy restore (`identityToRestore`) never set it, and nothing the browser sends can.
  `readServerIdentity` returns it as `supabase_user_id`. It is the one cookie field a server render may
  key the fan's own money on, and only through `services/pledges` `verifiedBackerRef` (the cookie's
  profile while still linked to that user: the mapping `resolvePledgeBacker` makes from a token); reads
  only (today: `/home`'s board, `docs/routes/home.md`). Money actions still verify the fan's token
  (`guard` `auth: "fanToken"`).

## Tests

- `services/__tests__/pglite/authFlows.pglite.ts`: every flow on real SQL, with the demo's
  Supabase Auth (`demo-jwt.` tokens) as the verified user.
- `app/_shared/auth/__tests__/actions.test.ts`: the actions' cookies, captures and refusals, the code and email-change requests' per-IP and per-address limits, the welcome on the first link.
- `services/auth/__tests__/emails.test.ts`: `generateLink` in, the email out (templates, brands, refusals, demo mode).
- `app/(app)/auth/_components/__tests__/callbacks.test.tsx`: the OAuth callbacks.
- `generateJwt.test.ts`: the API token.
- `app/api/__tests__/contract/identityCookie.test.ts` and `services/auth/__tests__/identityCookie.test.ts`:
  the cookie restore (a Supabase session gets it, our own token never does).
