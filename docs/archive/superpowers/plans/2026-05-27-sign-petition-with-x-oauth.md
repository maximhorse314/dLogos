# Sign petition with X (OAuth-driven) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the abandoned anonymous-X-handle-then-claim flow (PR #1726) with a one-click "Sign petition with X" CTA that triggers Supabase Twitter OAuth and creates the signature on the existing email-path RPC the moment the user comes back.

**Architecture:** Three small pieces. (1) A pure `utils/pendingNominationSign.ts` module persists the user's signing intent across the OAuth redirect, with a 10-minute TTL. (2) `NominationSignForm.tsx` gains a new outlined CTA that, when the visitor isn't signed in, writes that intent and calls the existing `useTwitter().linkTwitter()` hook. (3) `pages/auth/signin-with-x-callback.tsx` — after its existing `authenticate(...)` block — reads that intent and POSTs the signature against the existing `/api/v2/podcasts/[id]/nominations/[xHandle]/signatures` endpoint, falling back to an inline email-collection form when Twitter didn't share an email.

**Tech Stack:** Next.js Pages Router · TypeScript · TailwindCSS · Supabase Auth (Twitter OAuth) · Jest + @testing-library/react · localStorage.

**Spec:** `docs/superpowers/specs/2026-05-27-sign-petition-with-x-oauth-design.md`

**Branch:** `feature/sign-petition-with-x-oauth` (off `develop`, base commit `f26dd5da`). Spec already committed at `1e775b97`.

---

## File map

**Create:**
- `utils/pendingNominationSign.ts` — pure get/set/clear module with 10-min TTL.
- `utils/__tests__/pendingNominationSign.test.ts` — jsdom unit tests.
- `components/nomination/__tests__/NominationSignForm.signWithX.test.tsx` — CTA presence + click behaviour (kept separate from `NominationSignForm.vote.test.tsx` to isolate concerns).
- `pages/auth/__tests__/signin-with-x-callback.test.tsx` — pending-sign resume tests.

**Modify:**
- `components/nomination/NominationSignForm.tsx` — splice CTA into the shared `signFormBody` constant, immediately after the Vote button (currently rendered at lines ~861–882), conditional on `!isSignedIn && !hasSigned`.
- `pages/auth/signin-with-x-callback.tsx` — after the existing `authenticate(...)` succeeds and before the final `router.push(...)`, branch on `getPendingSign()`. Add an `"awaiting-email"` state when Twitter didn't share an email.

**No changes to:** the `/api/v2/podcasts/[id]/nominations/[xHandle]/signatures` route, the `create_nomination_signature` RPC, the `nomination_signatures` schema, `useTwitter`, or `useAuth`.

---

## Task 1: `pendingNominationSign` module + unit tests

**Files:**
- Create: `utils/pendingNominationSign.ts`
- Create: `utils/__tests__/pendingNominationSign.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `utils/__tests__/pendingNominationSign.test.ts`:

```ts
import {
  setPendingSign,
  getPendingSign,
  clearPendingSign,
  PENDING_SIGN_TTL_MS,
} from "@/utils/pendingNominationSign";

const baseInput = {
  podcastId: "11111111-1111-1111-1111-111111111111",
  xHandle: "elonmusk",
  isPublic: true,
  comment: null,
  returnTo: "/podcasts/test/guests/elonmusk",
};

beforeEach(() => {
  localStorage.clear();
  jest.useRealTimers();
});

describe("pendingNominationSign", () => {
  it("set + get round-trips the payload and stamps expiresAt", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-05-27T00:00:00Z"));
    setPendingSign(baseInput);
    const got = getPendingSign();
    expect(got).toEqual({
      ...baseInput,
      expiresAt: Date.parse("2026-05-27T00:00:00Z") + PENDING_SIGN_TTL_MS,
    });
  });

  it("getPendingSign returns null and clears storage when expired", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-05-27T00:00:00Z"));
    setPendingSign(baseInput);
    jest.setSystemTime(new Date("2026-05-27T00:11:00Z")); // 11 min later
    expect(getPendingSign()).toBeNull();
    expect(localStorage.getItem("pendingNominationSign")).toBeNull();
  });

  it("getPendingSign returns null when missing", () => {
    expect(getPendingSign()).toBeNull();
  });

  it("getPendingSign returns null and clears storage when JSON is corrupt", () => {
    localStorage.setItem("pendingNominationSign", "{not json");
    expect(getPendingSign()).toBeNull();
    expect(localStorage.getItem("pendingNominationSign")).toBeNull();
  });

  it("clearPendingSign removes the key", () => {
    setPendingSign(baseInput);
    clearPendingSign();
    expect(localStorage.getItem("pendingNominationSign")).toBeNull();
  });

  it("setPendingSign is safe when window is undefined", () => {
    const realWindow = global.window;
    // @ts-expect-error simulate SSR
    delete global.window;
    expect(() => setPendingSign(baseInput)).not.toThrow();
    expect(getPendingSign()).toBeNull();
    global.window = realWindow;
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest utils/__tests__/pendingNominationSign.test.ts --no-coverage`
Expected: FAIL — `Cannot find module '@/utils/pendingNominationSign'`.

- [ ] **Step 3: Implement the module**

Create `utils/pendingNominationSign.ts`:

```ts
/**
 * Persists a "I clicked 'Sign petition with X' and am being redirected to
 * Twitter OAuth right now" intent across the OAuth round-trip via
 * localStorage. After OAuth, the signin-with-x-callback page reads this
 * back and writes the signature.
 *
 * TTL'd so a cancelled OAuth doesn't silently fire a signature next time the
 * user signs in via X from somewhere else.
 */

const STORAGE_KEY = "pendingNominationSign";
export const PENDING_SIGN_TTL_MS = 10 * 60 * 1000; // 10 minutes

export interface PendingNominationSign {
  podcastId: string;     // uuid
  xHandle: string;       // lowercase, no leading @
  isPublic: boolean;
  comment: string | null;
  returnTo: string;      // pathname + search to bounce back to
  expiresAt: number;     // epoch ms
}

export type PendingNominationSignInput = Omit<PendingNominationSign, "expiresAt">;

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function setPendingSign(input: PendingNominationSignInput): void {
  if (!isBrowser()) return;
  const payload: PendingNominationSign = {
    ...input,
    expiresAt: Date.now() + PENDING_SIGN_TTL_MS,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // QuotaExceeded or storage disabled — swallow; the worst case is the user
    // has to re-click after OAuth, which is acceptable.
  }
}

export function getPendingSign(): PendingNominationSign | null {
  if (!isBrowser()) return null;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;

  let parsed: PendingNominationSign;
  try {
    parsed = JSON.parse(raw) as PendingNominationSign;
  } catch {
    window.localStorage.removeItem(STORAGE_KEY);
    return null;
  }

  if (typeof parsed.expiresAt !== "number" || parsed.expiresAt < Date.now()) {
    window.localStorage.removeItem(STORAGE_KEY);
    return null;
  }
  return parsed;
}

export function clearPendingSign(): void {
  if (!isBrowser()) return;
  window.localStorage.removeItem(STORAGE_KEY);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest utils/__tests__/pendingNominationSign.test.ts --no-coverage`
Expected: PASS — all 6 cases green.

- [ ] **Step 5: Commit**

```bash
git add utils/pendingNominationSign.ts utils/__tests__/pendingNominationSign.test.ts
git commit -m "feat(nomination): add pendingNominationSign localStorage module with TTL

Persists a 'sign this nomination' intent across the Supabase Twitter OAuth
round-trip. 10-minute TTL so a cancelled OAuth doesn't silently fire later.
Pure module — no React, no Supabase. SSR-safe.
"
```

---

## Task 2: `NominationSignForm` — Sign-with-X CTA

**Files:**
- Modify: `components/nomination/NominationSignForm.tsx` (insert CTA inside `signFormBody`, right after the Vote button — currently rendered at ~lines 861–882; the CTA goes after the closing `)` of the Vote-button ternary and before `</>` at ~line 883).
- Create: `components/nomination/__tests__/NominationSignForm.signWithX.test.tsx`

- [ ] **Step 1: Write the failing tests**

Create `components/nomination/__tests__/NominationSignForm.signWithX.test.tsx`:

```tsx
import "@testing-library/jest-dom";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";

// Supabase / auth shims (same pattern as NominationSignForm.vote.test.tsx).
jest.mock("@/services/frontendAuthService", () => ({
  frontendAuthService: { getAuthorizedClient: jest.fn() },
}));
jest.mock("@/services/profileService", () => ({ profileService: {} }));
jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn().mockResolvedValue("token") }));
jest.mock("@/utils/userStorage", () => ({ updateUserInfo: jest.fn() }));
jest.mock("sonner", () => ({ toast: { warning: jest.fn() } }));

const linkTwitter = jest.fn();
jest.mock("@/hooks/useTwitter", () => ({
  useTwitter: () => ({ linkTwitter, unlinkTwitter: jest.fn(), isLoading: false }),
}));

const setPendingSign = jest.fn();
jest.mock("@/utils/pendingNominationSign", () => ({
  setPendingSign: (...args: unknown[]) => setPendingSign(...args),
}));

import { NominationSignForm } from "../NominationSignForm";

const baseProps = {
  podcastId: "11111111-1111-1111-1111-111111111111",
  xHandle: "@elonmusk",
  speakerName: "Elon Musk",
  signatureCount: 10,
  onSignSuccess: jest.fn(),
};

function Wrapper({ children }: { children: React.ReactNode }) {
  return <TooltipProvider>{children}</TooltipProvider>;
}

beforeEach(() => {
  linkTwitter.mockReset();
  setPendingSign.mockReset();
  Object.defineProperty(window, "location", {
    writable: true,
    value: { pathname: "/podcasts/test/guests/elonmusk", search: "?ref=abc" },
  });
});

describe("NominationSignForm — Sign petition with X CTA", () => {
  it("renders the CTA when the user is signed out", () => {
    render(<NominationSignForm {...baseProps} isSignedIn={false} />, { wrapper: Wrapper });
    expect(
      screen.getByRole("button", { name: /sign petition with/i })
    ).toBeInTheDocument();
  });

  it("does NOT render the CTA when the user is signed in", () => {
    render(<NominationSignForm {...baseProps} isSignedIn={true} />, { wrapper: Wrapper });
    expect(
      screen.queryByRole("button", { name: /sign petition with/i })
    ).not.toBeInTheDocument();
  });

  it("does NOT render the CTA when the user has already signed", () => {
    render(
      <NominationSignForm {...baseProps} isSignedIn={false} hasSigned={true} />,
      { wrapper: Wrapper }
    );
    expect(
      screen.queryByRole("button", { name: /sign petition with/i })
    ).not.toBeInTheDocument();
  });

  it("on click: writes pendingNominationSign and calls linkTwitter", () => {
    render(
      <NominationSignForm
        {...baseProps}
        isSignedIn={false}
        isPublicDefault={true}
      />,
      { wrapper: Wrapper }
    );

    fireEvent.click(screen.getByRole("button", { name: /sign petition with/i }));

    expect(setPendingSign).toHaveBeenCalledWith({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "elonmusk", // normalized: lowercase, no @
      isPublic: true,
      comment: null,
      returnTo: "/podcasts/test/guests/elonmusk?ref=abc",
    });
    expect(linkTwitter).toHaveBeenCalledWith({
      redirectCallback: "signin-with-x-callback",
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest components/nomination/__tests__/NominationSignForm.signWithX.test.tsx --no-coverage`
Expected: FAIL — CTA button not in DOM.

- [ ] **Step 3: Add imports to `NominationSignForm.tsx`**

At the top of `components/nomination/NominationSignForm.tsx`, add (next to the other `@/` imports):

```tsx
import { useTwitter } from "@/hooks/useTwitter";
import { setPendingSign } from "@/utils/pendingNominationSign";
```

- [ ] **Step 4: Wire the hook inside the component**

Inside the `NominationSignForm` function body, near where other hooks are called (just before the existing `handleVoteClick` declaration at ~line 547), add:

```tsx
const { linkTwitter } = useTwitter();

const handleSignWithXClick = () => {
  setPendingSign({
    podcastId,
    xHandle: xHandle.replace(/^@/, "").toLowerCase(),
    isPublic,
    comment: comment ? comment : null,
    returnTo:
      typeof window === "undefined"
        ? ""
        : window.location.pathname + window.location.search,
  });
  linkTwitter({ redirectCallback: "signin-with-x-callback" });
};
```

(`isPublic` and `comment` are existing state variables on this component; no new state.)

- [ ] **Step 5: Splice the CTA into `signFormBody`**

In `components/nomination/NominationSignForm.tsx`, find the Vote-button block inside `signFormBody` (currently rendered around lines 861–882). Immediately AFTER the closing `)` of that `{hasSigned ? (... ) : (...)}` ternary and BEFORE the `</>` that ends `signFormBody` (around line 883), insert:

```tsx
{!isSignedIn && !hasSigned && (
  <div className="pt-2">
    <div className="flex items-center gap-3 my-1">
      <div className="flex-1 h-px bg-gray-200 dark:bg-dld-white/10" />
      <span className="text-xs text-gray-400">OR</span>
      <div className="flex-1 h-px bg-gray-200 dark:bg-dld-white/10" />
    </div>
    <button
      type="button"
      onClick={handleSignWithXClick}
      className="w-full h-12 rounded-lg border border-gray-200 dark:border-dld-white/10 bg-transparent text-sm font-medium text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-dld-white/[0.04] transition-colors flex items-center justify-center gap-2"
    >
      <span>Sign petition with</span>
      <span aria-hidden="true">𝕏</span>
    </button>
  </div>
)}
```

- [ ] **Step 6: Run the new test to verify it passes**

Run: `npx jest components/nomination/__tests__/NominationSignForm.signWithX.test.tsx --no-coverage`
Expected: PASS — all 4 cases green.

- [ ] **Step 7: Run the existing vote test to verify nothing broke**

Run: `npx jest components/nomination/__tests__/NominationSignForm.vote.test.tsx --no-coverage`
Expected: PASS — still green.

- [ ] **Step 8: Commit**

```bash
git add components/nomination/NominationSignForm.tsx components/nomination/__tests__/NominationSignForm.signWithX.test.tsx
git commit -m "feat(nomination): add 'Sign petition with X' CTA that triggers OAuth

Rendered only when the visitor isn't already signed in. On click, persists
the signing intent via pendingNominationSign and kicks off Supabase
Twitter OAuth through the existing useTwitter().linkTwitter() hook,
redirecting to /auth/signin-with-x-callback.

The callback page (next task) resumes and POSTs the signature.
"
```

---

## Task 3: `signin-with-x-callback` — happy-path resume (email present)

**Files:**
- Modify: `pages/auth/signin-with-x-callback.tsx` (new block before the existing `router.push(url.pathname + url.search)` at ~line 139).
- Create: `pages/auth/__tests__/signin-with-x-callback.test.tsx`

This task handles the case where Twitter shared an email. Task 4 layers on the "no email — collect inline" path.

- [ ] **Step 1: Write the failing test**

Create `pages/auth/__tests__/signin-with-x-callback.test.tsx`:

```tsx
import "@testing-library/jest-dom";
import React from "react";
import { render, screen, waitFor } from "@testing-library/react";

// ---- Module mocks ----
const push = jest.fn();
jest.mock("next/router", () => ({
  useRouter: () => ({ push, pathname: "/auth/signin-with-x-callback" }),
}));

const getSession = jest.fn();
const storageList = jest.fn().mockResolvedValue({ data: [], error: null });
const supabaseClient = {
  storage: { from: () => ({ list: storageList }) },
  from: () => ({
    select: () => ({
      or: () => ({
        limit: () => Promise.resolve({ data: [], error: null }),
      }),
    }),
  }),
};
jest.mock("@/services/frontendAuthService", () => ({
  frontendAuthService: {
    getSession: () => getSession(),
    getClient: () => supabaseClient,
  },
}));

const uploadAvatar = jest.fn().mockResolvedValue({ error: null });
jest.mock("@/services/profileService", () => ({
  profileService: { uploadAvatar: (...a: unknown[]) => uploadAvatar(...a) },
}));

const authenticate = jest.fn().mockResolvedValue({ id: "profile-1" });
jest.mock("@/hooks/useAuth", () => ({
  __esModule: true,
  default: () => ({ authenticate, error: null }),
}));

jest.mock("@/utils/authEvents", () => ({ dispatchAuthStateChange: jest.fn() }));
jest.mock("@/utils/userStorage", () => ({ getUserInfo: () => null }));
jest.mock("@/utils/utils", () => ({
  getHighResTwitterAvatar: (u: string) => u,
  formatTwitterHandle: (h: string | undefined) => (h ? h.replace(/^@/, "").toLowerCase() : null),
  createXAvatarFilename: () => "avatar.jpg",
}));

const getPendingSign = jest.fn();
const clearPendingSign = jest.fn();
jest.mock("@/utils/pendingNominationSign", () => ({
  getPendingSign: () => getPendingSign(),
  clearPendingSign: () => clearPendingSign(),
}));

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

// SUT
import SigninWithXCallback from "../signin-with-x-callback";

beforeEach(() => {
  push.mockReset();
  authenticate.mockClear();
  fetchMock.mockReset();
  getPendingSign.mockReset();
  clearPendingSign.mockReset();
  localStorage.clear();
});

const sessionWithEmail = {
  data: {
    session: {
      user: {
        id: "auth-user-1",
        email: "elon@x.com",
        user_metadata: {
          user_name: "elonmusk",
          name: "Elon Musk",
          avatar_url: null,
        },
      },
    },
  },
  error: null,
};

describe("signin-with-x-callback — pending sign resume (happy path)", () => {
  it("POSTs the signature, clears the intent, and redirects to returnTo", async () => {
    getSession.mockResolvedValueOnce(sessionWithEmail);
    getPendingSign.mockReturnValueOnce({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "elonmusk",
      isPublic: true,
      comment: null,
      returnTo: "/podcasts/test/guests/elonmusk",
      expiresAt: Date.now() + 60000,
    });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });

    render(<SigninWithXCallback />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "/api/v2/podcasts/11111111-1111-1111-1111-111111111111/nominations/elonmusk/signatures"
    );
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      first_name: "Elon",
      last_name: "Musk",
      email: "elon@x.com",
      is_public: true,
      comment: null,
      source: "x",
    });

    await waitFor(() => expect(clearPendingSign).toHaveBeenCalled());
    expect(push).toHaveBeenCalledWith("/podcasts/test/guests/elonmusk");
  });

  it("falls back to the original returnTo flow when no pending sign exists", async () => {
    getSession.mockResolvedValueOnce(sessionWithEmail);
    getPendingSign.mockReturnValueOnce(null);

    render(<SigninWithXCallback />);

    await waitFor(() => expect(authenticate).toHaveBeenCalled());
    expect(fetchMock).not.toHaveBeenCalled();
    // returnTo localStorage is unset; default "/" with auth=x query is the existing behaviour
    expect(push).toHaveBeenCalledWith(expect.stringMatching(/^\/(\?.*auth=x.*)?$/));
  });

  it("treats 409 (already signed) as a success", async () => {
    getSession.mockResolvedValueOnce(sessionWithEmail);
    getPendingSign.mockReturnValueOnce({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "elonmusk",
      isPublic: true,
      comment: null,
      returnTo: "/podcasts/test/guests/elonmusk",
      expiresAt: Date.now() + 60000,
    });
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({ success: false, error: "Already signed" }),
    });

    render(<SigninWithXCallback />);

    await waitFor(() => expect(clearPendingSign).toHaveBeenCalled());
    expect(push).toHaveBeenCalledWith("/podcasts/test/guests/elonmusk");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest pages/auth/__tests__/signin-with-x-callback.test.tsx --no-coverage`
Expected: FAIL — `fetch` is not called; `clearPendingSign` is not called.

- [ ] **Step 3: Add imports to `signin-with-x-callback.tsx`**

At the top of `pages/auth/signin-with-x-callback.tsx`, add:

```tsx
import {
  getPendingSign,
  clearPendingSign,
  type PendingNominationSign,
} from "@/utils/pendingNominationSign";
```

- [ ] **Step 4: Splice the resume block before the final `router.push`**

In `pages/auth/signin-with-x-callback.tsx`, locate the existing block that builds the `url` (around lines 132–139). Replace those lines, plus the immediately following `router.push(url.pathname + url.search);`, with:

```tsx
const pending = getPendingSign();

if (pending) {
  const email = userData.email;
  if (!email) {
    // Email not shared by X — Task 4 will render an inline form here.
    // Placeholder for now (Task 3 only covers the email-present happy path):
    setError("Twitter didn't share an email. Please contact support.");
    return;
  }
  await postSignatureFromPending(pending, {
    first_name: firstName ?? "",
    last_name: lastName ?? "",
    email,
  });
  clearPendingSign();
  router.push(pending.returnTo);
  return;
}

// Add auth=x if:
// - There was no existing profile (we couldn't find it), or
// - Existing profile existed but did NOT have an X handle (first-time X signup for that profile)
const shouldAppendAuthParam = !existingProfileHadXHandle;

const returnTo = localStorage.getItem("returnTo") || "/";
localStorage.removeItem("returnTo");

const url = new URL(returnTo, window.location.origin);
if (shouldAppendAuthParam) {
  url.searchParams.set("auth", "x");
}

router.push(url.pathname + url.search);
```

Then add the `postSignatureFromPending` helper just above the `SigninWithXCallback` function (module-scope or inside — module-scope keeps the component lean):

```tsx
async function postSignatureFromPending(
  pending: PendingNominationSign,
  user: { first_name: string; last_name: string; email: string }
): Promise<void> {
  const res = await fetch(
    `/api/v2/podcasts/${pending.podcastId}/nominations/${pending.xHandle}/signatures`,
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
        is_public: pending.isPublic,
        comment: pending.comment,
        source: "x",
      }),
    }
  );
  // 409 = idempotent (already signed). Treat as success.
  if (!res.ok && res.status !== 409) {
    const json = await res.json().catch(() => ({} as Record<string, unknown>));
    throw new Error(
      (json && typeof json === "object" && "error" in json && typeof json.error === "string"
        ? json.error
        : null) ?? `Sign request failed (${res.status})`
    );
  }
}
```

- [ ] **Step 5: Run the test to verify all three cases pass**

Run: `npx jest pages/auth/__tests__/signin-with-x-callback.test.tsx --no-coverage`
Expected: PASS — happy path, no-pending fallback, and 409-idempotent all green.

- [ ] **Step 6: Commit**

```bash
git add pages/auth/signin-with-x-callback.tsx pages/auth/__tests__/signin-with-x-callback.test.tsx
git commit -m "feat(auth): resume pending nomination sign after X OAuth callback

After authenticate() succeeds in /auth/signin-with-x-callback, read
pendingNominationSign from localStorage and POST it to the existing
signatures endpoint. Treats 409 (already signed) as idempotent success.
Falls back to the existing returnTo behaviour when no intent is pending.

Email-missing case is handled by an inline collection form added in the
next commit.
"
```

---

## Task 4: `signin-with-x-callback` — inline email collection when X doesn't share one

**Files:**
- Modify: `pages/auth/signin-with-x-callback.tsx` (extend the placeholder branch from Task 3 with a real form).
- Modify: `pages/auth/__tests__/signin-with-x-callback.test.tsx` (add the email-missing case).

- [ ] **Step 1: Add a failing test for the no-email path**

Append to `pages/auth/__tests__/signin-with-x-callback.test.tsx`:

```tsx
describe("signin-with-x-callback — pending sign resume (no email from X)", () => {
  const sessionNoEmail = {
    data: {
      session: {
        user: {
          id: "auth-user-2",
          email: null,
          user_metadata: {
            user_name: "naval",
            name: "Naval Ravikant",
            avatar_url: null,
          },
        },
      },
    },
    error: null,
  };

  it("renders an inline email form when X didn't share an email", async () => {
    getSession.mockResolvedValueOnce(sessionNoEmail);
    getPendingSign.mockReturnValue({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "guest",
      isPublic: true,
      comment: null,
      returnTo: "/podcasts/test/guests/guest",
      expiresAt: Date.now() + 60000,
    });

    render(<SigninWithXCallback />);

    await waitFor(() =>
      expect(screen.getByText(/add your email to complete signing/i)).toBeInTheDocument()
    );
    expect(screen.getByRole("textbox", { name: /email/i })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("submits the inline email form and completes the signature", async () => {
    getSession.mockResolvedValueOnce(sessionNoEmail);
    getPendingSign.mockReturnValue({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "guest",
      isPublic: true,
      comment: null,
      returnTo: "/podcasts/test/guests/guest",
      expiresAt: Date.now() + 60000,
    });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });

    const { fireEvent } = await import("@testing-library/react");
    render(<SigninWithXCallback />);

    const input = await screen.findByRole("textbox", { name: /email/i });
    fireEvent.change(input, { target: { value: "naval@nav.al" } });
    fireEvent.click(screen.getByRole("button", { name: /complete signing/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({
      email: "naval@nav.al",
      first_name: "Naval",
      last_name: "Ravikant",
      source: "x",
    });
    await waitFor(() => expect(clearPendingSign).toHaveBeenCalled());
    expect(push).toHaveBeenCalledWith("/podcasts/test/guests/guest");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest pages/auth/__tests__/signin-with-x-callback.test.tsx --no-coverage`
Expected: FAIL — the "add your email" text isn't in the DOM.

- [ ] **Step 3: Replace the placeholder no-email branch with the inline form**

In `pages/auth/signin-with-x-callback.tsx`, add component state at the top of the `SigninWithXCallback` function (next to the existing `const [error, setError] = useState<string | null>(null);`):

```tsx
type AwaitingEmailState = {
  pending: PendingNominationSign;
  firstName: string;
  lastName: string;
};
const [awaitingEmail, setAwaitingEmail] = useState<AwaitingEmailState | null>(null);
const [pendingEmailInput, setPendingEmailInput] = useState("");
const [pendingEmailError, setPendingEmailError] = useState<string | null>(null);
const [submittingPendingEmail, setSubmittingPendingEmail] = useState(false);
```

Replace the Task-3 placeholder block:

```tsx
if (!email) {
  // Email not shared by X — Task 4 will render an inline form here.
  setError("Twitter didn't share an email. Please contact support.");
  return;
}
```

with:

```tsx
if (!email) {
  setAwaitingEmail({
    pending,
    firstName: firstName ?? "",
    lastName: lastName ?? "",
  });
  return;
}
```

Then add a submit handler inside the component body:

```tsx
const handlePendingEmailSubmit = async (e: React.FormEvent) => {
  e.preventDefault();
  if (!awaitingEmail) return;
  const trimmed = pendingEmailInput.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed)) {
    setPendingEmailError("Enter a valid email address.");
    return;
  }
  setPendingEmailError(null);
  setSubmittingPendingEmail(true);
  try {
    await postSignatureFromPending(awaitingEmail.pending, {
      first_name: awaitingEmail.firstName,
      last_name: awaitingEmail.lastName,
      email: trimmed,
    });
    clearPendingSign();
    router.push(awaitingEmail.pending.returnTo);
  } catch (err) {
    setPendingEmailError(
      err instanceof Error ? err.message : "Couldn't complete your signature."
    );
  } finally {
    setSubmittingPendingEmail(false);
  }
};
```

Finally, add the inline form to the render output. Just before the existing default loading return (`return (<div className="flex flex-col items-center justify-center min-h-screen"> ...spinner... </div>);` at ~line 173), insert:

```tsx
if (awaitingEmail) {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen px-6">
      <form
        onSubmit={handlePendingEmailSubmit}
        className="w-full max-w-sm space-y-4"
        aria-labelledby="pending-email-heading"
      >
        <h2 id="pending-email-heading" className="text-xl font-bold text-center">
          Add your email to complete signing
        </h2>
        <p className="text-sm text-muted-foreground text-center">
          X didn&apos;t share an email address with us. We&apos;ll attach this to
          your signature so we can confirm it&apos;s real.
        </p>
        <label htmlFor="pending-email-input" className="sr-only">
          Email
        </label>
        <input
          id="pending-email-input"
          type="email"
          inputMode="email"
          autoFocus
          required
          value={pendingEmailInput}
          onChange={(e) => setPendingEmailInput(e.target.value)}
          placeholder="you@example.com"
          className="w-full h-12 px-3 rounded-md border border-input bg-transparent text-sm"
          aria-label="Email"
        />
        {pendingEmailError && (
          <p role="alert" className="text-sm text-red-500">
            {pendingEmailError}
          </p>
        )}
        <button
          type="submit"
          disabled={submittingPendingEmail}
          className="w-full h-12 rounded-md bg-primary text-white text-sm font-medium disabled:opacity-60"
        >
          {submittingPendingEmail ? "Signing…" : "Complete signing"}
        </button>
      </form>
    </div>
  );
}
```

- [ ] **Step 4: Run to verify both new cases pass**

Run: `npx jest pages/auth/__tests__/signin-with-x-callback.test.tsx --no-coverage`
Expected: PASS — all 5 cases (3 from Task 3 + 2 new) green.

- [ ] **Step 5: Commit**

```bash
git add pages/auth/signin-with-x-callback.tsx pages/auth/__tests__/signin-with-x-callback.test.tsx
git commit -m "feat(auth): inline email-collection fallback when X OAuth omits email

Some X users disable email sharing in their privacy settings. When the
post-OAuth callback has a pending nomination sign but no email, render
a single-input form ('Add your email to complete signing') and finish
the sign with that email once submitted. Keeps the signature row's email
column populated so existing notifier triggers fire normally.
"
```

---

## Task 5: Type check + full touched-test suite

- [ ] **Step 1: Run TypeScript across the repo**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 2: Run all touched test files together**

Run:
```bash
npx jest \
  utils/__tests__/pendingNominationSign.test.ts \
  components/nomination/__tests__/NominationSignForm.signWithX.test.tsx \
  components/nomination/__tests__/NominationSignForm.vote.test.tsx \
  pages/auth/__tests__/signin-with-x-callback.test.tsx \
  --no-coverage
```
Expected: PASS — every suite green.

- [ ] **Step 3: Commit (if any fixups were needed)**

If Steps 1–2 forced any fix, commit them:
```bash
git add -A
git commit -m "chore: fix typecheck / test fallout from sign-with-x-oauth"
```
Otherwise skip.

---

## Task 6: Push branch + open PR

- [ ] **Step 1: Push the branch**

```bash
git push -u origin feature/sign-petition-with-x-oauth
```

- [ ] **Step 2: Open PR against develop**

```bash
gh pr create --base develop --title "feat(nomination): sign petition with X via OAuth" --body "$(cat <<'EOF'
## Summary
- Adds a 'Sign petition with 𝕏' CTA on nomination pages for unauthenticated visitors.
- Clicking it persists a TTL'd intent and triggers Supabase Twitter OAuth.
- `/auth/signin-with-x-callback` resumes the intent and writes the signature via the existing email-path RPC.
- Inline email-collection fallback when X doesn't share an email.

Supersedes PR #1726 (anonymous-then-claim approach abandoned — no new migration / RPC / status enum needed).

## Test plan
- [ ] `utils/__tests__/pendingNominationSign.test.ts` green
- [ ] `components/nomination/__tests__/NominationSignForm.signWithX.test.tsx` green
- [ ] `pages/auth/__tests__/signin-with-x-callback.test.tsx` green
- [ ] `NominationSignForm.vote.test.tsx` still green
- [ ] `npx tsc --noEmit` clean
- [ ] Manual on Vercel preview: click Sign petition with X → OAuth → returns to nomination page with signature recorded
- [ ] Manual on Vercel preview: simulate no-email user → inline form appears → submit completes signature

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3: Note the PR URL**

Capture the output URL — you'll point the user at it for manual verification on the Vercel preview.

---

## Self-Review (run after writing — done inline by writing-plans)

**Spec coverage:**
- ✅ User flow (spec §"User flow") → Task 2 (CTA + intent) + Task 3 (resume) + Task 4 (no-email).
- ✅ `utils/pendingNominationSign.ts` (spec §1) → Task 1.
- ✅ `NominationSignForm.tsx` CTA (spec §2) → Task 2.
- ✅ `signin-with-x-callback.tsx` pending resume (spec §3) → Tasks 3–4.
- ✅ Error handling matrix (spec §"Error handling") → covered:
  - Expired intent → Task 1 tests.
  - No email → Task 4 form + tests.
  - Network/4xx/5xx → Task 4 submit handler sets `pendingEmailError` and keeps the intent so the user can retry.
  - 409 idempotent → Task 3 third test.
- ✅ Testing (spec §"Testing") → Tasks 1/2/3/4 tests + Task 5 aggregate.

**Placeholder scan:** No TBDs, no "implement appropriate handling," every code step has full code.

**Type consistency:** `PendingNominationSign` shape identical across Task 1 (definition), Task 2 (`setPendingSign` call site), and Tasks 3–4 (consumed by callback + `postSignatureFromPending` signature). `linkTwitter` signature matches `useTwitter.ts` line 17–18. `CreateSignatureSchema` in the API matches the body shape sent in Task 3's `postSignatureFromPending` (`first_name`, `last_name`, `email`, `is_public`, `comment`, `source: "x"`).

**No scope creep:** Plan stays within the 3 files defined in spec §"Architecture". No DB, no API route changes, no new components beyond the two listed.
