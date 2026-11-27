"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { guard } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { getViewerAccount } from "@/services/profiles";
import { loadSidebarFavorites } from "./favorites";
import { loadUnreadNotificationCount, viewerDisplay } from "./reads";
import { readSessionViewer } from "./session";
import { identitySecondsLeft } from "@/utils/serverIdentity";
import type { ShellViewer } from "./types";

/** Seconds the request's identity has left: the lifetime the browser gives a hint it repairs. */
async function sessionSecondsLeft(): Promise<number> {
  return identitySecondsLeft({ headers: { cookie: (await cookies()).toString() } });
}

/**
 * THE VIEWER, for the browser: the one place the shell (and a page built at deploy) learns who is
 * looking. `ViewerProvider` calls it after hydration only when the hint says signed in (and again
 * on sign-in, sign-out and favourite changes, by the same rule), so no shell or static page render
 * reads the session and a signed-out visitor makes no call (CLAUDE.md §3 rule 5,
 * docs/playbooks/caching.md §3). It only changes what is shown: every action that writes
 * authorizes on its own. A page outside the shell asks `loadSignedInAction` instead.
 *
 * `guard`: a per-viewer rate limit (a refusal rejects, so the browser keeps what it shows and the
 * hint is left alone) and the identity cookie. The account is `services/profiles`
 * `getViewerAccount`; a failed read draws the chrome from the cookie alone (reported by
 * `callService`). `favoritesOf` names the browser's kept copy of the sidebar favourites (whose
 * and its stamp): when it is this viewer's and still current, the lists are not read again
 * (`favorites.ts`). It only saves a read; it never selects whose favourites are read.
 */
const ViewerInput = z.object({
  favoritesOf: z.object({ profileId: z.string().max(64), stamp: z.string().max(512) }).optional(),
});

export async function loadViewerAction(raw: unknown = {}): Promise<ShellViewer> {
  const { input, viewer } = await guard(raw, { schema: ViewerInput, limit: { key: "viewer", max: 120, by: "viewer" } });
  if (!viewer) return { signedIn: false };
  const known = input.favoritesOf?.profileId === viewer.profile_id ? input.favoritesOf.stamp : null;
  // Started first: the sidebar's slowest read runs beside the account and the bell.
  const favorites = loadSidebarFavorites(viewer.profile_id, known).catch((error) => {
    console.error("[viewer] favorites failed", error);
    return { stamp: null, items: [] };
  });
  const { isAdmin, viewAsFan } = await readSessionViewer();
  const profile = await callService(getViewerAccount, { profileId: viewer.profile_id }).then(
    (r) => r.data,
    () => null,
  );
  const supabaseUserId = profile?.supabase_user_id ?? null;
  return {
    signedIn: true,
    profileId: viewer.profile_id,
    isAdmin,
    viewAsFan,
    display: viewerDisplay(profile, viewer),
    supabaseUserId,
    unread: supabaseUserId ? await loadUnreadNotificationCount(viewer.profile_id) : 0,
    favorites,
    sessionSecondsLeft: await sessionSecondsLeft(),
  };
}

/**
 * Only whether a session exists, as the seconds it has left (0: signed out): for a page outside the
 * shell that shows nothing of the viewer but must correct the layout hint (`AuthHintCheck`). `guard`
 * reads the identity cookie without requiring it, under a per-viewer limit (a refusal rejects, so
 * the hint is left alone); no service, no database read.
 */
export async function loadSignedInAction(): Promise<number> {
  const { viewer } = await guard({}, { schema: z.object({}), limit: { key: "signed-in", max: 120, by: "viewer" } });
  return viewer ? Math.max(1, await sessionSecondsLeft()) : 0;
}
