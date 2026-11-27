# Architecture: auth

How a visitor becomes a profile on dLogos, and how the server knows who they are afterwards. The
how-to is the [playbook](playbook.md); what is owed is in [tech-debt.md](tech-debt.md).

## Design pillars

- **Proof before identity.** A profile's identity is issued only to someone who proved it: a
  verified Supabase user (the email code, X, Google), or the creator of a brand-new email-only
  profile in the same request. Typing an address that already has a profile proves nothing.
- **The cookie is the server's truth.** `dlogos_user` (signed, HttpOnly) names the profile. Every
  token we sign speaks for that cookie and nothing else.
- **One implementation per behaviour.** Sign-in logic lives once, in `services/auth`, one function
  per flow (no action switch); the email code is sent by one function whoever needs it
  ([services.md](../../playbooks/services.md) §0).
- **Supabase Auth proves, Drizzle decides.** Supabase Auth runs in the browser as it always did;
  the server verifies the access token it ends with (`auth.getUser`) and finds, makes or merges the
  profile on Drizzle. Identity (address, X handle, Supabase user) comes only from Supabase.
- **Supabase mints the codes, we send the emails** (2026-10-30). Supabase Auth still creates the user,
  mints, stores, expires and verifies every code and link (`auth.admin.generateLink`); `services/auth`
  sends the sign-in code, the email-change link and the welcome from our server on Vercel through
  Resend, one recipient each. No database trigger, `pg_net` call or Send Email hook is on the path.

## Core components

| Component | Files |
|---|---|
| The auth service | `services/auth/` (`flows.ts` one function per flow, `profiles.ts` its Drizzle reads/writes, `emailCode.ts` the sign-in code, `emailChange.ts` the email change, `emails.ts` the auth emails' templates and their one sender, `token.ts`); the fold of a reserved profile in `services/profiles/merge.ts` |
| Supabase Auth on the server | `services/backendAuthService.ts` `verifySupabaseAccessToken`, `backendSupabaseAdminAuth` (the service-role `auth.admin`: `generateLink`); `isAuthOutage` / `throwOnAuthOutage`: Auth answering 5xx or not at all is `internal` ("try again"), never "not signed in" (2026-10-29) |
| Sign-in Server Actions | `app/_shared/auth/actions.ts`: `requestEmailSignInCode`, `signInWithEmailOnly`, `signInWithEmailCode` (and Google), `signInWithX`, `claimWithX`, `linkXAccount`, `requestEmailChange`, `signOut`; set the identity cookie, capture on the server; the shell's sign-out (`signOutViewer`) also drops the browser tier's kept viewer ([caching.md](../../playbooks/caching.md) §11) |
| API token route | `app/api/v2/generate-jwt/route.ts` |
| Identity cookie | `utils/serverIdentity.ts`; read on pages through `app/_shared/lib/viewer/session.ts` |
| Layout hint | `utils/authHint.ts` (cookie, head script, `readAuthHint`); kept in line by `ViewerProvider` (clears a stale one, repairs a missing one) and `/home`'s board hole (`SignedOutHome`: clears a stale one); followed by `HomeLink` and `/`'s `HOME_REDIRECT_SCRIPT` |
| Proxy | `proxy.ts`: only the pitch/vision gate, podcastshaper.com and the profile and `/d/` 404s (`config.matcher`, `__tests__/proxyMatcher.test.ts`) |
| Preview site wall | `app/_shared/islands/siteWall/` (`SiteWall`, `siteWallAction`); non-production builds only (`NEXT_PUBLIC_SITE_WALL`) |
| Sign-in dialog and code step | `app/_shared/auth/SignInDialog.tsx`, `hooks/useOtpVerification.ts` |
| Email-only client | `utils/auth/shallowLoginEmail.ts`; callers `VoteForm`, the nominate boost step |
| Token consumers | `utils/authServer.ts` (`getAllAuthUserProfileId`), `utils/apiSecurity.ts` |

## The email-only sign-in

```mermaid
sequenceDiagram
  participant B as Browser (vote form / boost step)
  participant R as Sign-in Server Actions
  participant S as services/auth
  participant DB as profiles
  participant SA as Supabase Auth
  B->>R: signInWithEmailOnly { email, names }
  R->>S: signInEmailOnly(db, input)
  S->>DB: any profile with this address?
  alt new address
    S->>DB: insert low-trust profile
    S-->>R: profile
    R-->>B: profile + Set-Cookie dlogos_user
  else address has a profile
    S->>SA: sendEmailSignInCode (admin.generateLink)
    S->>S: emails.ts sends the code (Resend)
    S-->>R: { code_sent, email } + message
    R-->>B: no cookie
    B->>B: SignInDialog opens on the code step
    B->>SA: verifyOtp (browser)
    B->>R: signInWithEmailCode(access token)
    R-->>B: owner's profile + Set-Cookie
  end
```

## The auth emails

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as Server Actions (app/_shared/auth/actions.ts)
  participant S as services/auth
  participant SA as Supabase Auth
  participant RE as Resend
  B->>R: requestEmailSignInCode { email, names }
  R->>R: guard: 30 per 5 min per IP, 1 per minute per address
  R->>S: sendEmailSignInCode
  S->>SA: admin.generateLink(magiclink, data: metadata)
  SA-->>S: email_otp (user made when missing)
  S->>RE: the code email (dLogos or Podcast Shaper)
  B->>SA: verifyOtp(type: "email")
  B->>R: signInWithEmailCode(access token)
  R->>S: signInEmailCode, answers firstLink
  R-->>B: profile + Set-Cookie
  R->>RE: after(): the welcome email, on the first link only
  B->>R: requestEmailChange(access token, { email })
  R->>S: sendEmailChangeLink
  S->>SA: admin.generateLink(email_change_new)
  S->>RE: the confirmation link to the new address
```

- **The code.** `generateLink({ type: "magiclink" })` signs a missing address up (its `options.data`
  becomes `user_metadata`: `brand_origin` and the typed names) and answers a sign-up code; an
  existing user gets a magic-link code. The browser's `verifyOtp({ type: "email" })` accepts both
  (GoTrue checks the confirmation and the recovery token for `email`; `magiclink` would refuse a new
  user's code). Brand: `brand_origin`, the request's host (podcastshaper.com is Podcast Shaper).
- **The rate limit is ours.** The admin API skips Supabase's per-address resend limit and its per-IP
  sign-in limit, so the actions apply both with `guard` and its `limit` step: the fan's IP, and
  `email:<address>` once a minute per surface (code request, email-only, email change), worded like
  Supabase's refusal. The store is in memory per instance (`lib/rateLimit/store.ts`).
- **The email change.** The project confirms the new address only (`double_confirm_changes = false`
  in `supabase/config.toml`), so only `email_change_new` is minted; its link verifies by token hash
  and completes the change in Supabase Auth, landing on the site URL as `auth.updateUser` did.
- **The welcome.** Each flow answers `firstLink` (the profile had no `supabase_user_id`, or is new);
  the deep sign-in actions send it in `after()` when the profile has an address. It replaced the
  `profiles_deep_login_*` triggers (dropped by `20261030120000`; `call_deep_login_email_sender_webhook`
  stays in the database, uncalled), which posted to `deep-login-email-sender` through `pg_net`.
- **Retiring the hook.** `auth-send-email` stays deployed with `verify_jwt = false` until the engineer
  switches the Send Email hook off in the Supabase dashboard (staging, then production); then it is set
  to `verify_jwt = true` like `deep-login-email-sender` ([deploy.md](../../../deploy.md), "Auth emails").
  While the hook is on, Supabase would also send through it anything still calling `signInWithOtp` or
  `updateUser({ email })`; nothing in the app does.

## Trade-offs

- **Any existing profile asks for the code**, including email-only ones that never verified. A
  returning email-only fan on a new device now types a code once; without it, anyone could vote,
  comment and edit names as them. The code login then makes their profile verified.
- **Every code is sent from the server** (2026-10-30; until then the regular code was the browser's
  `signInWithOtp`). One function, one sender, our own templates; the price is that the rate limits are
  ours to keep (above), and a per-instance memory store is looser than Supabase's shared one.
- **Server Actions, not a route.** Each flow is one action on `guard` + `callService`; the
  `/api/v2/auth` route and its `action` switch are retired (`legacy/app-router/api/v2/auth`). The
  browser passes the Supabase access token as an argument; the action never trusts a profile id
  or an address it sends, except the claim's own profile id, which the service checks against the
  verified user.
- **The reserved-profile fold is Drizzle** (`services/profiles/merge.ts` `reparentPerson`): the
  port of `reparent_nominee_content` (2026-10-16, statement for statement, parity-tested against
  the SQL function on PGlite, `reparentPerson.pglite.ts`); the function stays in the database,
  uncalled.
- **One takeover rule for an X handle** (`takeXHandle` in `flows.ts`), used by `linkX` (the settings).
  `PUT /api/v2/profiles`, which took a caller-named handle and profile, is retired to
  `legacy/app-router` (2026-10-16).
- **An X handle is only ever the user's X identity** (`identity_data`, via
  `lib/catalysts/xIdentity.ts` `xIdentityOf`), never `user_metadata`, which any user can rewrite
  with `auth.updateUser`: `signInX`, `claimX` and `linkX` all read it that way.

## Strengths and weaknesses

- Strengths: no endpoint signs for a caller-chosen address; one function per flow, each tested on
  PGlite (`authFlows.pglite.ts`) and its action in jest; one email sender, no trigger or `pg_net` call.
- Weaknesses: cookies already obtained through the old hole stay valid until they expire (the
  secret is not rotated, decided 2026-10-14); an address with no profile can still be claimed
  email-only by anyone (as before).

## Feedback and improvements

- Changed 2026-10-30: the auth emails moved off the database and the Send Email hook (they bloated
  `net._http_response` through `pg_net`). Found while porting: the hook sent an email change's code
  to the current address (`user.email`) with no link, while the settings asked the fan to follow a
  link in the new inbox; the service sends the new address its link.

- Found 2026-10-14: `/api/v2/generate-jwt` signed any address and the email-only sign-in granted
  any profile, so the two together let anyone act as an existing user. Fixed here; the open ends
  are in [tech-debt.md](tech-debt.md).
- Decided 2026-10-14: `DLOGOS_USER_COOKIE_SECRET` is not rotated (it never was; behaviour
  unchanged).
- Fixed 2026-10-14: a missing cookie is restored only for a verified Supabase user
  (`services/auth` `identityToRestore`), never from our own API token: old cookies expire.
- Found 2026-10-15 (demo walk): right after a sign-in, `/home?_rsc=…` answered 404. Not the
  proxy's profile check (`home` is a route) and not the hint: links to `/` had prefetched the
  landing signed out; after the sign-in the router re-asked `/` for the landing's page segment,
  the proxy redirected it to `/home`, which has no such segment. Every signed-in prefetch of `/`
  also cost two redirects. Fixed: links to the home follow the hint (`HomeLink`); the redirect
  stays for a typed `/`.
- Decided 2026-10-21 (engineer): the proxy runs only where its check is needed. It had run ahead
  of the CDN on every page (≈190 ms on the shell and again before the resume, production too).
  `/` → `/home`, the preview wall and the hint repair moved to the pages; the preview wall is now
  client-side (accepted; Vercel Deployment Protection is the server-side alternative). Rule and
  table: [playbook.md](playbook.md) "The proxy".
- Found 2026-10-15: React #419 after a sign-in comes from the next page, not the sign-in: a
  hidden or unknown nomination's `generateMetadata` `notFound()` after the shell has streamed.
  Harmless, explained in [page.md](../../playbooks/page.md) §10.
- Changed 2026-10-16 (architecture revision): the flows run on Drizzle, one Server Action each;
  `/api/v2/auth` and `/api/verify-password` retired (the password gate's `verifySitePassword`
  action was already its only caller). `/api/v2/generate-jwt` stays: `getFEAccessToken` still mints
  through it for the admin and several islands (debt).
- Retired 2026-10-14: the wallet (Dynamic) login. No Dynamic SDK is installed and the route
  trusted a `dynamic_user_id` claim only our own mint used to sign, so it could verify no one.
  `/api/v2/auth/web3` is in `legacy/pages-router/api/v2/auth/web3.ts` (404 when served), `useAuth`
  has no wallet calls, and the settings form has no wallet "connect email". A wallet-only account
  cannot sign in: the settings gate asks for a Supabase session (email code, X or Google), and a
  signed-in account with no email sees a plain "No email connected" note, no control.
