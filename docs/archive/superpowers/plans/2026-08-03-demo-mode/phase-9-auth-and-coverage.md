# Phase 9: Deep-login auth + wider page coverage

Status: Done. Extension beyond the original 8 phases, driven by the user hitting
"lots not mocked" (logins) while trying the demo. Two work streams: (1) client-side
auth, (2) close the crawl-surfaced page gaps.

## What prompted it

The user tried the running demo and flagged that logins (X, Google, password/OTP) and
"etc etc" were not mocked. A read-only crawl (headless, strict mode, 22 pages) proved the
page skeleton was already 200-clean everywhere - the only real gaps were three
un-fixtured tables and deep-login auth. So "lots not mocked" was really: auth + three
empties. Product decisions taken: **OTP theater + canned OAuth**, and widen coverage
across explore/profile/podcast (all already worked) plus fix whatever the crawl surfaced.

## The auth seam (the substantive piece)

Deep login is a SECOND client boundary, separate from the server store: X/Google OAuth
and email OTP all run through `frontendAuthService`'s browser supabase client, which the
server seam never sees. So a second swap:

- `mocks/demo/boundaries/browserClient.ts` fakes the browser client's `.auth`:
  - `signInWithOAuth` - no redirect to a real host; stash a canned provider session and
    navigate straight to the app's own callback, which runs the normal deep-login flow.
  - `signInWithOtp` - accept (no email), the hook flips to the code step.
  - `verifyOtp` - accept ANY 6-digit code, return a canned email user.
  - `getSession/getUser/signOut/onAuthStateChange` - read/clear a localStorage session.
  - `.from/.storage` benign (callbacks' incidental reads), `.rpc` fail-closed.
- Swapped in at the `frontendAuthService` constructor, gated on `isDemoMode()`, which now
  also reads `NEXT_PUBLIC_DEMO_MODE` (browser-visible; server-only `DEMO_MODE` is invisible
  to client bundles). Both must be set in demo.
- The client<->server handoff: the demo access_token is `demo-jwt.<base64(payload)>`
  carrying `{sub,email,user_metadata}`. `authenticateUser` sends it as the Bearer to
  `/api/v2/auth`; the server fake's `auth.getUser` decodes it. That satisfies
  `handleDeepLoginX`'s server-side x_handle/email re-validation - the profile is then
  created/returned by the existing deep_login_* handlers against the store (only
  `.from("profiles")`, generic-builder territory).

Verified: X login full UI E2E (@demo_fan created, zero throws); email OTP full UI E2E
(any code -> profile); deep_login_email server path curl-proven with a demo token. Google
reuses X's OAuth mechanism + the email server path (trusted, not separately UI-driven -
tech-debt). Wallet/Dynamic web3 stays out of scope.

## Crawl-surfaced coverage fixes (trivial)

Three un-fixtured tables, all seeded empty (they only 500 in strict; degrade to empty in
loose): `episodes` (podcast-page RSS list), `campaign_speakers` (profile campaigns),
`notifications` (bell on logged-in surfaces). Plus a real `get_kol_activity_feed` handler
(empty feed) - it fires on profile pages, was mis-ledgered as admin-only. topics/rec was
already converted in phase 4.

## Verification

full-flow.mjs extended to 11 steps (added canned-X-login as the final step, after the
anon journey so it doesn't change the sign UX; it clears localStorage first because the
anon sign leaves a shallow session that hides the Log in button). 11/11 PASS on a cold
strict server. 69 demo unit tests green, tsc clean (pre-existing V3SectionNav aside).

## Driver lessons (added to the throwaway-driver lore)

- The auth dialog email input is a React-controlled input inside a Radix dialog: native
  value setters DON'T register (button stays gated); Playwright `fill`/`click` fights
  actionability. What worked: `click({force:true})` + real `keyboard.type`.
- Two email inputs match `type=email` (dialog + footer newsletter); scope by the dialog's
  `placeholder="Your email address"`.
- OtpInput is 6 auto-advancing boxes; `keyboard.type("123456")` fills them (first is
  auto-focused).
- A logged-in browser hides the "Log in" opener - clear localStorage before a login test.
