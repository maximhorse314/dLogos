# SSR-finalized nomination hero, sticky box, stats, and activity chiron

## Goal

Eliminate the "loading flash + CTA flip" on the nomination page (`/podcasts/[slug]/guests/[xHandle]`) by resolving the user's identity and signing state on the server. The hero, the right-side sticky `NominationSignForm`, the `NominationPulseCard` (stats), and the activity chiron all render fully formed on first paint with finalized CTAs.

Ship a small, reusable server-side identity primitive so other pages can do the same later.

## Non-goals

- Resolving topic-chip `has_voted` state (the rotating-topic chip in the hero, and the `shape` section's per-topic upvote state) — out of scope for this round.
- Migrating other pages to use the new identity primitive.
- Replacing Supabase Auth or Dynamic Auth. The new cookie is purely a read-only identity claim; writes still authenticate via existing bearer tokens / Supabase sessions.
- Test coverage beyond the JWT roundtrip. This is a fast-delivery effort.

## Background

`pages/podcasts/[slug]/guests/[xHandle]/index.tsx` already runs `getServerSideProps` and prefetches podcast, nomination, signature count, topics, questions, metadata, media, links, supporters, and emerging podcasts into a Tanstack `QueryClient`. Static hero/sticky-box content is therefore already SSR'd.

What flickers today:

1. **User identity** — known only on the client via `useAuthState` reading `localStorage`. The server only sees a boolean `dlogos_signed_in` cookie.
2. **`hasSigned`** — computed entirely client-side: paginated SWR fetch of signatures, plus a direct `/signatures?email=` call, plus a localStorage `invite_code`. Until that resolves, the sticky box renders the unsigned state ("Sign Now") and then flips to the signed state ("Shape this episode" / signed card).
3. **Stats counts and activities** — fetched after hydration (shares count, page views, `usePodcastActivity`).

The codebase has two auth tiers (per `CLAUDE.md` and `docs/archive/legacy/features/AUTHENTICATION.md`):

- **Shallow login** (`shallow_login_email`) — profile row exists, no Supabase Auth session, no server-readable identity cookie.
- **Deep login** (Supabase OTP, Twitter OAuth, wallet) — Supabase Auth cookies are readable server-side.

This design unifies both tiers under a single server-readable identity cookie.

## Architecture

### 1. Identity cookie: `dlogos_user`

| Attribute | Value |
| --- | --- |
| Name | `dlogos_user` |
| HttpOnly | yes |
| Secure | yes (in HTTPS) |
| SameSite | Lax |
| Path | `/` |
| Max-Age | 30 days, refreshed on every authenticated request |
| Format | Signed JWT (HS256), secret in `DLOGOS_USER_COOKIE_SECRET` env var |
| Payload | `{ profile_id: string, email: string, x_handle: string \| null, iat: number, exp: number }` |

The cookie is a read-only identity claim. It does not grant API access. Mutations still require bearer tokens / Supabase sessions / Dynamic auth — unchanged.

The cookie subsumes the role of the existing boolean `dlogos_signed_in` cookie. During the transition, both can coexist; `_app.tsx`'s `initialAuthSignal` should treat presence of either as "signed in."

### 2. Cookie issuance — no new endpoints

| Trigger | How |
| --- | --- |
| `POST /api/v2/auth` succeeds for `shallow_login_email`, `deep_login_email`, `deep_login_x`, `shallow_to_deep_x` | Set-Cookie on response |
| `POST /api/v2/auth/web3` succeeds for `deep_login_wallet`, `add_email`, `add_wallet` | Set-Cookie on response |
| Any authenticated request handled by `withApiSecurity` middleware where the bearer token is valid AND the cookie is missing/expired/profile-mismatched | Set-Cookie as side-effect (universal backfill) |
| `POST /api/v2/auth` with new `action: "logout"` | Set-Cookie expired (clears the cookie) |

**No new files for endpoints.** `action: "logout"` is added to the existing `/api/v2/auth` handler.

The `withApiSecurity` middleware backfill means existing logged-in users get the cookie automatically the first time they make any authenticated API call after this ships — voting on a topic, signing a nomination, fetching their profile, etc. There is no client-side backfill step required.

### 3. SSR helper

New file `utils/serverIdentity.ts`:

```ts
export type ServerIdentity = {
  profile_id: string;
  email: string;
  x_handle: string | null;
};

// Verify the JWT and return identity, or null if missing/invalid/expired.
export function readServerIdentity(req: NextApiRequest | IncomingMessage): ServerIdentity | null;

// Build the Set-Cookie header value for issuing the identity cookie.
export function buildIdentityCookie(profile: { id: string; email: string; x_handle: string | null }): string;

// Build the Set-Cookie header value for clearing the cookie.
export function buildClearedIdentityCookie(): string;
```

JWT signing uses `jsonwebtoken` (already a dependency, used by other JWT flows) or the Supabase JWT primitives — implementation chooses the smaller surface. Secret comes from `process.env.DLOGOS_USER_COOKIE_SECRET`.

### 4. Nomination page `getServerSideProps` reshape

**Phase 1 — parallel, always run:**

- Existing: podcast, nomination, signature count, custom-title metadata.
- New: `readServerIdentity(req)`.
- Existing nomination metadata fetch (for `page_config`) is moved to phase 1 from phase 2 so visibility is known before phase-2 fetches kick off.

**Phase 2 — parallel, gated by `page_config.sections[id].visible`:**

| Section | Fetches |
| --- | --- |
| `voices` (supporters) | supporters list |
| `shape` | topics + questions (also feed `topics_carousel` from same data) |
| `topics_carousel` (when `shape` is hidden) | topics |
| `stats` | shares count, page views count |
| `activity_chiron` | podcast activities |
| `context` (media) | embedded media (existing) |
| `deep_dive` (links) | embedded links (existing) |

**Identity-conditional, runs in phase 2 alongside the gated fetches:**

- If `identity` present:
  - Query `nomination_signatures` for this podcast/handle, matching `signer_id = identity.profile_id` (fallback to `email = identity.email` for older signatures predating profile linkage). Return the row or `null`.
  - If a signature row was found, also call the existing signer-stats RPC backing `useSignerStats`.

**Always run, independent of `page_config`:**

- `otherNominees`, `emergingPodcasts` (footer cards, not gated).

All results are seeded into the existing `QueryClient` and dehydrated as today. Two new query keys:

- `guestPageKeys.userSignature(podcastId, xHandle, profileId)` → signature row or `null`
- The existing `useSignerStats` query key is reused; we just seed it server-side.

### 5. Client-side changes

- `useNominationSignatures`, `useNominationSharesCount`, `useNominationPageViewsCount`, `usePodcastActivity`, `useSignerStats` accept SSR-seeded fallback data so first render uses the seed and there is no loading flash.
- The page's `userSignature` / `directUserSignature` derivation prefers the SSR-seeded `userSignature` when present, falling back to the existing client logic for users who weren't identified server-side (e.g., anonymous signers, or first page load before `withApiSecurity` backfilled the cookie). `hasSigned` becomes correct on first paint when identity is present.
- `NominationSignForm` / `NominationSignedCard` render the right card from first paint when SSR has identity + signature.
- Hidden-by-`page_config` sections don't render AND don't trigger client fetches: the relevant hooks accept an `enabled` flag tied to section visibility.
- `useAuthState` no longer needs to backfill `dlogos_signed_in` (the new cookie subsumes it; middleware handles backfill). The existing `setSignedInCookie()` backfill on line 36–38 of `hooks/useAuthState.ts` can be removed once `_app.tsx`'s `initialAuthSignal` reads `dlogos_user` instead.

### 6. Logout

- Client calls `POST /api/v2/auth` with `{ action: "logout" }` during `clearUserData()`.
- The endpoint clears the cookie via expired Set-Cookie. No body needed.
- Existing `clearUserData()` localStorage wipe stays unchanged.

If the logout call fails or is skipped, the cookie's read-only nature means stale identity may briefly show "you've voted" until the bearer/session is also gone — acceptable degradation, fully resolved on next login or natural TTL expiry.

## Security

- JWT signature verification rejects forged or tampered cookies.
- Cookie carries no secrets; identity itself is non-sensitive (profile_id is already exposed via public APIs once authenticated; email and x_handle are visible on the user's profile).
- HttpOnly prevents XSS readout.
- The cookie does NOT authorize writes. All mutating endpoints continue to require bearer/Supabase/Dynamic auth. A stolen cookie alone cannot vote, sign, or modify content.
- Secret rotation: bumping `DLOGOS_USER_COOKIE_SECRET` invalidates all existing cookies. `withApiSecurity` will then re-issue on the user's next authenticated request — graceful migration window of at most one authenticated round-trip.

## Performance

- Phase 1 SSR fetches are unchanged in count from today (one new `readServerIdentity` call which is local JWT verify, no I/O).
- Phase 2 saves DB calls when `page_config` hides sections — net win vs. today's "always fetch everything."
- Identity-conditional fetches (1 row from `nomination_signatures`, 1 RPC call for signer stats) add at most two cheap queries for signed-in users — no impact for anonymous traffic.
- Page is already `Cache-Control: private, no-store` — no CDN cache implications.

## What's not in scope

- Hero rotating-topic chip `has_voted` state — explicitly punted; chip's flicker stays.
- `shape` section per-topic upvote state — same reason.
- Migrating other pages (`/podcasts/[slug]`, profile pages, etc.) to use `readServerIdentity` — infrastructure ships now, consumers added later as needed.
- Anonymous signers (no profile, only `invite_code` in localStorage) — these continue to render the unsigned state on SSR and flicker into signed state after hydration. Acceptable: most current signers go through the shallow-login path which creates a profile, so the pure-anonymous case is mostly historical.

## Testing

Minimal — fast delivery preferred over exhaustive coverage.

- **Required:** a single test for `utils/serverIdentity.ts` covering JWT sign + verify roundtrip and tamper rejection. The cookie's correctness is the security premise; this is the only essential test.
- **Required:** `npx tsc --noEmit` clean.
- **Required:** manual smoke test covering four states:
  1. Logged-out: hero renders, sticky box shows "Sign Now" with no flicker.
  2. Logged-in but hasn't voted: sticky box shows "Sign Now" with prefilled name/email, no flicker.
  3. Logged-in and has voted: sticky box renders the signed card on first paint with correct signature number and stats.
  4. Logout flow clears the cookie; refresh returns to state 1.

No tests for the page-level `getServerSideProps` changes, hook seed-data wiring, or middleware backfill behavior — these are surface refactors and the manual smoke test exercises the integration.

## Implementation surface (for the planning step)

Files expected to change:

- New: `utils/serverIdentity.ts` (the JWT helper).
- New: `utils/__tests__/serverIdentity.test.ts` (one essential test).
- `pages/api/v2/auth/index.ts` — set cookie on success for all login actions; add `action: "logout"` clearing path.
- `pages/api/v2/auth/web3.ts` — set cookie on success for all wallet actions.
- `utils/withApiSecurity.ts` (or wherever the middleware lives) — refresh cookie as side-effect when bearer token is valid and cookie missing/stale.
- `pages/_app.tsx` — `initialAuthSignal` reads `dlogos_user` (or both during transition).
- `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` — phase 1/phase 2 reshape, `page_config`-gated fetches, identity + signature + signer-stats seeding, hooks gated by visibility.
- `lib/queryKeys.ts` — `guestPageKeys.userSignature(...)` added.
- `hooks/useNominationSignatures.ts`, `hooks/useNominationSharesCount.ts`, `hooks/useNominationPageViewsCount.ts`, `hooks/usePodcastActivity.ts`, `hooks/useSignerStats.ts` — accept seeded fallback / `enabled` flag.
- `hooks/useAuthState.ts` — drop the `dlogos_signed_in` backfill (optional cleanup, can defer).
- `services/authService` (or wherever logout lives) — call `POST /api/v2/auth { action: "logout" }`.

Files NOT changing:

- `components/nomination/HeroSection.tsx` — already entirely driven by props/cache.
- `components/nomination/NominationSignForm.tsx`, `NominationSignedCard.tsx` — already prop-driven; only the data flowing into them changes.
- `NominationPulseCard.tsx`, `V3ActivityFeed.tsx` — same.

The `QuickActionsCard` component defined in `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` is dead code (not referenced anywhere) and is left untouched in this design — separate cleanup.