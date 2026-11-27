"use client";

import { createContext, startTransition, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AUTH_HINT_COOKIE, readAuthHint } from "@/utils/authHint";
import { getUserInfo } from "@/utils/userStorage";
import {
  FAVORITES_CHANGED_EVENT,
  KOL_FAVORITES_UPDATED_EVENT,
  NOMINATION_FAVORITES_UPDATED_EVENT,
  PODCAST_FAVORITES_UPDATED_EVENT,
} from "@/constants/favoritesEvents";
import { loadSignedInAction, loadViewerAction } from "@/app/_shared/lib/viewer/actions";
import { VIEWER_REFRESH_EVENT, type ViewerRefresh } from "@/app/_shared/lib/viewer/refresh";
import type { SignedInViewer, ViewerStatus } from "@/app/_shared/lib/viewer/types";
import {
  KEPT_VIEWER_ATTR,
  KEPT_VIEWER_KEY,
  SIDEBAR_FAVORITE_PATCH_EVENT,
  applyFavoritePatch,
  favoritesClaim,
  forgetKeptViewer,
  isKeptFresh,
  keepChrome,
  keptAsViewer,
  keptOwner,
  patchKeptFavorites,
  readKeptViewer,
  resolveFavorites,
  type KeptChrome,
  type SidebarFavoritePatch,
} from "./keptViewer";

type ViewerState = { status: ViewerStatus; viewer: SignedInViewer | null };

const PENDING: ViewerState = { status: "pending", viewer: null };
const OUT: ViewerState = { status: "out", viewer: null };
const ViewerContext = createContext<ViewerState>(PENDING);

/** Who is looking: `pending` (the static HTML's state) until the hint says signed out, the browser
 *  tier's kept copy is drawn, or `loadViewerAction` answers a hinted signed-in visitor. `in` from the
 *  kept copy is what this browser last confirmed, not a check: every action authorizes on its own. */
export function useViewer(): ViewerState {
  return useContext(ViewerContext);
}

/** Favourite writers fire these; a burst of toggles becomes one read of the sidebar's list. */
const FAVORITE_EVENTS = [PODCAST_FAVORITES_UPDATED_EVENT, KOL_FAVORITES_UPDATED_EVENT, NOMINATION_FAVORITES_UPDATED_EVENT, FAVORITES_CHANGED_EVENT];
const FAVORITES_DEBOUNCE_MS = 800;

/**
 * Brings the layout hint in line with the session: `html[data-auth]` (the frame) and the readable
 * hint cookie, when they disagree (docs/playbooks/caching.md §3). `secondsLeft` is the session's
 * answer (the identity's remaining lifetime; 0 signed out): a repaired hint ends with the identity.
 */
function syncAuthHint(secondsLeft: number) {
  const signedIn = secondsLeft > 0;
  const html = document.documentElement;
  const want = signedIn ? "in" : "out";
  if (html.getAttribute("data-auth") !== want) html.setAttribute("data-auth", want);
  if (signedIn === readAuthHint()) return;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = signedIn
    ? `${AUTH_HINT_COOKIE}=1; Path=/; SameSite=Lax; Max-Age=${secondsLeft}${secure}`
    : `${AUTH_HINT_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}

/** The browser's stored user (its sign-in): only its own kept copy may be drawn. */
function storedOwner(): string | null {
  return getUserInfo()?.id ?? null;
}

/** sessionStorage: this session already asked whether a hint-less visitor is signed in. */
export const HINT_REPAIR_KEY = "dlogos_hint_repair_asked";

/**
 * The hint repair (it was the proxy's): no hint, but this browser holds a signed-in user (a session
 * from before the hint, or a hint the browser dropped). Asked once per session, so a signed-out
 * visitor with a stale stored user costs one call per session, and one without costs none.
 */
function shouldRepairHint(): boolean {
  try {
    if (sessionStorage.getItem(HINT_REPAIR_KEY) === "1" || !getUserInfo()) return false;
    sessionStorage.setItem(HINT_REPAIR_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

/**
 * THE VIEWER IN THE BROWSER, for the shell and the pages built at deploy: mounted once by the
 * shell (and by a standalone flow that needs it). The static HTML is the same for every visitor.
 * After hydration, a visitor the hint says is signed out is `out` at once, with no request: the
 * hint is set and cleared with the identity cookie, so it is almost never wrong that way: the one
 * exception, a signed-in session without the hint, is asked once per session when this browser
 * holds a stored user (`shouldRepairHint`), and the answer sets the hint. A hinted
 * signed-in visitor's slots show skeletons while the one viewer action answers (the stale case: a
 * session that expired or was revoked), which also corrects the frame. It asks again on a sign-in
 * or sign-out (`refreshViewer({ shell: true })`) and after favourite changes, by the same rule.
 * The browser tier (`keptViewer.ts`, docs/playbooks/caching.md "browser tier"): before the first
 * paint after hydration, a hinted visitor's last answer, kept in this browser for its profile, is
 * drawn at once (no skeleton, no wait); the call then revalidates it and the answer replaces it,
 * unless the kept answer is younger than `VIEWER_STALE_MS` (a reload right after another load).
 * The kept favourites are claimed while fresh, so the server skips the lists when they are
 * current. A signed-out hint or answer, a sign-out, an answer for someone else, or another tab
 * signing out or switching user drops it. Detail pages read their own viewer state on the server
 * (`lib/viewer/slots.tsx`).
 */
export function ViewerProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ViewerState>(PENDING);
  const shownOwner = useRef<string | null>(null);

  useEffect(() => {
    shownOwner.current = state.viewer?.profileId ?? null;
  }, [state]);

  // Before the first paint after hydration: the kept copy, while the hint says signed in.
  useLayoutEffect(() => {
    const kept = readAuthHint() ? readKeptViewer(storedOwner()) : null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot restore from browser storage before paint; the initial state must equal the static HTML
    if (kept) setState({ status: "in", viewer: keptAsViewer(kept) });
    else document.documentElement.removeAttribute(KEPT_VIEWER_ATTR);
  }, []);

  useEffect(() => {
    let latest = 0;
    let disposed = false;
    /** `fresh`: the page load may skip the call while the kept answer is younger than its stale
     *  time; a sign-in, sign-out, favourite change or another tab always asks. */
    const load = ({ fresh = false }: { fresh?: boolean } = {}) => {
      const call = ++latest;
      if (!readAuthHint()) {
        // Signed out: no viewer call, unless the hint needs repairing.
        syncAuthHint(0);
        forgetKeptViewer();
        startTransition(() => setState(OUT));
        if (!shouldRepairHint()) return;
      }
      const kept = readKeptViewer(storedOwner());
      if (fresh && kept && isKeptFresh(kept)) return;
      loadViewerAction(favoritesClaim(kept)).then(
        (answer) => {
          if (disposed || call !== latest) return;
          syncAuthHint(answer.signedIn ? Math.max(1, answer.sessionSecondsLeft ?? 0) : 0);
          if (!answer.signedIn) {
            forgetKeptViewer();
            startTransition(() => setState(OUT));
            return;
          }
          const { profileId } = answer;
          const mine = kept?.profileId === profileId ? kept : null;
          // Another viewer's copy (a user switch) is dropped, never shown again.
          if (kept && !mine) forgetKeptViewer();
          const chrome: KeptChrome = {
            isAdmin: answer.isAdmin,
            viewAsFan: answer.viewAsFan,
            display: answer.display,
            supabaseUserId: answer.supabaseUserId,
            unread: answer.unread,
          };
          keepChrome(profileId, chrome, mine?.favorites ?? null);
          const favorites = resolveFavorites(profileId, answer.favorites, mine);
          // The kept rows stay on screen until the answer's rows resolve: a revalidation never
          // shows the skeleton. A transition: a slot already on screen keeps its content.
          const shown = mine?.favorites?.items ?? favorites;
          startTransition(() => setState({ status: "in", viewer: { ...chrome, signedIn: true, profileId, favorites: shown } }));
          if (shown === favorites) return;
          favorites.then(
            (items) => {
              if (disposed || call !== latest) return;
              startTransition(() => setState((s) => (s.viewer?.profileId === profileId ? { ...s, viewer: { ...s.viewer, favorites: items } } : s)));
            },
            (error) => console.error("[viewer] favorites failed", error),
          );
        },
        (error) => {
          console.error("[viewer] load failed", error);
          if (!disposed && call === latest) setState((s) => (s.status === "pending" ? OUT : s));
        },
      );
    };
    load({ fresh: true });

    const onRefresh = (event: Event) => {
      if ((event as CustomEvent<ViewerRefresh>).detail?.shell) load();
    };
    let timer: number | undefined;
    const onFavorites = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => load(), FAVORITES_DEBOUNCE_MS);
    };
    // A favourite toggled on a page: the sidebar follows at once; the writer's settle event
    // (success or failure) reads the lists again, which reconciles it.
    const onPatch = (event: Event) => {
      const patch = (event as CustomEvent<SidebarFavoritePatch>).detail;
      if (!patch) return;
      patchKeptFavorites(patch);
      setState((s) => {
        if (!s.viewer) return s;
        const current = s.viewer.favorites;
        const favorites = Array.isArray(current) ? applyFavoritePatch(current, patch) : current.then((items) => applyFavoritePatch(items, patch));
        return { ...s, viewer: { ...s.viewer, favorites } };
      });
    };
    // Another tab signed out (the copy is gone) or signed in as someone else: ask again. Its own
    // revalidations (same owner) change nothing here.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== KEPT_VIEWER_KEY) return;
      const owner = event.key === null ? null : keptOwner(event.newValue);
      if (owner !== null && owner === shownOwner.current) return;
      load();
    };
    window.addEventListener(VIEWER_REFRESH_EVENT, onRefresh);
    window.addEventListener(SIDEBAR_FAVORITE_PATCH_EVENT, onPatch);
    window.addEventListener("storage", onStorage);
    FAVORITE_EVENTS.forEach((e) => window.addEventListener(e, onFavorites));
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener(VIEWER_REFRESH_EVENT, onRefresh);
      window.removeEventListener(SIDEBAR_FAVORITE_PATCH_EVENT, onPatch);
      window.removeEventListener("storage", onStorage);
      FAVORITE_EVENTS.forEach((e) => window.removeEventListener(e, onFavorites));
    };
  }, []);

  return <ViewerContext.Provider value={state}>{children}</ViewerContext.Provider>;
}

/** A page outside the shell that shows nothing of the viewer: only a signed-in hint is checked
 *  (and corrected if the session is gone), or a missing one repaired as `ViewerProvider` does;
 *  signed out, nothing is asked. */
export function AuthHintCheck() {
  useEffect(() => {
    if (!readAuthHint() && !shouldRepairHint()) return;
    loadSignedInAction().then(syncAuthHint, (error) => console.error("[viewer] hint check failed", error));
  }, []);
  return null;
}
