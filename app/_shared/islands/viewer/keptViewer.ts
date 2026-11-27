import type { SidebarFavorite, SidebarFavoritesAnswer } from "@/app/_shared/lib/viewer/favorites";
import type { SignedInViewer } from "@/app/_shared/lib/viewer/types";
import { AUTH_HINT_COOKIE } from "@/utils/authHint";

/**
 * THE BROWSER TIER of the shell's viewer (docs/playbooks/caching.md, "browser tier"): the last
 * signed-in answer of `loadViewerAction`, kept in this browser so a reload or a flow's own
 * `ViewerProvider` draws the chrome (avatar, menu, bell count, admin menu, the sidebar favourites)
 * at once, then the one viewer call revalidates it.
 *
 * One `localStorage` entry, owned by one profile id. It is shown only while the hint says signed in
 * and no stored user names someone else (`readKeptViewer`), replaced by the server's answer, and
 * dropped on a signed-out hint or answer, a sign-out, an answer for another profile (a user switch)
 * and a failed favourites read. It only changes what is shown: every action authorizes on its own.
 * Storage errors (private mode, quota) only cost the instant paint.
 */

const KEY = "dlogos:viewer";
/** On `<html>` while a kept copy may be drawn: the viewer slots' skeletons are invisible (same box). */
export const KEPT_VIEWER_ATTR = "data-viewer-kept";

/**
 * Runs in `<head>` before first paint, after the hint script: a hinted visitor with a kept copy gets
 * `html[data-viewer-kept]`, so the static HTML's slot skeletons never flash before hydration draws the
 * copy (`ViewerProvider` removes it when the copy turns out unusable, so they show again).
 */
export const KEPT_VIEWER_SCRIPT = `(function(){try{if(/(?:^|; )${AUTH_HINT_COOKIE}=1(?:;|$)/.test(document.cookie)&&localStorage.getItem("${KEY}"))document.documentElement.setAttribute("${KEPT_VIEWER_ATTR}","")}catch(e){}})()`;
/** Earlier entries, removed with the current one. */
const LEGACY_KEYS = ["dlogos:sidebar-favorites"];

/** How long a kept copy is drawn before the answer: older, the slots show their skeletons. */
export const VIEWER_KEPT_MS = 7 * 24 * 60 * 60_000;
/** How long a kept answer stands in for the call on a page load (the browser tier's stale time,
 *  docs/playbooks/caching.md "Browser caching"): a reload within it asks nothing. */
export const VIEWER_STALE_MS = 30_000;

/** The kept answer is younger than its stale time: a page load needs no call. */
export function isKeptFresh(kept: KeptViewer, now = Date.now()): boolean {
  return kept.at <= now && now - kept.at < VIEWER_STALE_MS;
}

/** How long the kept favourites are claimed (the server skips the lists while the stamp holds):
 *  the bound on their shows' live numbers and names. */
export const FAVORITES_KEPT_MS = 15 * 60_000;

export type KeptChrome = Omit<SignedInViewer, "favorites" | "signedIn" | "profileId">;

export interface KeptFavorites {
  /** What the favourites were when read (`getFavoritesStamp`); null once patched in the browser. */
  stamp: string | null;
  /** When the lists were read (ms epoch). */
  at: number;
  items: SidebarFavorite[];
}

export interface KeptViewer {
  profileId: string;
  /** When the chrome was read (ms epoch). */
  at: number;
  chrome: KeptChrome;
  favorites: KeptFavorites | null;
}

function wellFormed(kept: KeptViewer | null, now: number): kept is KeptViewer {
  const f = kept?.favorites;
  return (
    typeof kept?.profileId === "string" &&
    kept.profileId.length > 0 &&
    kept.profileId.length <= 64 &&
    typeof kept.at === "number" &&
    kept.at <= now &&
    typeof kept.chrome?.display === "object" &&
    kept.chrome.display !== null &&
    typeof kept.chrome.isAdmin === "boolean" &&
    typeof kept.chrome.unread === "number" &&
    (f === null || (typeof f === "object" && (f.stamp === null || (typeof f.stamp === "string" && f.stamp.length <= 512)) && typeof f.at === "number" && Array.isArray(f.items)))
  );
}

function write(kept: KeptViewer): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Not kept: the next load shows the skeletons and reads the lists again.
  }
}

/**
 * The kept copy to draw before the answer, or null. `owner` is the browser's stored user
 * (`getUserInfo()?.id`): a copy that names someone else is dropped, never drawn.
 */
export function readKeptViewer(owner: string | null, now = Date.now()): KeptViewer | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as KeptViewer | null;
    if (!wellFormed(kept, now)) return null;
    if (owner && owner !== kept.profileId) {
      forgetKeptViewer();
      return null;
    }
    return now - kept.at < VIEWER_KEPT_MS ? kept : null;
  } catch {
    return null;
  }
}

/** Whose copy is kept, read from a raw entry (another tab's `storage` event). */
export function keptOwner(raw: string | null): string | null {
  try {
    const kept = JSON.parse(raw ?? "null") as KeptViewer | null;
    return typeof kept?.profileId === "string" ? kept.profileId : null;
  } catch {
    return null;
  }
}

export const KEPT_VIEWER_KEY = KEY;

export function forgetKeptViewer(): void {
  document.documentElement.removeAttribute(KEPT_VIEWER_ATTR);
  try {
    localStorage.removeItem(KEY);
    LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Nothing kept.
  }
}

/** The claim the viewer call sends: the kept favourites' stamp while it is fresh. */
export function favoritesClaim(kept: KeptViewer | null, now = Date.now()): { favoritesOf?: { profileId: string; stamp: string } } {
  const f = kept?.favorites;
  return kept && f?.stamp && f.at <= now && now - f.at < FAVORITES_KEPT_MS ? { favoritesOf: { profileId: kept.profileId, stamp: f.stamp } } : {};
}

/** The kept copy as the shell's viewer, drawn at once. */
export function keptAsViewer(kept: KeptViewer): SignedInViewer {
  // No kept rows (the last read failed): the favourites wait for the answer behind their skeleton.
  return { ...kept.chrome, signedIn: true, profileId: kept.profileId, favorites: kept.favorites?.items ?? new Promise<SidebarFavorite[]>(() => {}) };
}

/** Keeps the answer's chrome; the favourites stay as kept (the same viewer's) until theirs resolve. */
export function keepChrome(profileId: string, chrome: KeptChrome, favorites: KeptFavorites | null): void {
  write({ profileId, at: Date.now(), chrome, favorites });
}

/**
 * The viewer's favourites from the answer: the kept items when the server says they are current
 * (`items: null`), else the new lists, kept when the answer says they may be (a stamp), dropped
 * when a read failed (no stamp).
 */
export async function resolveFavorites(profileId: string, answer: Promise<SidebarFavoritesAnswer>, kept: KeptViewer | null): Promise<SidebarFavorite[]> {
  const { stamp, items } = await answer;
  const mine = kept?.profileId === profileId ? kept : null;
  if (items === null) return mine?.favorites?.items ?? [];
  const current = readKeptViewer(null);
  if (current?.profileId === profileId) write({ ...current, favorites: stamp ? { stamp, at: Date.now(), items } : null });
  return items;
}

/** A favourite toggled in the browser, before the write answers (`patchSidebarFavorites`). */
export interface SidebarFavoritePatch {
  favorited: boolean;
  type: SidebarFavorite["type"];
  href: string;
  /** For an add: the row as the sidebar draws it (its id keys it). */
  item?: Omit<SidebarFavorite, "key" | "addedAt" | "type" | "href">;
}

/** The favourites with a patch applied: a removal drops the row (by type and link), an add puts it first. */
export function applyFavoritePatch(items: SidebarFavorite[], patch: SidebarFavoritePatch, now = Date.now()): SidebarFavorite[] {
  const rest = items.filter((f) => !(f.type === patch.type && f.href === patch.href));
  if (!patch.favorited || !patch.item) return rest;
  return [{ ...patch.item, type: patch.type, href: patch.href, key: `${patch.type}-${patch.item.id}`, addedAt: now }, ...rest];
}

/** The kept copy follows a patch, and its stamp is dropped so the next viewer call reads the lists. */
export function patchKeptFavorites(patch: SidebarFavoritePatch): void {
  const kept = readKeptViewer(null);
  if (!kept?.favorites) return;
  write({ ...kept, favorites: { stamp: null, at: kept.favorites.at, items: applyFavoritePatch(kept.favorites.items, patch) } });
}

/** Window event: a favourite was toggled in the browser (`ViewerProvider` patches the sidebar at once). */
export const SIDEBAR_FAVORITE_PATCH_EVENT = "dlogos:sidebar-favorite-patch";

const PATCH_TYPES: SidebarFavorite["type"][] = ["podcasts", "speakers", "nominations", "episodes"];

/** A control's `data-sidebar-favorite` (`sidebarFavorite`, `primitives/delegated.ts`), or null. */
export function readSidebarPatch(raw: string | undefined): SidebarFavoritePatch | null {
  try {
    const patch = JSON.parse(raw ?? "null") as SidebarFavoritePatch | null;
    const ok = typeof patch?.favorited === "boolean" && PATCH_TYPES.includes(patch.type) && typeof patch.href === "string" && patch.href.startsWith("/");
    const item = patch?.item;
    return ok && (item === undefined || (typeof item.id === "string" && typeof item.name === "string")) ? patch : null;
  } catch {
    return null;
  }
}

export function patchSidebarFavorites(patch: SidebarFavoritePatch): void {
  window.dispatchEvent(new CustomEvent<SidebarFavoritePatch>(SIDEBAR_FAVORITE_PATCH_EVENT, { detail: patch }));
}
