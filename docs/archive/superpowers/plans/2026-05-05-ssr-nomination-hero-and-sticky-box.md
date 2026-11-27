# SSR-finalized nomination hero and sticky box — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve user identity and signing state on the server for `/podcasts/[slug]/guests/[xHandle]` so the right-side `NominationSignForm`, the `NominationPulseCard` (stats), and the activity chiron land with finalized CTAs on first paint. Ship a reusable signed-JWT identity cookie any page can read.

**Architecture:** Add an HttpOnly signed-JWT cookie (`dlogos_user`) issued by existing auth endpoints on success and refreshed automatically by `withApiSecurity` on any authenticated request. A new `utils/serverIdentity.ts` helper verifies the cookie in any `getServerSideProps`. The nomination page's SSR fetches `page_config` first, then runs section fetches gated by visibility, plus an identity-conditional signature + signer-stats fetch when the user is known.

**Tech Stack:** Next.js Pages Router, Tanstack Query, SWR, Supabase, `jsonwebtoken` (already a dep, used by `utils/auth.ts`/`utils/server.ts`/`utils/apiSecurity.ts`).

**Spec:** [docs/superpowers/specs/2026-05-05-ssr-nomination-hero-and-sticky-box-design.md](../specs/2026-05-05-ssr-nomination-hero-and-sticky-box-design.md)

**Testing posture:** Per user instructions — minimal. Only the JWT helper has unit tests (Task 1). Everything else is verified by `npx tsc --noEmit` plus the manual smoke test in Task 9.

---

## File Structure

**New files:**
- `utils/serverIdentity.ts` — JWT sign/verify + cookie builders. One responsibility: identity cookie I/O.
- `utils/__tests__/serverIdentity.test.ts` — JWT roundtrip + tamper rejection.

**Modified files:**
- `pages/api/v2/auth/index.ts` — set cookie on success for all login actions; add `action: "logout"` clearing path.
- `pages/api/v2/auth/web3.ts` — set cookie on success for all wallet actions.
- `utils/apiSecurity.ts` — issue cookie as side-effect when bearer is valid and cookie missing/stale.
- `lib/queryKeys.ts` — add `userSignature` and `signerStats` keys.
- `pages/_app.tsx` — `initialAuthSignal` accepts presence of `dlogos_user` as signed-in.
- `hooks/useLogout.ts` — call `/api/v2/auth { action: "logout" }`.
- `hooks/useNominationSignatures.ts` — `useSignerStats` accepts `initialData`.
- `hooks/useNominationSharesCount.ts` — already accepts `fallbackCount`; verify wiring.
- `hooks/useNominationPageViewsCount.ts` — already accepts `fallbackCount`; verify wiring.
- `hooks/usePodcastActivity.ts` — accepts `initialData` and propagates `enabled`.
- `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` — phase 1/phase 2 SSR reshape, `page_config`-gated fetches, identity-conditional signature seeding, hooks gated by visibility.

**Out of scope:** removing `dlogos_signed_in` cookie (subsumed but kept during transition); migrating other pages to use `readServerIdentity`; SSR'ing topic-chip `has_voted` state.

---

### Task 1: Identity cookie helper (`utils/serverIdentity.ts`) + essential test

**Files:**
- Create: `utils/serverIdentity.ts`
- Create: `utils/__tests__/serverIdentity.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// utils/__tests__/serverIdentity.test.ts
import {
  buildIdentityCookie,
  buildClearedIdentityCookie,
  readServerIdentity,
} from "@/utils/serverIdentity";

const ORIGINAL_SECRET = process.env.DLOGOS_USER_COOKIE_SECRET;

describe("serverIdentity", () => {
  beforeAll(() => {
    process.env.DLOGOS_USER_COOKIE_SECRET = "test-secret-for-jwt-signing";
  });

  afterAll(() => {
    if (ORIGINAL_SECRET === undefined) {
      delete process.env.DLOGOS_USER_COOKIE_SECRET;
    } else {
      process.env.DLOGOS_USER_COOKIE_SECRET = ORIGINAL_SECRET;
    }
  });

  function makeReq(cookieHeader: string | undefined) {
    return { headers: { cookie: cookieHeader } } as any;
  }

  it("roundtrips a valid identity through cookie", () => {
    const cookie = buildIdentityCookie({
      id: "p_123",
      email: "alice@example.com",
      x_handle: "@alice",
    });
    // Cookie has the form `dlogos_user=<jwt>; HttpOnly; ...` — extract the value.
    const value = cookie.split(";")[0]; // `dlogos_user=<jwt>`
    const identity = readServerIdentity(makeReq(value));
    expect(identity).toEqual({
      profile_id: "p_123",
      email: "alice@example.com",
      x_handle: "@alice",
    });
  });

  it("rejects a tampered cookie", () => {
    const cookie = buildIdentityCookie({
      id: "p_123",
      email: "alice@example.com",
      x_handle: null,
    });
    const value = cookie.split(";")[0];
    // Flip a character in the JWT body to invalidate the signature.
    const [name, jwt] = value.split("=");
    const tamperedJwt = jwt.slice(0, -3) + (jwt.slice(-3) === "AAA" ? "BBB" : "AAA");
    expect(readServerIdentity(makeReq(`${name}=${tamperedJwt}`))).toBeNull();
  });

  it("returns null when cookie is absent", () => {
    expect(readServerIdentity(makeReq(undefined))).toBeNull();
    expect(readServerIdentity(makeReq("other=1"))).toBeNull();
  });

  it("clears the cookie via Max-Age=0", () => {
    const cleared = buildClearedIdentityCookie();
    expect(cleared).toContain("dlogos_user=");
    expect(cleared).toContain("Max-Age=0");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest utils/__tests__/serverIdentity.test.ts`
Expected: FAIL with "Cannot find module" or similar.

- [ ] **Step 3: Implement the helper**

```typescript
// utils/serverIdentity.ts
import jwt from "jsonwebtoken";
import type { IncomingMessage } from "http";

const COOKIE_NAME = "dlogos_user";
const TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export type ServerIdentity = {
  profile_id: string;
  email: string;
  x_handle: string | null;
};

type ProfileLike = {
  id: string;
  email: string | null | undefined;
  x_handle: string | null | undefined;
};

function getSecret(): string {
  const secret = process.env.DLOGOS_USER_COOKIE_SECRET;
  if (!secret) {
    throw new Error("DLOGOS_USER_COOKIE_SECRET is not set");
  }
  return secret;
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const piece of header.split(";")) {
    const idx = piece.indexOf("=");
    if (idx === -1) continue;
    const k = piece.slice(0, idx).trim();
    const v = piece.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function readServerIdentity(
  req: { headers: { cookie?: string } } | IncomingMessage,
): ServerIdentity | null {
  const cookieHeader = (req.headers as { cookie?: string }).cookie;
  const cookies = parseCookieHeader(cookieHeader);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;

  try {
    const payload = jwt.verify(token, getSecret()) as {
      profile_id?: string;
      email?: string;
      x_handle?: string | null;
    };
    if (!payload.profile_id || !payload.email) return null;
    return {
      profile_id: payload.profile_id,
      email: payload.email,
      x_handle: payload.x_handle ?? null,
    };
  } catch {
    return null;
  }
}

export function buildIdentityCookie(profile: ProfileLike): string {
  if (!profile.id || !profile.email) {
    throw new Error("Cannot build identity cookie without id and email");
  }
  const token = jwt.sign(
    {
      profile_id: profile.id,
      email: profile.email,
      x_handle: profile.x_handle ?? null,
    },
    getSecret(),
    { expiresIn: TTL_SECONDS },
  );
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${TTL_SECONDS}${secure}`;
}

export function buildClearedIdentityCookie(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export const IDENTITY_COOKIE_NAME = COOKIE_NAME;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest utils/__tests__/serverIdentity.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add utils/serverIdentity.ts utils/__tests__/serverIdentity.test.ts
git commit -m "feat(auth): add server identity cookie helper"
```

---

### Task 2: Issue cookie from `/api/v2/auth` + add `logout` action

**Files:**
- Modify: `pages/api/v2/auth/index.ts` (the switch around line 566–600 + the `success` response on line 602)

The current handler's success path is `return res.status(200).json(successResponse(profileData));` at line 602. We set the cookie on the response immediately before, and add a `logout` case to the switch.

- [ ] **Step 1: Add the cookie set after the switch and add the logout case**

In `pages/api/v2/auth/index.ts`, add the import at the top (with other utility imports):

```typescript
import { buildIdentityCookie, buildClearedIdentityCookie } from "@/utils/serverIdentity";
```

Inside the switch (after the existing `case AUTH_ACTIONS.DEEP_LOGIN_EMAIL` block, before `default`), insert:

```typescript
case "logout":
  res.setHeader("Set-Cookie", buildClearedIdentityCookie());
  return res.status(200).json(successResponse({ logged_out: true }));
```

Just before the success response on line 602, set the cookie if profile data was returned:

```typescript
    if (profileData && profileData.id && profileData.email) {
      res.setHeader(
        "Set-Cookie",
        buildIdentityCookie({
          id: profileData.id,
          email: profileData.email,
          x_handle: profileData.x_handle ?? null,
        }),
      );
    }
    return res.status(200).json(successResponse(profileData));
```

- [ ] **Step 2: Allow the new action to bypass schema validation**

The current handler runs `AuthSchema.safeParse(req.body)` (line 549). Inspect `schemas/auth.ts` and add `"logout"` as a valid action discriminator with no other required fields, OR short-circuit before schema validation:

Read first: `npx grep -n "action" schemas/auth.ts | head`. If the schema is a discriminated union by `action`, add a `logout` variant with no required fields.

If adding a schema variant, in `schemas/auth.ts`:

```typescript
const LogoutSchema = z.object({ action: z.literal("logout") });
```

And include it in the union the handler validates against.

If the schema is loose enough to accept `{ action: "logout" }` already, no schema change is needed — verify by reading `schemas/auth.ts` first.

- [ ] **Step 3: Verify with curl-equivalent (manual)**

Start dev server: `npm run dev`. Sign in via the UI, then in DevTools → Application → Cookies → `localhost`, confirm `dlogos_user` appears with HttpOnly checked.

Click logout. Confirm `dlogos_user` is cleared.

- [ ] **Step 4: Commit**

```bash
git add pages/api/v2/auth/index.ts schemas/auth.ts
git commit -m "feat(auth): set/clear dlogos_user cookie from /api/v2/auth"
```

---

### Task 3: Issue cookie from `/api/v2/auth/web3`

**Files:**
- Modify: `pages/api/v2/auth/web3.ts` (success path)

- [ ] **Step 1: Mirror Task 2's cookie set on success**

Open `pages/api/v2/auth/web3.ts`, add the import:

```typescript
import { buildIdentityCookie } from "@/utils/serverIdentity";
```

Find the success-response point (the `return res.status(200).json(successResponse(...))` after the switch) and inject:

```typescript
    if (profileData && profileData.id && profileData.email) {
      res.setHeader(
        "Set-Cookie",
        buildIdentityCookie({
          id: profileData.id,
          email: profileData.email,
          x_handle: profileData.x_handle ?? null,
        }),
      );
    }
    return res.status(200).json(successResponse(profileData));
```

Note: `deep_login_wallet` may return a profile without an email yet. The `if (... && profileData.email)` guard skips cookie issuance in that case — wallet-only users won't get SSR identity until they `add_email`. That's acceptable.

- [ ] **Step 2: Commit**

```bash
git add pages/api/v2/auth/web3.ts
git commit -m "feat(auth): set dlogos_user cookie from /api/v2/auth/web3"
```

---

### Task 4: Backfill cookie in `withApiSecurity`

**Files:**
- Modify: `utils/apiSecurity.ts` (the success-return block around lines 286–290)

The middleware already runs `checkAuthentication` and returns `{ authenticated: true, user, authType }` on success. Existing logged-in users without the cookie get one issued the first time they make any authenticated request.

- [ ] **Step 1: Add a profile-lookup helper near the bottom of `apiSecurity.ts`**

Add imports at the top:

```typescript
import { readServerIdentity, buildIdentityCookie, IDENTITY_COOKIE_NAME } from "@/utils/serverIdentity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
```

Add a helper near the bottom of the file (before the trailing `/**` block at line 339):

```typescript
async function lookupProfileForCookie(authResult: {
  user?: { id?: string; email?: string };
  dynamicUserId?: string;
  email?: string;
}): Promise<{ id: string; email: string; x_handle: string | null } | null> {
  const supabase = createBackendServiceRoleClient();

  // Supabase auth: look up profile by supabase_user_id
  if (authResult.user?.id) {
    const { data } = await supabase
      .from("profiles")
      .select("id, email, x_handle")
      .eq("supabase_user_id", authResult.user.id)
      .maybeSingle();
    if (data?.id && data?.email) return { id: data.id, email: data.email, x_handle: data.x_handle ?? null };
  }

  // Dynamic auth: look up by dynamic_user_id
  if (authResult.dynamicUserId) {
    const { data } = await supabase
      .from("profiles")
      .select("id, email, x_handle")
      .eq("dynamic_user_id", authResult.dynamicUserId)
      .maybeSingle();
    if (data?.id && data?.email) return { id: data.id, email: data.email, x_handle: data.x_handle ?? null };
  }

  // Email-token auth: look up by email
  if (authResult.email) {
    const { data } = await supabase
      .from("profiles")
      .select("id, email, x_handle")
      .eq("email", authResult.email)
      .maybeSingle();
    if (data?.id && data?.email) return { id: data.id, email: data.email, x_handle: data.x_handle ?? null };
  }

  return null;
}
```

- [ ] **Step 2: Refresh the cookie when missing/stale on successful auth**

Modify the success-return block in `withApiSecurity` (lines 285–290). Before the existing `return { success: true, ... }`:

```typescript
    // Side-effect: backfill identity cookie if missing or stale.
    try {
      const existing = readServerIdentity(req);
      const supabaseEmail = authResult.user?.email;
      const tokenEmail = authResult.email;
      const expectedEmail = supabaseEmail || tokenEmail;
      const cookieMissingOrStale =
        !existing ||
        (expectedEmail && existing.email.toLowerCase() !== expectedEmail.toLowerCase());
      if (cookieMissingOrStale) {
        const profile = await lookupProfileForCookie(authResult);
        if (profile) {
          res.setHeader("Set-Cookie", buildIdentityCookie(profile));
        }
      }
    } catch (err) {
      // Best-effort — never block the request on cookie refresh failures.
      console.warn("[withApiSecurity] identity cookie refresh failed:", err);
    }

    // Return success with auth info
    return {
      success: true,
      authResult,
      clientIp,
    };
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add utils/apiSecurity.ts
git commit -m "feat(auth): backfill dlogos_user cookie via withApiSecurity"
```

---

### Task 5: `_app.tsx` reads new cookie + `useLogout` calls logout action

**Files:**
- Modify: `pages/_app.tsx` (around lines 24, 351–354)
- Modify: `hooks/useLogout.ts`

- [ ] **Step 1: Update `initialAuthSignal` to recognize `dlogos_user`**

In `pages/_app.tsx`, replace the line (around line 351–354):

```typescript
  const initialAuthSignal = typeof window === "undefined"
    ? readSignedInFromCookieHeader(cookieHeader)
    : hasSignedInCookie();
```

With one that also accepts the new cookie's presence:

```typescript
  const cookieHeaderStr = cookieHeader ?? "";
  const hasNewCookie = /(?:^|;\s*)dlogos_user=/.test(
    typeof window === "undefined" ? cookieHeaderStr : document.cookie,
  );
  const initialAuthSignal = hasNewCookie
    ? true
    : typeof window === "undefined"
      ? readSignedInFromCookieHeader(cookieHeader)
      : hasSignedInCookie();
```

This way, presence of `dlogos_user` short-circuits to "signed in" without needing to verify the JWT signature on every page (verification happens in `getServerSideProps` callers that need actual identity).

- [ ] **Step 2: Wire `useLogout` to clear the server cookie**

In `hooks/useLogout.ts`, add a fetch call between `clearCustomSession()` and `frontendAuthService.signOut()`:

```typescript
import { clearUserData } from "@/utils/userStorage";
import { frontendAuthService } from "@/services/frontendAuthService";
import { useRouter } from "next/router";
import { clearCustomSession } from "@/utils/userStorage";

const PROTECTED_ROUTE_PATTERNS = [
  /^\/petitions\/new/,
  /^\/petitions\/[^/]+\/edit/,
  /^\/petitions\/[^/]+\/schedule/,
  /^\/admin/,
];

const isProtectedRoute = (pathname: string): boolean => {
  return PROTECTED_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname));
};

export const useLogout = () => {
  const router = useRouter();

  return async () => {
    const currentPath = router.asPath;

    clearUserData();
    clearCustomSession();

    // Clear server-side identity cookie. Best-effort.
    try {
      await fetch("/api/v2/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } catch {
      // ignore — local state is already cleared
    }

    await frontendAuthService.signOut();

    if (isProtectedRoute(currentPath)) {
      router.push("/");
    }
  };
};
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add pages/_app.tsx hooks/useLogout.ts
git commit -m "feat(auth): _app.tsx reads dlogos_user; useLogout clears it"
```

---

### Task 6: Add `userSignature` query key

**Files:**
- Modify: `lib/queryKeys.ts`

- [ ] **Step 1: Add the new key**

Append to the `guestPageKeys` factory:

```typescript
  userSignature: (podcastId: string, xHandle: string, profileId: string) =>
    ["userSignature", podcastId, xHandle, profileId] as const,

  signerStats: (podcastId: string, xHandle: string, inviteCode: string) =>
    ["signerStats", podcastId, xHandle, inviteCode] as const,
```

The full file (replace `lib/queryKeys.ts` contents):

```typescript
export const guestPageKeys = {
  nomination: (slug: string, xHandle: string) =>
    ["nomination", slug, xHandle] as const,

  podcast: (slug: string) =>
    ["podcast", slug] as const,

  signatureCount: (podcastId: string, xHandle: string) =>
    ["signatureCount", podcastId, xHandle] as const,

  topTopics: (podcastId: string, xHandle: string) =>
    ["topTopics", podcastId, xHandle] as const,

  topQuestions: (podcastId: string, xHandle: string) =>
    ["topQuestions", podcastId, xHandle] as const,

  nominationMetadata: (podcastId: string, xHandle: string) =>
    ["nominationMetadata", podcastId, xHandle] as const,

  nominationMedia: (podcastId: string, xHandle: string) =>
    ["nominationMedia", podcastId, xHandle] as const,

  nominationLinks: (podcastId: string, xHandle: string) =>
    ["nominationLinks", podcastId, xHandle] as const,

  otherNominees: (podcastId: string, xHandle: string) =>
    ["otherNominees", podcastId, xHandle] as const,

  emergingPodcasts: () =>
    ["emergingPodcasts"] as const,

  userSignature: (podcastId: string, xHandle: string, profileId: string) =>
    ["userSignature", podcastId, xHandle, profileId] as const,

  signerStats: (podcastId: string, xHandle: string, inviteCode: string) =>
    ["signerStats", podcastId, xHandle, inviteCode] as const,
} as const;
```

- [ ] **Step 2: Commit**

```bash
git add lib/queryKeys.ts
git commit -m "feat(nomination): add userSignature and signerStats query keys"
```

---

### Task 7: Reshape nomination `getServerSideProps` — phase 1 (page_config first), identity, and gated phase 2

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (lines 631–958, the `getServerSideProps` function)

The current SSR fetches happen across two `Promise.allSettled` blocks (topics+questions, then a 5-tuple including metadata). We restructure so `page_config` is known before the gated phase 2.

- [ ] **Step 1: Move metadata fetch into phase 1 and add identity read**

Modify the user-path body of `getServerSideProps`. Replace the section starting at "── REAL USER PATH" (around line 812) with the new shape below. (The phase before "── REAL USER PATH" — bot detection, podcast fetch, nomination fetch, signature count, custom title — stays unchanged.)

Find this comment:

```typescript
    // ── REAL USER PATH: prefetch all data into Tanstack QueryClient ──
```

Replace everything from that line down to (but not including) the `} catch (error) {` block at line 943, with:

```typescript
    // ── REAL USER PATH: prefetch all data into Tanstack QueryClient ──
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: 60_000 } },
    });

    // Seed already-fetched data (avoids redundant DB round-trips)
    queryClient.setQueryData(guestPageKeys.podcast(slug), sanitizeForSerialization(podcast));
    queryClient.setQueryData(
      guestPageKeys.nomination(slug, formattedHandle),
      sanitizeForSerialization(nomination),
    );
    queryClient.setQueryData(
      guestPageKeys.signatureCount(podcast.id, formattedHandle),
      signatureCount,
    );
    queryClient.setQueryData(
      guestPageKeys.topTopics(podcast.id, formattedHandle),
      sanitizeForSerialization(initialTopics),
    );
    queryClient.setQueryData(
      guestPageKeys.topQuestions(podcast.id, formattedHandle),
      sanitizeForSerialization(initialQuestions),
    );

    // Phase 1: read identity (local — no I/O) and fetch metadata (carries page_config).
    const identity = readServerIdentity(req);
    const metadataResult = await supabase
      .from("podcast_nomination_metadata")
      .select("why_this_matters, hook, custom_title, sources, page_config")
      .eq("podcast_id", podcastData.id)
      .eq("x_handle", formattedHandle)
      .single();

    // Seed metadata regardless of fetch error (PGRST116 = no row, treat as null).
    if (!metadataResult.error || (metadataResult.error as any).code === "PGRST116") {
      queryClient.setQueryData(
        guestPageKeys.nominationMetadata(podcast.id, formattedHandle),
        sanitizeForSerialization(metadataResult.data || null),
      );
    }

    const pageConfig: NominationPageConfig | null =
      (metadataResult.data?.page_config as NominationPageConfig | null) ?? null;

    // Compute visibility once for use in both gating and render.
    const isVisible = (sectionId: string, fallback: boolean): boolean =>
      isSectionVisible(pageConfig?.sections, sectionId, fallback);

    const showStats = isVisible("stats", defaultVisibilityFor("stats"));
    const showActivityChiron = isVisible("activity_chiron", defaultVisibilityFor("activity_chiron"));
    const showSupporters = isVisible("supporters", defaultVisibilityFor("supporters"));
    const showShape = isVisible("shape", defaultVisibilityFor("shape"));
    const showContext = isVisible("context", defaultVisibilityFor("context"));
    const showDeepDive = isVisible("deep_dive", defaultVisibilityFor("deep_dive"));

    // Phase 2: gated fetches. Cheap fetches (<200ms) always run; heavier ones gate.
    const [
      mediaResult,
      linksResult,
      otherNomineesResult,
      emergingPodcastsResult,
      sharesCountResult,
      pageViewsCountResult,
      activitiesResult,
      userSignatureResult,
    ] = await Promise.allSettled([
      // Media (gated by context section)
      showContext
        ? supabase
            .from("podcast_embedded_media")
            .select("*")
            .eq("podcast_id", podcastData.id)
            .eq("x_handle", formattedHandle)
            .eq("status", "approved")
            .eq("show_on_nomination", true)
            .eq("asset_type", "media")
            .order("order", { ascending: true })
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),

      // Deep-dive links (gated)
      showDeepDive
        ? supabase
            .from("podcast_embedded_media")
            .select("*")
            .eq("podcast_id", podcastData.id)
            .eq("x_handle", formattedHandle)
            .eq("status", "approved")
            .eq("show_on_nomination", true)
            .eq("asset_type", "link")
            .order("order", { ascending: true })
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),

      // Other nominees (always — footer card)
      supabase.rpc("get_podcast_nomination_votes", {
        p_podcast_id: podcast.id,
        p_group_by_voter: false,
        p_nominations_per_page: 15,
        p_include_podcast: false,
        p_include_votes: false,
      }),

      // Emerging podcasts (always — footer card)
      supabase
        .from("podcasts")
        .select("id, name, slug, image_url, description")
        .gt("spotify_rank", 0)
        .order("spotify_rank")
        .limit(15),

      // Shares count (gated by stats)
      showStats
        ? fetch(
            `${process.env.NEXT_PUBLIC_SITE_URL || ""}/api/v2/nomination-shares/count?podcast_id=${podcast.id}&x_handle=${encodeURIComponent(formattedHandle)}`,
          )
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),

      // Page views count (gated by stats)
      showStats
        ? fetch(
            `${process.env.NEXT_PUBLIC_SITE_URL || ""}/api/v2/nomination-page-views/count?podcast_id=${podcast.id}&x_handle=${encodeURIComponent(formattedHandle)}`,
          )
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),

      // Activities (gated by activity_chiron)
      showActivityChiron
        ? supabase.rpc("get_podcast_activity", {
            p_podcast_id: podcast.id,
            p_speaker_x_handle: formattedHandle.replace(/^@/, "").toLowerCase(),
            p_limit: 30,
          })
        : Promise.resolve({ data: [], error: null }),

      // Identity-conditional: this user's signature row
      identity
        ? supabase
            .from("nomination_signatures")
            .select("*")
            .eq("podcast_id", podcast.id)
            .ilike("x_handle", formattedHandle.replace(/^@/, ""))
            .or(`signer_id.eq.${identity.profile_id},email.eq.${identity.email}`)
            .order("created_at", { ascending: true })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
```

Note: `get_podcast_activity` is the assumed name backing `usePodcastActivity` (the hook calls `/api/v2/podcasts/{id}/activity`). If that endpoint internally hits a different RPC, swap to that RPC name. Verify by reading `pages/api/v2/podcasts/[id]/activity.ts` before running this task.

- [ ] **Step 2: Seed phase-2 results into the QueryClient**

Continue inside `getServerSideProps` after the `Promise.allSettled` block:

```typescript
    // Seed embedded media
    if (mediaResult.status === "fulfilled" && !(mediaResult.value as any).error) {
      queryClient.setQueryData(
        guestPageKeys.nominationMedia(podcast.id, formattedHandle),
        sanitizeForSerialization((mediaResult.value as any).data || []),
      );
    }

    // Seed deep dive links
    if (linksResult.status === "fulfilled" && !(linksResult.value as any).error) {
      queryClient.setQueryData(
        guestPageKeys.nominationLinks(podcast.id, formattedHandle),
        sanitizeForSerialization((linksResult.value as any).data || []),
      );
    }

    // Seed other nominees
    if (otherNomineesResult.status === "fulfilled" && !otherNomineesResult.value.error) {
      const filtered = ((otherNomineesResult.value.data as PodcastNomination[]) || [])
        .filter((nom) => nom.x_handle?.toLowerCase() !== formattedHandle.toLowerCase())
        .slice(0, 10);
      queryClient.setQueryData(
        guestPageKeys.otherNominees(podcast.id, formattedHandle),
        sanitizeForSerialization(filtered),
      );
    }

    // Seed emerging podcasts
    if (emergingPodcastsResult.status === "fulfilled" && !emergingPodcastsResult.value.error) {
      const podcasts = ((emergingPodcastsResult.value.data as PodcastBase[]) || [])
        .filter((p) => p.id !== podcast.id)
        .slice(0, 10)
        .map((p) => ({ ...p, image_url: getProxiedImageUrl(p.image_url) }));
      queryClient.setQueryData(
        guestPageKeys.emergingPodcasts(),
        sanitizeForSerialization(podcasts),
      );
    }

    // Phase-2 SSR seeds will flow as props (not into QueryClient) so the hooks
    // can pick them up via fallbackData. We pass them on the page props below.
    const ssrSharesCount =
      sharesCountResult.status === "fulfilled" && (sharesCountResult.value as any)?.data?.count != null
        ? Number((sharesCountResult.value as any).data.count)
        : 0;
    const ssrPageViewsCount =
      pageViewsCountResult.status === "fulfilled" && (pageViewsCountResult.value as any)?.data?.count != null
        ? Number((pageViewsCountResult.value as any).data.count)
        : 0;
    const ssrActivities =
      activitiesResult.status === "fulfilled" && !(activitiesResult.value as any).error
        ? ((activitiesResult.value as any).data || [])
        : [];

    // Identity-conditional: seed user signature, then conditionally fetch signer stats.
    const userSignatureRow =
      userSignatureResult.status === "fulfilled" && !(userSignatureResult.value as any).error
        ? ((userSignatureResult.value as any).data ?? null)
        : null;

    if (identity) {
      queryClient.setQueryData(
        guestPageKeys.userSignature(podcast.id, formattedHandle, identity.profile_id),
        sanitizeForSerialization(userSignatureRow),
      );
    }

    // If user has a signature, fetch their signer stats too (one extra RPC).
    if (userSignatureRow?.invite_code) {
      const { data: stats, error: statsErr } = await supabase.rpc(
        "get_signer_stats",
        {
          p_podcast_id: podcast.id,
          p_x_handle: formattedHandle,
          p_invite_code: userSignatureRow.invite_code,
        },
      );
      if (!statsErr && stats) {
        queryClient.setQueryData(
          guestPageKeys.signerStats(podcast.id, formattedHandle, userSignatureRow.invite_code),
          sanitizeForSerialization(stats),
        );
      }
    }

    return {
      props: {
        isBotRequest: false,
        seoProps,
        dehydratedState: dehydrate(queryClient),
        ssrSharesCount,
        ssrPageViewsCount,
        ssrActivities: sanitizeForSerialization(ssrActivities),
        ssrUserSignature: sanitizeForSerialization(userSignatureRow),
        error: null,
      },
    };
```

Note: `get_signer_stats` is the assumed RPC name backing `useSignerStats`. Verify by reading `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/stats.ts` and using whichever RPC/function the API route calls. If it's not an RPC but inline SQL, replicate the same query here.

Also: `showSupporters` and `showShape` are computed but NOT used in phase 2 — supporters list comes via `useNominationSignatures` (already paginated client-side), and topics/questions are already prefetched in the existing pre-`REAL USER PATH` block (lines 744–776). They feed the `enabled` flags on the client side in Task 8.

- [ ] **Step 3: Update the `GuestPageProps` type and the import for `readServerIdentity`**

Add the import at the top of the file (with other utility imports):

```typescript
import { readServerIdentity } from "@/utils/serverIdentity";
import { isSectionVisible } from "@/components/nomination/isSectionVisible"; // already imported
import { defaultVisibilityFor } from "@/lib/nomination/defaults"; // already imported
```

Update `GuestPageProps` (around line 579–589) to include the new SSR seeds:

```typescript
type GuestPageProps =
  | {
      isBotRequest: true;
      seoProps: BotSEOProps;
    }
  | {
      isBotRequest: false;
      seoProps: BotSEOProps;
      dehydratedState: DehydratedState;
      ssrSharesCount: number;
      ssrPageViewsCount: number;
      ssrActivities: any[]; // typed as PodcastActivity[] once imported in the page
      ssrUserSignature: any | null; // typed as NominationSignature | null
      error: string | null;
    };
```

Update the catch-block fallback near line 945–957 to include the new fields:

```typescript
  } catch (error) {
    console.error("[getServerSideProps] Unexpected error:", { slug, xHandle, error });
    return {
      props: {
        isBotRequest: false,
        seoProps: {
          podcast: null,
          nominee: null,
          fallbackSignaturesCount: 0,
        },
        dehydratedState: dehydrate(new QueryClient()),
        ssrSharesCount: 0,
        ssrPageViewsCount: 0,
        ssrActivities: [],
        ssrUserSignature: null,
        error: error instanceof Error ? error.message : "Failed to load page data",
      },
    };
  }
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: clean. Fix any type mismatches (likely around the `any` casts on `*.value`).

- [ ] **Step 5: Commit**

```bash
git add pages/podcasts/[slug]/guests/[xHandle]/index.tsx
git commit -m "feat(nomination): SSR identity + page_config-gated phase-2 fetches"
```

---

### Task 8: Wire SSR seeds into client hooks and the `hasSigned` derivation

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (the `GuestUserPage` body)
- Modify: `hooks/useNominationSignatures.ts` (`useSignerStats`)
- Modify: `hooks/usePodcastActivity.ts` (accept `initialData`)

- [ ] **Step 1: Extend `useSignerStats` to accept `initialData`**

In `hooks/useNominationSignatures.ts`, modify `useSignerStats` (around line 287):

```typescript
export function useSignerStats(
  podcastId: string | undefined,
  xHandle: string | undefined,
  inviteCode: string | undefined,
  initialData?: SignerStats | null,
) {
  const apiUrl =
    podcastId && xHandle && inviteCode
      ? `/api/v2/podcasts/${podcastId}/nominations/${xHandle.replace(/^@/, "")}/signatures/stats?invite_code=${inviteCode}`
      : null;

  const { data, error, isLoading, mutate } = useSWR<{ success: boolean; data: SignerStats }>(
    apiUrl,
    statsFetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
      fallbackData: initialData ? { success: true, data: initialData } : undefined,
    },
  );

  return {
    stats: data?.data || initialData || null,
    isLoading,
    error,
    mutate,
  };
}
```

- [ ] **Step 2: Extend `usePodcastActivity` to accept `initialData`**

In `hooks/usePodcastActivity.ts`:

```typescript
interface UsePodcastActivityOptions {
  podcastId?: string;
  limit?: number;
  enabled?: boolean;
  speakerXHandle?: string;
  initialData?: PodcastActivity[];
}

export function usePodcastActivity({
  podcastId,
  limit = 30,
  enabled = true,
  speakerXHandle,
  initialData,
}: UsePodcastActivityOptions) {
  const activityUrl = useMemo(() => {
    if (!enabled || !podcastId) return null;
    const params = new URLSearchParams({ limit: String(limit) });
    if (speakerXHandle) {
      params.set("speaker_x_handle", speakerXHandle.replace(/^@/, "").toLowerCase());
    }
    return `/api/v2/podcasts/${podcastId}/activity?${params}`;
  }, [enabled, podcastId, limit, speakerXHandle]);

  const { data, error, isLoading, mutate } = useSWR<PodcastActivity[]>(
    activityUrl,
    fetcher,
    {
      revalidateOnFocus: false,
      refreshInterval: 60000,
      fallbackData: initialData,
    },
  );

  return {
    activities: data || initialData || [],
    isLoading,
    error,
    mutate,
  };
}
```

- [ ] **Step 3: Use SSR seeds in `GuestUserPage`**

In `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, update the `GuestUserPage` destructure (around line 1105–1108) to receive the new props:

```typescript
function GuestUserPage({
  seoProps,
  ssrSharesCount,
  ssrPageViewsCount,
  ssrActivities,
  ssrUserSignature,
  error,
}: Extract<GuestPageProps, { isBotRequest: false }>) {
```

Find the existing `useNominationSharesCount` call in the file and pass `fallbackCount: ssrSharesCount`. Find `useNominationPageViewsCount` and pass `fallbackCount: ssrPageViewsCount`. Find `usePodcastActivity` and pass `initialData: ssrActivities`.

Use grep to locate these:

```bash
grep -n "useNominationSharesCount\|useNominationPageViewsCount\|usePodcastActivity" pages/podcasts/\[slug\]/guests/\[xHandle\]/index.tsx
```

For each, add the new option. Example for `useNominationSharesCount`:

```typescript
const { count: sharesCount } = useNominationSharesCount({
  podcast_id: podcast?.id,
  x_handle: formattedXHandle ?? undefined,
  fallbackCount: ssrSharesCount,
});
```

- [ ] **Step 4: Use SSR seed for `userSignature` in `hasSigned` derivation**

Find the `userSignature` `useMemo` block (around line 1686–1702) and prepend a check for the SSR seed:

```typescript
  const userSignature = useMemo(() => {
    // SSR-seeded — wins on first paint when identity was known server-side.
    if (ssrUserSignature) return ssrUserSignature;

    // 1. Check by user ID (most reliable for logged-in users)
    if (userInfo?.id) {
      const bySigner = signatures.find(s => s.signer_id === userInfo.id);
      if (bySigner) return bySigner;
    }
    // 2. Check by email (fallback for older signatures)
    if (userInfo?.email) {
      const byEmail = signatures.find(s => s.email === userInfo.email);
      if (byEmail) return byEmail;
    }
    // 3. Check by stored invite_code (anonymous/soft signers)
    if (localInviteCode) {
      return signatures.find(s => s.invite_code === localInviteCode);
    }
    return null;
  }, [ssrUserSignature, signatures, userInfo?.id, userInfo?.email, localInviteCode]);
```

Find the `useSignerStats` call (around line 1729–1733) and look up the SSR-seeded value from the QueryClient using the new key, or pass it directly. Easiest: use `useQuery` with the same key to read the seeded value, then pass to `useSignerStats` as `initialData`:

```typescript
  // Pull SSR-seeded signer stats (if any) from the cache.
  const { data: ssrSignerStats } = useQuery<SignerStats | null>({
    queryKey: guestPageKeys.signerStats(
      podcast?.id ?? "",
      formattedXHandle ?? "",
      effectiveSignatureData?.invite_code ?? "",
    ),
    queryFn: () => Promise.resolve(null),
    enabled: false,
  });

  const { stats: signerStats } = useSignerStats(
    podcastId || undefined,
    speakerXHandle || undefined,
    effectiveSignatureData?.invite_code,
    ssrSignerStats ?? undefined,
  );
```

`SignerStats` type is exported from `useNominationSignatures.ts` — import it if not already:

```typescript
import { useNominationSignatures, useSignerStats, type SignerStats } from "@/hooks/useNominationSignatures";
```

Make sure the export is added in `hooks/useNominationSignatures.ts`:

```typescript
// Change "interface SignerStats" to "export interface SignerStats" near line 44.
export interface SignerStats { ... }
```

- [ ] **Step 5: Gate hidden-section client fetches**

Find the `useTopics` and `useEmbeddedMedia` etc. hooks in the page and add `enabled` flags tied to visibility. The page already has a `resolvedSections` array; the visibility flags `showStats`, `showActivityChiron`, etc. need to be computed in the component body too (currently they're computed inside JSX via `isSectionVisible`). Lift them once at the top:

Find where `localPageConfig` is set (around line 1349–1354) and add right after:

```typescript
  const showStatsClient = isSectionVisible(localPageConfig?.sections, "stats", defaultVisibilityFor("stats"));
  const showActivityChironClient = isSectionVisible(
    localPageConfig?.sections,
    "activity_chiron",
    defaultVisibilityFor("activity_chiron"),
  );
  const showContextClient = isSectionVisible(localPageConfig?.sections, "context", defaultVisibilityFor("context"));
  const showDeepDiveClient = isSectionVisible(localPageConfig?.sections, "deep_dive", defaultVisibilityFor("deep_dive"));
```

Then pass `enabled: showActivityChironClient` to `usePodcastActivity`, `enabled: showContextClient` to `useEmbeddedMedia` (if it accepts an `enabled` flag — verify by reading `hooks/useEmbeddedMedia.ts`; if not, leave as-is for this round to keep scope tight). Same for shares/page views: most cheap, can stay always-on.

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 7: Commit**

```bash
git add hooks/useNominationSignatures.ts hooks/usePodcastActivity.ts pages/podcasts/[slug]/guests/[xHandle]/index.tsx
git commit -m "feat(nomination): wire SSR seeds into client hooks and hasSigned"
```

---

### Task 9: Smoke test + `npx tsc --noEmit` clean

**Files:** none new

The plan's only required tests are the JWT roundtrip from Task 1. Everything else is verified by manual smoke and type checks.

- [ ] **Step 1: Type check**

```bash
npx tsc --noEmit
```

Expected: clean. Fix any errors before proceeding.

- [ ] **Step 2: Add the env var locally**

Add to `.env.local` (DO NOT commit):

```
DLOGOS_USER_COOKIE_SECRET=dev-only-rotate-this-before-prod-aaaa-bbbb-cccc-dddd
```

For production, set the secret in Vercel project env (or wherever production env vars live) before deploy. Coordinate with the team to confirm rotation procedure.

- [ ] **Step 3: Manual smoke**

Run `npm run dev` and walk through each state in a fresh browser profile (or DevTools "Clear site data") for each:

**State A — logged out:**
1. Navigate to `/podcasts/<slug>/guests/<xHandle>` for any nomination.
2. Hero renders title + speaker/podcast images on first paint.
3. Right-side sticky shows the unsigned `Sign Now` form.
4. DevTools → Application → Cookies: no `dlogos_user`. Both `dlogos_signed_in` and `dlogos_user` absent.

**State B — logged in, hasn't signed this nomination:**
1. Sign in with email OTP on a different page.
2. DevTools → Cookies: confirm `dlogos_user` is present, HttpOnly checked, no JS readable.
3. Navigate to a nomination this email has NOT signed.
4. Sticky box renders the unsigned form **with name and email pre-filled** on first paint. No flicker from "Sign Now" → "Shape this episode."

**State C — logged in, has signed this nomination:**
1. Sign that nomination.
2. Hard-refresh the page.
3. Sticky box renders the **signed card** (showing signature number + signer stats) on first paint. No "Sign Now" briefly visible.

**State D — logout transition:**
1. Click logout.
2. DevTools → Cookies: `dlogos_user` is gone (Max-Age=0 expired it).
3. Navigate back to a nomination — should render unsigned state on first paint.

**State E — page_config gating:**
1. As an admin, hide the `activity_chiron` section in the page config editor.
2. Hard-refresh the nomination page.
3. SSR should not fetch activities. Confirm via Vercel logs or by adding a `console.log` temporarily inside the gated branch.

If any state fails, fix before claiming done.

- [ ] **Step 4: Commit final docs touchup if needed and merge**

If anything in the plan was wrong (RPC names, hook locations), correct it inline so future plan readers don't trip over the same issue. Then:

```bash
git status
# If clean, no commit needed.
```

---

## Self-Review

**Spec coverage:**
- Cookie helper, sign/verify, clear → Task 1.
- Issuance from `/api/v2/auth` (login + logout action) → Task 2.
- Issuance from `/api/v2/auth/web3` → Task 3.
- Backfill via `withApiSecurity` → Task 4.
- `_app.tsx` `initialAuthSignal` recognizes new cookie → Task 5.
- Logout clears cookie → Task 5.
- New query keys → Task 6.
- `getServerSideProps` reshape with phase 1 / phase 2 + page_config gating + identity-conditional signature → Task 7.
- Stats SSR (shares + page views) → Task 7 (phase 2).
- Activity chiron SSR → Task 7 (phase 2).
- Hooks accept SSR seeds → Task 8.
- `hasSigned` correct on first paint → Task 8.
- Hidden-section client fetches gated → Task 8 step 5.
- Manual smoke covering 5 states → Task 9.
- JWT roundtrip + tamper rejection test → Task 1.

**Placeholder scan:** No "TBD" / "implement later" in any step. Two assumptions called out explicitly with verification instructions: the `get_podcast_activity` RPC name (Task 7 step 1) and the `get_signer_stats` RPC name (Task 7 step 2) — both with "verify by reading the API route" instructions before running.

**Type consistency:** `SignerStats` exported from `useNominationSignatures.ts` and consumed in the page (Task 8 step 4 makes this explicit). `ServerIdentity` defined in `serverIdentity.ts`, consumed only in `getServerSideProps`. `IDENTITY_COOKIE_NAME` exported but unused outside the helper — kept for symmetry with potential future consumers.
