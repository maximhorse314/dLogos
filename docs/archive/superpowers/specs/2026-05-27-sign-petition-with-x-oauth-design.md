# Sign petition with X (OAuth-driven)

**Status:** Approved design — pending implementation plan
**Branch:** `feature/sign-petition-with-x-oauth` (off `develop`)
**Supersedes:** `feature/sign-with-x` (PR #1726) — the anonymous-then-claim approach is being dropped in favour of OAuth-at-sign-time

## Goal

Let an unauthenticated visitor sign a nomination using their X account in one click. The signature must be created with their real X identity (name, x_handle, email) at the moment of signing — no separate "verify your handle later" step, no `x_unverified` rows, no claim RPC.

## Non-goals

- Anonymous signing with just an X handle the user types in (this is what the previous branch did; we're removing it).
- A dedicated DB migration. The flow reuses the existing email-path signature RPC.
- Any change to the nomination page render, the `Vote` button, or the existing email/OTP signing path.

## User flow

```
[Not signed in]
  Nomination page  /podcasts/:slug/guests/:xHandle
    │
    ▼  click "Sign petition with 𝕏"
  Save intent → localStorage("pendingNominationSign", {
      podcastId, xHandle, isPublic, comment, returnTo,
      expiresAt: now + 10 min,
  })
    │
    ▼
  useTwitter().linkTwitter({ redirectCallback: "signin-with-x-callback" })
  → supabase.auth.signInWithOAuth({ provider: "twitter", … })
    │
    ▼  redirected back from X with a Supabase session
  /auth/signin-with-x-callback runs the existing flow:
    – pulls email / first / last / x_handle / avatar from user_metadata
    – uploads the X avatar to Supabase Storage
    – authenticate({ action: DEEP_LOGIN_X | SHALLOW_TO_DEEP_X, … })
    │
    ▼  callback now checks for pendingNominationSign
    │
    ├── pendingNominationSign expired or missing?
    │     → existing behaviour: router.push(returnTo).  Done.
    │
    ├── userData.email is empty?
    │     │
    │     ▼  YES
    │   Render small "Add your email to complete signing" form
    │     (single input + submit, no OTP). User types email → continue.
    │
    ▼  email is present (either from X or the form)
  POST /api/v2/podcasts/:podcastId/nominations/:xHandle/signatures
    { first_name, last_name, email, is_public, comment }
    — the existing email path; no new RPC, no schema change.
    │
    ▼
  Clear pendingNominationSign; router.push(returnTo).
```

## Architecture

Three small units, each independently testable.

### 1. `utils/pendingNominationSign.ts` (new, ~40 LOC)

```ts
export interface PendingNominationSign {
  podcastId: string;     // uuid
  xHandle: string;       // lowercase, no @
  isPublic: boolean;
  comment: string | null;
  returnTo: string;      // pathname + search
  expiresAt: number;     // epoch ms
}

export function setPendingSign(input: Omit<PendingNominationSign, "expiresAt">): void;
export function getPendingSign(): PendingNominationSign | null;  // returns null if missing or expired
export function clearPendingSign(): void;
```

- Stored at `localStorage["pendingNominationSign"]` as JSON.
- TTL = 10 minutes. `getPendingSign()` clears and returns null if expired so a cancelled OAuth doesn't fire a signature next time the user signs in legitimately.
- Pure module. No React, no Supabase. Unit-testable with `jest-environment-jsdom`.

### 2. `components/nomination/NominationSignForm.tsx` (modify)

Add a CTA, rendered only when `!isSignedIn && !hasSigned`, just below the existing `Vote` button + `OR` divider. Copy / styling identical to what we polished on `feature/sign-with-x` after bug fixes #1/#2/#3:

```
[ Sign petition with 𝕏 ]   (outlined button, h-12, single 𝕏 glyph, no subtext)
```

Clicking it:

1. Calls `setPendingSign({ podcastId, xHandle, isPublic, comment, returnTo: location.pathname + location.search })`.
2. Calls `useTwitter().linkTwitter({ redirectCallback: "signin-with-x-callback" })` — which is the existing hook; no changes to it.

No other render changes. The current X-handle-lookup panel (`SignWithXPanel`) is **not** ported.

### 3. `pages/auth/signin-with-x-callback.tsx` (modify)

After the existing `authenticate(...)` call succeeds and avatar work completes, before the final `router.push(returnTo)`:

```ts
const pending = getPendingSign();
if (!pending) {
  router.push(returnTo);
  return;
}

let email = userData.email;
if (!email) {
  setState({ kind: "collecting-email", pending });   // render inline form
  return;                                            // bail; resume on submit
}

await postSignature(pending, {
  email,
  first_name: firstName,
  last_name: lastName,
});
clearPendingSign();
router.push(pending.returnTo);
```

The inline "add your email" form is a single controlled `<Input type=email>` + submit button rendered inside the same callback page (no new route). Submitting it runs the same `postSignature` path with the typed email.

`postSignature` is a small local helper that does:

```ts
fetch(`/api/v2/podcasts/${podcastId}/nominations/${xHandle}/signatures`, {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    first_name, last_name, email,
    is_public: pending.isPublic,
    comment: pending.comment,
  }),
});
```

No retries beyond surfacing the error to the page. On error, render a "Couldn't complete your signature — try again" CTA that re-posts.

## Data flow / contract guarantees

| Contract | Owner | Note |
|---|---|---|
| `pendingNominationSign` schema | `utils/pendingNominationSign.ts` | TS interface; jsdom-tested |
| OAuth → session → profile rows | existing `signin-with-x-callback` + `authenticate(DEEP_LOGIN_X)` | unchanged |
| `POST /api/v2/podcasts/:id/nominations/:xHandle/signatures` email-path | existing route + `create_nomination_signature` RPC | unchanged |
| Trigger fan-out (notifications, Slack, email) | existing `call_nomination_signature_notifications()` trigger | fires naturally; this path uses the same RPC the email flow always uses |

## Error handling

| Failure | Behaviour |
|---|---|
| OAuth cancelled / window closed | `pendingNominationSign` stays in localStorage for ≤10 min, then auto-expires. No signature side effect. Next time user signs in via X (without coming from a nomination page), `getPendingSign()` returns null on expiry. |
| `pendingNominationSign` expired (>10 min) | Treat as "no pending intent". Resume default callback behaviour. |
| Twitter returns no email | Render inline email form. Signature is only created after they submit. |
| Signatures POST fails (network, 4xx, 5xx) | Show inline error + retry button. `pendingNominationSign` stays so the retry can use it. |
| User already signed this nomination (server returns 409) | Treat as success (idempotent) — `clearPendingSign()` and redirect. |

## What we are NOT bringing over from `feature/sign-with-x`

These pieces of PR #1726 are abandoned and will not exist on `feature/sign-petition-with-x-oauth`:

- Migration `supabase/migrations/20260526000000_x_handle_signatures.sql`
  - `create_x_handle_signature()` RPC
  - `claim_x_signatures_for_handle()` RPC
  - `consume_x_verify_token()` RPC
  - `x_unverified`/`x_verified` signature statuses
  - `reserved_profiles.x_handle` unique constraint
- `components/nomination/SignWithXPanel.tsx` + stories + tests
- `pages/api/v2/x-lookup.ts` + tests
- `pages/verify-x.tsx`
- `utils/xHandle.ts` (`normalizeSignerXHandle`, `isValidXHandle`) — only used by the deleted pieces
- The X-handle branch (~lines 374–414) of `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts`

Net diff vs PR #1726: roughly **−1500 LOC / +200 LOC**.

## Testing

- `utils/pendingNominationSign.test.ts` — set/get/clear, expiry behaviour.
- `components/nomination/__tests__/NominationSignForm.test.tsx` — extend with a case that clicks "Sign petition with 𝕏" while not signed in, asserts `setPendingSign` was called with the right payload and `linkTwitter` was invoked.
- `pages/auth/__tests__/signin-with-x-callback.test.tsx` — stub session + `pendingNominationSign`, assert `fetch` to the signatures endpoint with the right body, and that `clearPendingSign` + `router.push(returnTo)` ran.
- No new DB / RPC tests — no DB changes.

## Open questions

None. All design questions resolved in brainstorming on 2026-05-27.
