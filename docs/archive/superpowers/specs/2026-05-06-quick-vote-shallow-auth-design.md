# Quick-vote shallow auth + per-step engage-modal gating

**Date:** 2026-05-06
**Status:** Spec — pending implementation plan

## Problem

Today every entry into the engage flow that requires auth shows the full
`AuthenticationDialog` (X / Google / OTP). For a quick vote — which only needs
an email plus first/last name — that's friction the user doesn't need.

The full dialog is also wired in such a way that an unsigned user tapping a
quick-vote button sees a brief flash of the engage modal before it's replaced
by the auth dialog. Two separate problems compound: the wrong dialog and a
janky transition.

We want to:

1. Introduce a lightweight `QuickAuthDialog` that captures First name, Last
   name, and Email and performs a shallow login.
2. Express auth requirements per step in the engage registry so different
   steps can demand different auth levels (default shallow; deep when
   genuinely needed). Today no step needs deep — video upload uses
   `withApiSecurity` without `requireAuth: true`
   (`pages/api/v2/podcasts/[id]/nominations/[xHandle]/videos/upload.ts:41`),
   so shallow is sufficient for the existing flow. Deep is reserved for
   future steps.
3. Render the gate dialog *on top of* the engage modal body (no flash) and
   close both together if the user dismisses without completing auth.
4. In the nomination page's top-right sticky vote box (`NominationSignForm`),
   skip the modal entirely — the inline form already collects the same
   fields. An empty form raises a Sonner validation toast; a filled form does
   shallow login inline and proceeds.

## Non-goals

- Replacing `AuthenticationDialog`. Deep auth (X, Google, OTP) still uses it.
- Changing the shallow-login backend. The existing
  `action: 'shallow_login_email'` endpoint at `pages/api/v2/auth/index.ts:25`
  already accepts optional `first_name` / `last_name`.
- Touching the engage-modal step *contents*. Only the auth-gate frame around
  them changes.
- Storybook. Skipped per direction.

## Architecture

### Per-step `requireAuth` in the registry

`components/engage/registry.tsx`:

```ts
export type AuthLevel = 'shallow' | 'deep';

export interface EngageStepDef {
  id: EngageStepId;
  label: string;
  description?: string;
  enabled?: boolean;
  showsHero?: boolean;
  hideStepper?: boolean;
  hideReset?: boolean;
  /** Auth level required to enter this step. Default 'shallow'.
   *  Set false to skip the gate entirely. */
  requireAuth?: AuthLevel | false;
  render: (ctx: EngageStepContext) => React.ReactNode;
}
```

All four entries in `DEFAULT_ENGAGE_STEPS` get `requireAuth: 'shallow'` set
explicitly so the contract is visible at the call site. New steps inherit the
shallow default; opt out with `false` or escalate with `'deep'`.

### `EngageModal` gate stacking (no-flash fix)

Today `EngageModal.tsx:673-689` returns `<AuthenticationDialog />` *instead
of* the modal body when `requireAuth && authLoaded && !userSignedIn`. That's
the source of the flash — the modal body paints once, then unmounts in favor
of the dialog.

Replace that block with a layered render:

1. Compute `gateLevel`:
   - Use `currentStepDef.requireAuth` (treating `undefined` as `'shallow'`).
   - The legacy modal-level `requireAuth` prop becomes a *floor* — if it's
     `true`, it raises `gateLevel` to at least `'shallow'`. (No effect on
     existing callers because all default-flow steps are already shallow.)
2. Compute `userAuthLevel`:
   - `'deep'` if `userInfo?.supabase_user_id || userInfo?.dynamic_user_id`
   - `'shallow'` if only `userInfo?.email`
   - `'none'` otherwise

   Implementation note: grep for an existing helper before rolling our own.
   If `isDeepLoggedIn(userInfo)` or similar exists in `utils/userStorage.ts`
   or `hooks/useAuthState.ts`, reuse it; otherwise add a small
   `getAuthLevel(userInfo): 'none' | 'shallow' | 'deep'` helper next to
   `userStorage.ts`.
3. `needsGate = authLoaded && gateLevel !== false &&
   !satisfies(userAuthLevel, gateLevel)`, where `satisfies` treats `'deep'`
   as covering `'shallow'`.
4. Render the modal body unconditionally. If `needsGate`, also render
   the appropriate gate dialog after the modal portal:
   - `gateLevel === 'shallow'` → `<QuickAuthDialog />`
   - `gateLevel === 'deep'` → `<AuthenticationDialog />`

   Both are Radix `Dialog` portals mounted to `document.body`. Verify during
   implementation that they paint above the engage modal portal (which sits
   at `z-[100]`); if not, set the gate's overlay to `z-[110]` explicitly.

5. The check re-runs on `currentStepDef.id` change — navigating into a gated
   step pops the gate over the body without unmounting either dialog.

### Gate dismissal

Per the design discussion (Q3-A), dismissing the gate without completing
auth tears down the whole flow. The gate's `onOpenChange(false)` calls the
modal's `onClose`, matching today's behavior in `EngageModal.tsx:677-679`.

### Auth completion → resume queued action

Add an `onAuthComplete?: () => void` prop to `EngageModal`. The modal fires
it once the gate clears (i.e., `userSignedIn` flips true after a previously
mounted gate). Hosting flows use this to fire whatever action they had
queued — the typical case being `useEngageQuickVote` firing the vote POST.

## Components

### `QuickAuthDialog`

**File:** `components/auth/QuickAuthDialog.tsx`

**Props:**

```ts
interface QuickAuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a successful shallow login. */
  onComplete: (info: { firstName: string; lastName: string; email: string }) => void;
  /** Speaker/podcast pairing card in the header (mirrors AuthenticationDialog). */
  selectedSpeaker?: UserIdentity | null;
  selectedPodcast?: Podcast | null;
  /** Header copy. Defaults to "Quick sign-in to vote". */
  title?: string;
  description?: string;
  /** Submit button label. Default "Continue". */
  submitLabel?: string;
}
```

**Visual design:** Same Radix `Dialog` shell as `AuthenticationDialog` (so
the visual language matches), with the inner form lifted from
`NominationSignForm.tsx:690-780`:

- 2-column grid: First name + Last name (`<Label>` with
  `font-dm-sans text-xs font-medium`, `<Input>` with
  `bg-gray-500/[0.04] dark:bg-white/[0.04]`)
- Email field below with the `InfoHint` tooltip ("Your email is not shown
  publicly...")
- Inline red validation messages — same regex and copy as NominationSignForm
- Primary `<Button variant="primary" size="lg" className="w-full">`

**Submit behavior:**

1. Validate using a small extracted helper `utils/auth/validateNameEmail.ts`
   (the email regex and "first/last/email required" messages currently inline
   in `NominationSignForm.tsx:285-329`). Both NominationSignForm and
   QuickAuthDialog call into it.
2. POST to `/api/v2/auth` with
   `{ action: 'shallow_login_email', email, first_name, last_name }`.
3. On success, write to `userStorage` (so `useAuthState` flips
   `userSignedIn` true), close the dialog, fire `onComplete`.
4. On failure: inline error in the form's error slot plus a Sonner toast
   with retry copy.

**Out of scope for this dialog:**

- "Display name publicly" checkbox (display preference, not auth)
- Comment toggle / textarea (engage-flow concern)
- Avatar upload (deep-only feature)
- OTP / X / Google buttons (`AuthenticationDialog`'s territory)

## Call-site changes

### `useEngageQuickVote` (`components/engage/useEngageQuickVote.tsx`)

Today the hook has two branches at lines 94-110: open `AuthenticationDialog`
if unsigned, open `EngageModal` if signed. The unsigned branch is what
creates the flash because the engage modal isn't even mounted until auth
completes.

**New behavior:**

1. `trigger(target)` always opens the `EngageModal` at the comment step,
   regardless of auth state. It also kicks off `runPost(target)` only when
   `userInfo?.email` is already present.
2. The `EngageModal` handles the gate per the architecture section — if the
   user is unsigned, `QuickAuthDialog` renders on top of the modal body.
3. Pass `onAuthComplete` to the modal — the hook uses it to call
   `runPost(target)` for the queued vote, so the POST fires *after* shallow
   login, not before.
4. The `<AuthenticationDialog />` block currently rendered inside the hook
   (`useEngageQuickVote.tsx:142-156`) is removed — gating is no longer the
   hook's responsibility.

### `NominationSignForm` Vote button (`components/nomination/NominationSignForm.tsx:870-892`)

The sticky vote box is the one place where the modal must *not* appear,
because the inline form already collects the same fields. Asking again in a
modal is silly.

1. Add a new prop to `NominationSignForm`:
   ```ts
   onQuickVoteWithCredentials?: (creds: {
     firstName: string;
     lastName: string;
     email: string;
   }) => void;
   ```
2. The Vote button's onClick:
   - **Already signed in** (shallow or deep): call `onVote` exactly as
     today. The modal opens and the gate doesn't trigger because the user
     satisfies shallow.
   - **Unsigned + form fields filled and valid:** call
     `onQuickVoteWithCredentials`.
   - **Unsigned + any field empty/invalid:** run the existing
     `validateForm()` to highlight empty fields red, then
     `toast.warning("Please fill in your name and email above")` (Sonner).
     No modal.
3. The hosting page
   (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx:3786-3799`) wires
   `onQuickVoteWithCredentials` to a small adapter:
   - Calls the same shallow-login endpoint `QuickAuthDialog` uses.
   - On success, calls `engageQuickVote.trigger(target)`. Because the user
     is now signed in shallowly, the hook takes its signed branch (vote
     POSTs in background, comment step shows).

### Other quick-vote triggers across the app

Anywhere else that uses `useEngageQuickVote` (or any future quick-vote
button without an inline form) automatically gets `QuickAuthDialog` from the
modal-level gate. No call-site changes needed.

## Edge cases

- **Deep-link / page-load with the modal pre-opened at a gated step.** The
  modal body and gate render together on first paint. No flash.
- **Shallow user hits a deep step.** `userAuthLevel = 'shallow'`,
  `gateLevel = 'deep'` → `AuthenticationDialog` on top. Successful deep auth
  doesn't change the user's email, so any queued action keeps its data.
- **User dismisses the gate.** Both gate and engage modal close.
- **User completes auth then immediately closes the gate.** Auth succeeds →
  `onAuthComplete` fires → if the user closes immediately, the queued vote
  POST still completes in the background (existing pattern in
  `runSignaturePost`).
- **Vote POST fails after auth succeeds.** Existing retry path stays —
  `onMissingSignature` is wired through the comment step's submit
  (`useEngageQuickVote.tsx:113-117`).
- **NominationSignForm: shallow login fails (network / 5xx).** Sonner
  error, leave fields populated, don't open the engage modal.
- **NominationSignForm: user already shallow-signed-in but name fields not
  pre-filled.** Existing `userFirstName`/`userLastName` props pre-fill from
  profile. The `onQuickVoteWithCredentials` adapter is only invoked when
  unsigned, so signed users always go through the existing `onVote` path.

## Assumptions worth flagging

- **`userAuthLevel` derivation.** Assuming `supabase_user_id` or
  `dynamic_user_id` ⇔ deep, just-`email` ⇔ shallow. During implementation,
  grep for an existing helper (`isDeepLoggedIn`, etc.) and use it if found;
  otherwise add a small `getAuthLevel` helper.
- **z-index stacking.** Both dialogs use Radix portals; their portal mounts
  to `document.body` after the modal portal, so paint order naturally
  stacks them above. If during implementation the gate ends up under the
  modal, set its overlay to `z-[110]` explicitly.
- **`EngageModal.requireAuth` boolean prop back-compat.** Kept as a "min
  shallow across all steps" floor. Existing callers (1-2 places) keep
  working; long-term the prop can be removed once those callers are
  migrated to per-step config.

## Testing

Per the test-scoping memory, only load-bearing tests:

- **`QuickAuthDialog`** — one component test verifying submit hits
  `/api/v2/auth` with `action: 'shallow_login_email'` and the right
  payload, and that `onComplete` fires on success.
- **EngageModal gate rendering** — one component test that mounts the
  modal at a gated step with an unsigned user and asserts the gate dialog
  appears alongside (not instead of) the modal body.
- **`useEngageQuickVote` flash regression** — one test that triggers the
  hook unsigned, asserts the modal body is mounted on the same render the
  gate appears (no two-frame flash).
- **NominationSignForm Vote button** — one test for "empty fields → sonner
  + no shallow-login call"; one for "filled fields → shallow login then
  engage trigger."

## Files touched

- `components/engage/registry.tsx` — add `AuthLevel`, `requireAuth` field;
  set `'shallow'` on each default step.
- `components/engage/EngageModal.tsx` — replace the auth-gate block with
  the layered render described above; add `onAuthComplete` prop.
- `components/engage/useEngageQuickVote.tsx` — remove the unsigned branch
  and the inline `<AuthenticationDialog />`; wire `onAuthComplete` to
  `runPost`.
- `components/auth/QuickAuthDialog.tsx` — new file.
- `utils/auth/validateNameEmail.ts` — new file. Extracts the regex and
  validation copy currently inline at `NominationSignForm.tsx:285-329`.
  `NominationSignForm` and `QuickAuthDialog` both consume it.
- `components/nomination/NominationSignForm.tsx` — add
  `onQuickVoteWithCredentials` prop; switch the Vote button to the
  three-branch flow.
- `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` — wire the
  `onQuickVoteWithCredentials` adapter.
- `utils/userStorage.ts` (or sibling) — add `getAuthLevel` helper if no
  equivalent exists.
