import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { readServerIdentity, type ServerIdentity } from "@/utils/serverIdentity";
import { isDLogosEmail } from "@/utils/utils";
import { viewAsFanFromCookies } from "@/lib/admin/viewAsFanCookie";
import { promptDismissedIn } from "@/app/_shared/onboarding/promptDismissal";
import { pageViewerOf, type PageViewerIdentity } from "./holes";

export interface SessionViewer {
  identity: ServerIdentity | null;
  isAdmin: boolean;
  /** "View as a fan" is on (lib/admin/viewAsFan). */
  viewAsFan: boolean;
  /** This account said "Not now" to the favorites prompt in this browser (`onboarding/promptDismissal`). */
  favoritesPromptDismissed: boolean;
}

/**
 * The verified viewer from the identity cookie, read once per request. Server Actions, and a
 * detail page's viewer holes (`slots.tsx`, inside their own `<Suspense>`); no layout, shell,
 * built-at-deploy page or metadata render reads the session (CLAUDE.md §3 rule 5;
 * `noServerSession.test.ts`).
 *
 * Request time only: `connection()` before the token is verified. Next's runtime prerender (the
 * per-URL save after a first visit, a runtime prefetch) resolves the cookie store, and verifying
 * the token reads the clock (its expiry), which aborts that prerender ("used `Date.now()` while
 * prerendering") and discards the save. Every session read in a render comes through here.
 * The cookie store is awaited first on purpose: the build prerender still sees the route read
 * cookies, so its prefetch hints stay as they were (docs/playbooks/caching.md §1, §7).
 */
export const readSessionViewer = cache(async (): Promise<SessionViewer> => {
  const store = await cookies();
  await connection();
  const cookie = store.toString();
  const identity = readServerIdentity({ headers: { cookie } });
  return {
    identity,
    isAdmin: !!(identity?.email && isDLogosEmail(identity.email)),
    viewAsFan: !!identity && viewAsFanFromCookies(cookie),
    favoritesPromptDismissed: !!identity && promptDismissedIn(cookie, identity.profile_id),
  };
});

/** The signed-in viewer, as a page model carries it, or null (Server Actions). */
export async function readPageViewer(): Promise<PageViewerIdentity | null> {
  return pageViewerOf(await readSessionViewer());
}
