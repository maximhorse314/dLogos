# Quick-vote shallow auth + per-step engage-modal gating — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the full `AuthenticationDialog` with a lightweight `QuickAuthDialog` (name + email shallow login) for quick-vote triggers, gate engage-modal steps individually via a new `requireAuth` field on the step registry, and stack the gate dialog above the modal body so unsigned users no longer see the existing modal-flash glitch.

**Architecture:**
- Per-step `requireAuth?: 'shallow' | 'deep' | false` in the engage registry (default `'shallow'`).
- `EngageModal` renders the modal body unconditionally; if the current step's `requireAuth` exceeds the user's auth level, the appropriate gate dialog (`QuickAuthDialog` for shallow, `AuthenticationDialog` for deep) renders alongside via Radix portal — no replacement, no flash.
- The sticky vote box on the nomination page bypasses the dialog entirely: empty fields raise a Sonner toast, filled fields trigger an inline shallow-login then the engage flow.

**Tech Stack:** Next.js Pages Router, React, TypeScript, TailwindCSS, Radix UI Dialog, Jest + React Testing Library, SWR, Sonner.

**Spec:** `docs/superpowers/specs/2026-05-06-quick-vote-shallow-auth-design.md`

**Testing scope:** Minimal — three load-bearing tests only (QuickAuthDialog submit payload, EngageModal no-flash regression, NominationSignForm empty-fields sonner). No Storybook stories. No exhaustive enumeration.

---

## File map

| File | Action | Purpose |
|---|---|---|
| `utils/userStorage.ts` | Modify | Add `getAuthLevel(userInfo)` helper |
| `utils/auth/validateNameEmail.ts` | Create | Extract first/last/email validation from `NominationSignForm` |
| `components/engage/registry.tsx` | Modify | Add `AuthLevel` type, `requireAuth` field, set `'shallow'` on each default step |
| `components/auth/QuickAuthDialog.tsx` | Create | Lightweight name+email dialog; calls `/api/v2/auth` shallow login |
| `components/engage/EngageModal.tsx` | Modify | Replace gate block with layered render; add `onAuthComplete` prop |
| `components/engage/useEngageQuickVote.tsx` | Modify | Remove unsigned branch + inline `AuthenticationDialog`; wire `onAuthComplete` to `runPost` |
| `components/nomination/NominationSignForm.tsx` | Modify | Three-branch Vote button (signed → onVote, unsigned+filled → onQuickVoteWithCredentials, unsigned+empty → sonner) |
| `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` | Modify | Wire `onQuickVoteWithCredentials` adapter |
| `components/auth/__tests__/QuickAuthDialog.test.tsx` | Create | Submit hits `/api/v2/auth` with right payload |
| `components/engage/__tests__/EngageModal.gate.test.tsx` | Create | No-flash regression — body + gate render together |
| `components/nomination/__tests__/NominationSignForm.vote.test.tsx` | Create | Empty fields → sonner + no API call |

---

## Task 1: Add `getAuthLevel` helper

**Files:**
- Modify: `utils/userStorage.ts`

- [ ] **Step 1: Read the current file**

Open `utils/userStorage.ts`. Locate the `StoredUserInfo` interface (around lines 8–20). The next addition goes near it so the helper sits next to the type it inspects.

- [ ] **Step 2: Add the helper export**

Append after the `StoredUserInfo` interface (before any function definitions that consume it):

```ts
export type AuthLevel = 'none' | 'shallow' | 'deep';

/**
 * Derives the user's auth level from their stored info.
 * - 'deep' if they have a Supabase or Dynamic user id (full account)
 * - 'shallow' if they only have an email (email-only signup)
 * - 'none' if no userInfo / no email
 */
export function getAuthLevel(userInfo: StoredUserInfo | null | undefined): AuthLevel {
  if (!userInfo) return 'none';
  if (userInfo.supabase_user_id || userInfo.dynamic_user_id) return 'deep';
  if (userInfo.email) return 'shallow';
  return 'none';
}

/**
 * True if `actual` satisfies (>=) `required`. Deep covers shallow.
 * `required = false` means "no auth required" — always true.
 */
export function satisfiesAuthLevel(
  actual: AuthLevel,
  required: AuthLevel | false,
): boolean {
  if (required === false) return true;
  if (required === 'none') return true;
  if (required === 'shallow') return actual === 'shallow' || actual === 'deep';
  if (required === 'deep') return actual === 'deep';
  return false;
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS (no errors).

- [ ] **Step 4: Commit**

```bash
git add utils/userStorage.ts
git commit -m "feat(auth): add getAuthLevel and satisfiesAuthLevel helpers"
```

---

## Task 2: Extract name+email validation helper

**Files:**
- Create: `utils/auth/validateNameEmail.ts`

- [ ] **Step 1: Create the helper**

Create `utils/auth/validateNameEmail.ts` with the validation rules currently inlined at `components/nomination/NominationSignForm.tsx:285-329`:

```ts
export interface NameEmailFields {
  firstName: string;
  lastName: string;
  email: string;
}

export interface NameEmailErrors {
  firstName?: string;
  lastName?: string;
  email?: string;
}

const EMAIL_REGEX =
  /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

/** Returns an empty object when valid; otherwise per-field error messages. */
export function validateNameEmail(fields: NameEmailFields): NameEmailErrors {
  const errors: NameEmailErrors = {};

  if (!fields.firstName.trim()) {
    errors.firstName = 'Please enter your first name.';
  }

  if (!fields.lastName.trim()) {
    errors.lastName = 'Please enter your last name.';
  }

  const trimmedEmail = fields.email.trim();
  if (!trimmedEmail) {
    errors.email = 'Please enter your email address.';
  } else if (!EMAIL_REGEX.test(trimmedEmail)) {
    errors.email = 'Please enter a valid email address.';
  } else if (trimmedEmail.length > 254) {
    errors.email = 'Email address is too long.';
  }

  return errors;
}

export function isValid(errors: NameEmailErrors): boolean {
  return !errors.firstName && !errors.lastName && !errors.email;
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add utils/auth/validateNameEmail.ts
git commit -m "feat(auth): extract name+email validation helper"
```

---

## Task 3: Add `requireAuth` to engage registry

**Files:**
- Modify: `components/engage/registry.tsx`

- [ ] **Step 1: Add the field**

Open `components/engage/registry.tsx`. The canonical `AuthLevel` type lives in `utils/userStorage.ts` (Task 1) as `'none' | 'shallow' | 'deep'`. Steps can only require shallow or deep (`'none'` is meaningless as a requirement — `false` already means "no auth needed"), so the step field uses an inline literal union rather than redefining the name.

In the `EngageStepDef` interface (currently at lines 78–98), add the `requireAuth` field at the end of the interface (before `render`):

```ts
  /** Auth level required to enter this step. Defaults to 'shallow' when undefined.
   *  Set false to skip the gate entirely (e.g. preview/marketing steps). */
  requireAuth?: 'shallow' | 'deep' | false;
```

- [ ] **Step 2: Set `requireAuth` on each default step**

In `DEFAULT_ENGAGE_STEPS` (lines 104–186), add `requireAuth: 'shallow'` to each step object. Place it just before `render`:

```ts
{
  id: "vote",
  label: "Vote",
  description: "Pick a guest and a podcast",
  showsHero: true,
  requireAuth: 'shallow',
  render: (ctx) => ( /* unchanged */ ),
},
```

Repeat for `comment`, `rally`, and `recommended`. The default value is shallow regardless, but setting it explicitly makes the contract visible at the call site.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add components/engage/registry.tsx
git commit -m "feat(engage): per-step requireAuth in step registry"
```

---

## Task 4: Build `QuickAuthDialog`

**Files:**
- Create: `components/auth/QuickAuthDialog.tsx`
- Create: `components/auth/__tests__/QuickAuthDialog.test.tsx`

- [ ] **Step 1: Create the dialog component**

Create `components/auth/QuickAuthDialog.tsx`:

```tsx
"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/atoms/button/Button";
import { Loader2 } from "lucide-react";
import { Info } from "lucide-react";
import {
  validateNameEmail,
  isValid,
  type NameEmailErrors,
} from "@/utils/auth/validateNameEmail";
import { saveUserInfo } from "@/utils/userStorage";
import { AUTH_ACTIONS } from "@/constants";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";

interface QuickAuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: (info: { firstName: string; lastName: string; email: string }) => void;
  selectedSpeaker?: UserIdentity | null;
  selectedPodcast?: Podcast | null;
  title?: string;
  description?: string;
  submitLabel?: string;
}

export function QuickAuthDialog({
  open,
  onOpenChange,
  onComplete,
  selectedSpeaker,
  selectedPodcast,
  title = "Quick sign-in to vote",
  description = "Add your name and email to make your vote count.",
  submitLabel = "Continue",
}: QuickAuthDialogProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<NameEmailErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors = validateNameEmail({ firstName, lastName, email });
    setErrors(nextErrors);
    if (!isValid(nextErrors)) return;

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/v2/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: AUTH_ACTIONS.SHALLOW_LOGIN_EMAIL,
          email: email.trim().toLowerCase(),
          first_name: firstName.trim(),
          last_name: lastName.trim(),
        }),
      });
      const data = await res.json();
      if (!data?.success) {
        throw new Error(data?.error || "Sign-in failed");
      }
      saveUserInfo({
        id: data.data.id,
        email: data.data.email,
        first_name: data.data.first_name ?? firstName.trim(),
        last_name: data.data.last_name ?? lastName.trim(),
        supabase_user_id: data.data.supabase_user_id,
        dynamic_user_id: data.data.dynamic_user_id,
      });
      onComplete({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
      });
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign-in failed";
      setSubmitError(msg);
      toast.error("Sign-in failed", { description: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md z-[110]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {(selectedSpeaker || selectedPodcast) && (
          <div className="text-sm text-gray-600 dark:text-gray-400">
            {selectedSpeaker?.name ?? selectedSpeaker?.x_handle}
            {selectedSpeaker && selectedPodcast ? " · " : ""}
            {selectedPodcast?.name}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="qad-first" className="font-dm-sans text-xs font-medium text-foreground">
                First name
              </Label>
              <Input
                id="qad-first"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                disabled={isSubmitting}
                className={`bg-gray-500/[0.04] dark:bg-white/[0.04] ${errors.firstName ? "border-red-500" : ""}`}
              />
              {errors.firstName && <p className="text-xs text-red-500">{errors.firstName}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="qad-last" className="font-dm-sans text-xs font-medium text-foreground">
                Last name
              </Label>
              <Input
                id="qad-last"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                disabled={isSubmitting}
                className={`bg-gray-500/[0.04] dark:bg-white/[0.04] ${errors.lastName ? "border-red-500" : ""}`}
              />
              {errors.lastName && <p className="text-xs text-red-500">{errors.lastName}</p>}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-1">
              <Label htmlFor="qad-email" className="font-dm-sans text-xs font-medium text-foreground">
                Email
              </Label>
              <span title="Your email is not shown publicly. We use it to update you when the campaign reaches milestones.">
                <Info className="w-3 h-3 text-gray-400" />
              </span>
            </div>
            <Input
              id="qad-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isSubmitting}
              className={`bg-gray-500/[0.04] dark:bg-white/[0.04] ${errors.email ? "border-red-500" : ""}`}
            />
            {errors.email && <p className="text-xs text-red-500">{errors.email}</p>}
          </div>

          {submitError && (
            <p className="text-xs text-red-500 bg-red-50 dark:bg-red-950/30 p-2 rounded">{submitError}</p>
          )}

          <Button type="submit" variant="primary" size="lg" disabled={isSubmitting} className="w-full">
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in...
              </>
            ) : (
              submitLabel
            )}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
```

Notes on imports the implementer may need to verify:
- `@/components/ui/dialog` — confirm the Radix wrapper exists; if the codebase uses a different import path (e.g. `@/components/ui/molecules/dialog`), update the import. Search: `grep -rn "from \"@/components/ui/dialog\"" components | head`.
- `AUTH_ACTIONS.SHALLOW_LOGIN_EMAIL` — defined in `constants.ts`. If the import errors, read `constants.ts` to confirm the exact symbol name.
- `saveUserInfo` — defined in `utils/userStorage.ts`. Existing callers in `hooks/useAuth.ts:115-125` show the expected payload shape.

- [ ] **Step 2: Write the submit-payload test**

Create `components/auth/__tests__/QuickAuthDialog.test.tsx`:

```tsx
import "@testing-library/jest-dom";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QuickAuthDialog } from "../QuickAuthDialog";

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock("@/utils/userStorage", () => ({ saveUserInfo: jest.fn() }));

const mockFetch = jest.fn();
beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
});

it("posts shallow_login_email with name + email and fires onComplete", async () => {
  mockFetch.mockResolvedValueOnce({
    json: async () => ({
      success: true,
      data: { id: "u1", email: "j@x.com", first_name: "Jane", last_name: "Doe" },
    }),
  } as Response);

  const onComplete = jest.fn();
  render(
    <QuickAuthDialog open onOpenChange={() => {}} onComplete={onComplete} />
  );

  fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: "Jane" } });
  fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: "Doe" } });
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "j@x.com" } });
  fireEvent.click(screen.getByRole("button", { name: /continue/i }));

  await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));

  const [url, init] = mockFetch.mock.calls[0];
  expect(url).toBe("/api/v2/auth");
  const body = JSON.parse((init as RequestInit).body as string);
  expect(body).toMatchObject({
    action: "shallow_login_email",
    email: "j@x.com",
    first_name: "Jane",
    last_name: "Doe",
  });
  await waitFor(() =>
    expect(onComplete).toHaveBeenCalledWith({ firstName: "Jane", lastName: "Doe", email: "j@x.com" })
  );
});
```

- [ ] **Step 3: Run the test**

Run: `npx jest components/auth/__tests__/QuickAuthDialog.test.tsx -t "posts shallow_login_email"`
Expected: PASS.

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/auth/QuickAuthDialog.tsx components/auth/__tests__/QuickAuthDialog.test.tsx
git commit -m "feat(auth): add QuickAuthDialog for shallow login"
```

---

## Task 5: Refactor `EngageModal` gate (no-flash + per-step)

**Files:**
- Modify: `components/engage/EngageModal.tsx` (target lines 660–689 for the gate block; full read of the file is required first to keep imports and prop wiring consistent)
- Create: `components/engage/__tests__/EngageModal.gate.test.tsx`

- [ ] **Step 1: Read the modal file**

Open `components/engage/EngageModal.tsx`. You need three things:
1. The current props interface (likely near the top of the file).
2. The auth-gate block at lines 660–689 (which currently `return`s `<AuthenticationDialog />` instead of the body).
3. The `createPortal(...)` call where the modal body renders.

- [ ] **Step 2: Add imports**

At the top of the file, add:

```tsx
import { QuickAuthDialog } from "@/components/auth/QuickAuthDialog";
import { getAuthLevel, satisfiesAuthLevel } from "@/utils/userStorage";
```

(`AuthenticationDialog` is already imported.)

- [ ] **Step 3: Add the `onAuthComplete` prop**

Find the modal's props interface. Add:

```ts
  /** Fires after the gate clears and the user becomes signed in.
   *  Hosting flows use this to resume any queued action (e.g. a vote POST). */
  onAuthComplete?: () => void;
```

Destructure it in the component signature alongside the other props.

- [ ] **Step 4: Track gate transitions for `onAuthComplete`**

Just below the existing `useState` declarations in the modal body, add:

```tsx
const prevNeedsGateRef = React.useRef(false);
```

(Keep the rest of the `useEffect`/state untouched at this point.)

- [ ] **Step 5: Replace the gate block**

Find the current block at `EngageModal.tsx:662-689`:

```tsx
if (requireAuth && authLoaded && !userSignedIn) {
  return (
    <AuthenticationDialog ... />
  );
}
```

Delete it. Just before the existing `createPortal(...)` of the modal body, compute the gate state and prepare the dialog node:

```tsx
// Per-step auth gate. Default to 'shallow' when the step omits requireAuth.
// The legacy modal-level requireAuth boolean acts as a floor across all
// steps — if true, a step that opted out (false) is still gated at shallow.
const stepRequireAuth: 'shallow' | 'deep' | false =
  currentStepDef.requireAuth ?? 'shallow';
const gateLevel: 'shallow' | 'deep' | false =
  stepRequireAuth === false && requireAuth ? 'shallow' : stepRequireAuth;

const userAuthLevel = getAuthLevel(userInfo);
const needsGate =
  authLoaded && gateLevel !== false && !satisfiesAuthLevel(userAuthLevel, gateLevel);

// Fire onAuthComplete on the falling edge — gate was up, user signed in,
// gate just came down. Use a ref so we react to the transition once.
React.useEffect(() => {
  if (prevNeedsGateRef.current && !needsGate) {
    onAuthComplete?.();
  }
  prevNeedsGateRef.current = needsGate;
}, [needsGate, onAuthComplete]);

const gateDialog = needsGate ? (
  gateLevel === 'deep' ? (
    <AuthenticationDialog
      open
      onOpenChange={(next) => { if (!next) onClose(); }}
      onComplete={() => { /* state flip handled by gate-transition effect */ }}
      title="Sign in to continue"
      description="You'll need an account to continue."
      selectedSpeaker={speaker}
      selectedPodcast={podcast}
      allowEditEmail
    />
  ) : (
    <QuickAuthDialog
      open
      onOpenChange={(next) => { if (!next) onClose(); }}
      onComplete={() => { /* state flip handled by gate-transition effect */ }}
      selectedSpeaker={speaker}
      selectedPodcast={podcast}
    />
  )
) : null;
```

Then change the existing `return createPortal(<modal-body-jsx>, ...)` to render both the body and the gate. Wrap the existing return in a fragment so both portals coexist:

```tsx
return (
  <>
    {createPortal(
      <div className={...existing modal body classes...}>
        {/* existing modal body unchanged */}
      </div>,
      document.body,
    )}
    {gateDialog}
  </>
);
```

The gate dialog's `z-[110]` (already on `QuickAuthDialog.DialogContent`) and `AuthenticationDialog`'s default Radix overlay both stack above the modal portal at `z-[100]`. If during manual smoke testing the dialog renders behind the modal, add `z-[110]` to `AuthenticationDialog`'s `DialogContent` (or a wrapper) — but verify first; the current Radix portal order should already paint it on top.

- [ ] **Step 6: Write the no-flash regression test**

Create `components/engage/__tests__/EngageModal.gate.test.tsx`:

```tsx
import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";
import { EngageModal } from "../EngageModal";

jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: false, userInfo: null, isLoaded: true }),
}));
jest.mock("@/components/auth/QuickAuthDialog", () => ({
  QuickAuthDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="quick-auth-dialog" /> : null,
}));
jest.mock("@/components/auth/AuthenticationDialog", () => ({
  AuthenticationDialog: () => null,
}));

it("mounts the modal body and the gate together (no-flash regression)", () => {
  render(
    <EngageModal isOpen onClose={() => {}} startStep="comment" />
  );

  // Body: any element the modal body always renders. Pick something stable —
  // the stepper landmark or the "Reset" button. Update if your modal uses a
  // different label.
  expect(screen.getByRole("dialog", { hidden: true })).toBeInTheDocument();
  // Gate is rendered alongside, not replacing the body.
  expect(screen.getByTestId("quick-auth-dialog")).toBeInTheDocument();
});
```

If the modal body doesn't expose a `role="dialog"` on its root, replace that assertion with whatever stable element the body always renders (e.g. `screen.getByText(/comment/i)`).

- [ ] **Step 7: Run the test**

Run: `npx jest components/engage/__tests__/EngageModal.gate.test.tsx`
Expected: PASS. If it fails because the body doesn't paint, the gate-block replacement (Step 5) is wrong — re-check that the early `return` is gone and the `<>...gateDialog</>` fragment is what's returned.

- [ ] **Step 8: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add components/engage/EngageModal.tsx components/engage/__tests__/EngageModal.gate.test.tsx
git commit -m "fix(engage): stack auth gate above modal body (kills unsigned flash)"
```

---

## Task 6: Refactor `useEngageQuickVote`

**Files:**
- Modify: `components/engage/useEngageQuickVote.tsx`

- [ ] **Step 1: Remove the unsigned branch**

Open `components/engage/useEngageQuickVote.tsx`. In `trigger` (lines 94–110), delete the unsigned branch:

```ts
// DELETE THIS:
if (authLoaded && !userSignedIn) {
  setTarget(next);
  setIsAuthDialogOpen(true);
  return;
}
```

The remaining body of `trigger` becomes:

```ts
const trigger = useCallback(
  (next: QuickVoteTarget) => {
    setTarget(next);
    setIsOpen(true);
    if (userInfo?.email) {
      void runPost(next);
    }
    // Unsigned: the EngageModal renders QuickAuthDialog on top via its
    // per-step gate. We re-fire runPost from onAuthComplete below.
  },
  [userInfo, runPost],
);
```

Drop `authLoaded`, `userSignedIn`, and `setIsAuthDialogOpen` from the deps list and from local state respectively. `useAuthState` can still be imported if `userInfo` is needed; otherwise drop the import too.

- [ ] **Step 2: Drop the inline `<AuthenticationDialog />`**

In the returned `modal` JSX (lines 119–157), delete the entire `<AuthenticationDialog>...</AuthenticationDialog>` block and the `isAuthDialogOpen` state. The `modal` JSX collapses to just the `<EngageModal>...</EngageModal>` block.

- [ ] **Step 3: Wire `onAuthComplete`**

On the `<EngageModal>` element, add:

```tsx
onAuthComplete={() => {
  if (target) void runPost(target);
}}
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Manual smoke test**

```bash
npm run dev
```

Open a podcast nomination page in the browser as an unsigned user. Click any quick-vote button (NOT the sticky-box vote button — that's covered separately in Task 7). Confirm:
- The engage modal body paints immediately underneath.
- The QuickAuthDialog appears on top in the same frame (no flash where the body briefly shows alone).
- After submitting name + email, the dialog closes and the comment step shows with the thank-you confetti.
- ESC or backdrop click on the QuickAuthDialog tears down the whole modal (matches `onClose`).

- [ ] **Step 6: Commit**

```bash
git add components/engage/useEngageQuickVote.tsx
git commit -m "refactor(engage): delegate auth gating to EngageModal per-step config"
```

---

## Task 7: NominationSignForm three-branch Vote button + page adapter

**Files:**
- Modify: `components/nomination/NominationSignForm.tsx` (props block ~52–88; Vote button ~870–892)
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (sticky-box render ~3786–3799)
- Create: `components/nomination/__tests__/NominationSignForm.vote.test.tsx`

- [ ] **Step 1: Add the new prop and signed-in check**

In `components/nomination/NominationSignForm.tsx`, add to `NominationSignFormProps` (around line 88):

```ts
  /** Called when the user is unsigned but has filled in valid first/last/email
   *  in the inline form. Parent does shallow login + triggers the engage flow.
   *  When omitted, the Vote button falls back to onVote regardless of auth. */
  onQuickVoteWithCredentials?: (creds: {
    firstName: string;
    lastName: string;
    email: string;
  }) => void;
  /** Whether a user is signed in (shallow or deep). When true, Vote uses
   *  onVote directly. When false + onQuickVoteWithCredentials provided,
   *  the inline-form path runs. */
  isSignedIn?: boolean;
```

Destructure `onQuickVoteWithCredentials` and `isSignedIn` in the component signature.

- [ ] **Step 2: Replace the Vote button click handler**

Find the Vote button at lines 870–892. Replace its `onClick` (currently `onVote ?? undefined`) with a new handler:

```tsx
const handleVoteClick = () => {
  // 1. Signed in: existing path — trigger the engage flow.
  if (isSignedIn) {
    onVote?.();
    return;
  }

  // 2. Unsigned + we have an inline-shallow adapter: validate the inline
  //    form and either fire it (success) or sonner-warn the user (gaps).
  if (onQuickVoteWithCredentials) {
    if (!validateForm()) {
      toast.warning("Please fill in your name and email above");
      return;
    }
    onQuickVoteWithCredentials({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim().toLowerCase(),
    });
    return;
  }

  // 3. No adapter wired: fall back to the legacy onVote (the engage modal
  //    will then handle the gate via its per-step requireAuth).
  onVote?.();
};
```

Then on the Vote button:

```tsx
onClick={onVote || onQuickVoteWithCredentials ? handleVoteClick : undefined}
```

Add at the top of the file (if not already present):

```tsx
import { toast } from "sonner";
```

- [ ] **Step 3: Wire the adapter in the page**

In `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, find the `<NominationSignForm />` element near line 3786. The page already uses `engageQuickVote` (search for `engageQuickVote.trigger` to confirm). Pass two new props:

```tsx
<NominationSignForm
  // ...existing props
  isSignedIn={userSignedIn}
  onQuickVoteWithCredentials={async ({ firstName, lastName, email }) => {
    try {
      const res = await fetch("/api/v2/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "shallow_login_email",
          email,
          first_name: firstName,
          last_name: lastName,
        }),
      });
      const data = await res.json();
      if (!data?.success) throw new Error(data?.error || "Sign-in failed");
      saveUserInfo({
        id: data.data.id,
        email: data.data.email,
        first_name: data.data.first_name ?? firstName,
        last_name: data.data.last_name ?? lastName,
        supabase_user_id: data.data.supabase_user_id,
        dynamic_user_id: data.data.dynamic_user_id,
      });
      // Now signed-in shallow — engageQuickVote.trigger will skip the gate.
      engageQuickVote.trigger({
        speaker: { /* same shape currently passed via onVote */ },
        podcast,
      });
    } catch (err) {
      toast.error("Couldn't sign you in", {
        description: err instanceof Error ? err.message : "Try again in a moment.",
      });
    }
  }}
/>
```

The `speaker` and `podcast` payload should match whatever the page currently constructs for the existing quick-vote `target` (search the file for the existing `engageQuickVote.trigger(...)` call site and copy the target shape verbatim — do not duplicate the construction logic; if it's a `useMemo` already, reuse it).

Imports the page may need: `saveUserInfo` from `@/utils/userStorage`, `toast` from `sonner` (likely already imported).

- [ ] **Step 4: Write the empty-fields sonner test**

Create `components/nomination/__tests__/NominationSignForm.vote.test.tsx`:

```tsx
import "@testing-library/jest-dom";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { NominationSignForm } from "../NominationSignForm";

const toastWarning = jest.fn();
jest.mock("sonner", () => ({ toast: { warning: (...args: unknown[]) => toastWarning(...args) } }));

const baseProps = {
  podcastId: "p1",
  xHandle: "@guest",
  speakerName: "Guest Name",
  signatureCount: 10,
  onSignSuccess: jest.fn(),
};

beforeEach(() => toastWarning.mockReset());

it("warns via sonner and does not call onQuickVoteWithCredentials when fields are empty", () => {
  const onQuickVoteWithCredentials = jest.fn();
  render(
    <NominationSignForm
      {...baseProps}
      isSignedIn={false}
      onQuickVoteWithCredentials={onQuickVoteWithCredentials}
    />
  );

  fireEvent.click(screen.getByRole("button", { name: /vote/i }));

  expect(onQuickVoteWithCredentials).not.toHaveBeenCalled();
  expect(toastWarning).toHaveBeenCalledWith(
    expect.stringMatching(/fill in your name and email above/i)
  );
  // Inline validation shows red error text (existing behavior from validateForm).
  expect(screen.getByText(/please enter your first name/i)).toBeInTheDocument();
});

it("calls onQuickVoteWithCredentials when fields are valid", () => {
  const onQuickVoteWithCredentials = jest.fn();
  render(
    <NominationSignForm
      {...baseProps}
      isSignedIn={false}
      onQuickVoteWithCredentials={onQuickVoteWithCredentials}
    />
  );

  fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: "Jane" } });
  fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: "Doe" } });
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "j@x.com" } });
  fireEvent.click(screen.getByRole("button", { name: /vote/i }));

  expect(toastWarning).not.toHaveBeenCalled();
  expect(onQuickVoteWithCredentials).toHaveBeenCalledWith({
    firstName: "Jane",
    lastName: "Doe",
    email: "j@x.com",
  });
});
```

- [ ] **Step 5: Run the tests**

Run: `npx jest components/nomination/__tests__/NominationSignForm.vote.test.tsx`
Expected: both tests PASS.

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 7: Manual smoke test in browser**

```bash
npm run dev
```

On the nomination page as an unsigned user:
- Click Vote with empty fields → sonner toast appears, fields highlight red, no modal.
- Fill in fields, click Vote → fields submit, engage modal opens with the comment step (no QuickAuthDialog because shallow login already succeeded).

As a signed-in shallow user (refresh the page; userInfo persists):
- Click Vote → engage modal opens directly, no dialog gate.

- [ ] **Step 8: Commit**

```bash
git add components/nomination/NominationSignForm.tsx \
        pages/podcasts/\[slug\]/guests/\[xHandle\]/index.tsx \
        components/nomination/__tests__/NominationSignForm.vote.test.tsx
git commit -m "feat(nomination): inline shallow login on sticky-box Vote button"
```

---

## Final verification

- [ ] **Run the full Jest suite for the touched paths**

Run: `npx jest components/auth components/engage components/nomination`
Expected: PASS (existing tests still green; three new tests added by this plan also green).

- [ ] **Type-check the whole project**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Manual end-to-end smoke**

Walk through three scenarios in the browser:
1. **Unsigned, sticky-box Vote with empty fields** — sonner only.
2. **Unsigned, sticky-box Vote with filled fields** — shallow login + engage modal opens directly with no gate.
3. **Unsigned, any other quick-vote trigger** (e.g. a SpeakerCard or carousel) — engage modal body and QuickAuthDialog appear together (no flash).

If any scenario regresses, do not skip — diagnose and fix before declaring complete.
