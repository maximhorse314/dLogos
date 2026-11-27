import type { SidebarFavorite } from "@/app/_shared/lib/viewer/favorites";
import {
  FAVORITES_KEPT_MS,
  KEPT_VIEWER_SCRIPT,
  VIEWER_STALE_MS,
  applyFavoritePatch,
  favoritesClaim,
  isKeptFresh,
  readKeptViewer,
  readSidebarPatch,
  type KeptViewer,
} from "@/app/_shared/islands/viewer/keptViewer";

const row = (type: SidebarFavorite["type"], id: string, href = `/${type}/${id}`) => ({ key: `${type}-${id}`, type, id, name: id, logo: "", creator: "", href, addedAt: 1 }) as SidebarFavorite;
const CHROME = { isAdmin: false, viewAsFan: false, display: {}, supabaseUserId: null, unread: 0 } as unknown as KeptViewer["chrome"];

beforeEach(() => localStorage.clear());

describe("keptViewer: what may be drawn", () => {
  it("only a well-formed copy, within its window, never another stored user's", () => {
    const now = 1_000_000_000;
    localStorage.setItem("dlogos:viewer", JSON.stringify({ profileId: "p", at: now - 10, chrome: CHROME, favorites: null }));
    expect(readKeptViewer(null, now)?.profileId).toBe("p");
    expect(readKeptViewer("p", now)?.profileId).toBe("p");
    // Someone else signed in on this browser: dropped, not drawn.
    expect(readKeptViewer("q", now)).toBeNull();
    expect(localStorage.getItem("dlogos:viewer")).toBeNull();

    localStorage.setItem("dlogos:viewer", JSON.stringify({ profileId: "p", at: now - 10, chrome: { display: null }, favorites: null }));
    expect(readKeptViewer(null, now)).toBeNull();
    localStorage.setItem("dlogos:viewer", "{not json");
    expect(readKeptViewer(null, now)).toBeNull();
  });

  it("stands in for the call only within its stale time", () => {
    const now = 1_000_000_000;
    const at = (t: number): KeptViewer => ({ profileId: "p", at: t, chrome: CHROME, favorites: null });
    expect(isKeptFresh(at(now - 1), now)).toBe(true);
    expect(isKeptFresh(at(now - VIEWER_STALE_MS), now)).toBe(false);
    expect(isKeptFresh(at(now + 5), now)).toBe(false);
  });

  it("claims the favourites only while their stamp is fresh and unpatched", () => {
    const now = 1_000_000_000;
    const kept = (stamp: string | null, at: number): KeptViewer => ({ profileId: "p", at: now, chrome: CHROME, favorites: { stamp, at, items: [] } });
    expect(favoritesClaim(kept("s", now - 1), now)).toEqual({ favoritesOf: { profileId: "p", stamp: "s" } });
    expect(favoritesClaim(kept("s", now - FAVORITES_KEPT_MS - 1), now)).toEqual({});
    expect(favoritesClaim(kept(null, now - 1), now)).toEqual({});
    expect(favoritesClaim(null, now)).toEqual({});
  });

  it("the head script marks the document only for a hinted visitor with a copy", () => {
    const run = () => new Function(KEPT_VIEWER_SCRIPT)();
    document.documentElement.removeAttribute("data-viewer-kept");
    document.cookie = "dlogos_signed_in=1; Path=/";
    run();
    expect(document.documentElement.hasAttribute("data-viewer-kept")).toBe(false);
    localStorage.setItem("dlogos:viewer", "{}");
    run();
    expect(document.documentElement.hasAttribute("data-viewer-kept")).toBe(true);
    document.documentElement.removeAttribute("data-viewer-kept");
    document.cookie = "dlogos_signed_in=; Path=/; Max-Age=0";
    run();
    expect(document.documentElement.hasAttribute("data-viewer-kept")).toBe(false);
  });
});

describe("keptViewer: the optimistic favourite patch", () => {
  it("an add puts the row first; a removal drops it by type and link", () => {
    const items = [row("podcasts", "a"), row("nominations", "x", "/podcasts/a/guests/n")];
    const added = applyFavoritePatch(items, { favorited: true, type: "podcasts", href: "/podcasts/b", item: { id: "b", name: "B", logo: "", creator: "Host" } }, 5);
    expect(added.map((f) => f.key)).toEqual(["podcasts-b", "podcasts-a", "nominations-x"]);
    expect(added[0]).toMatchObject({ type: "podcasts", href: "/podcasts/b", addedAt: 5 });
    // A removal by link: the row's own id (a favourite row's id) need not be known.
    expect(applyFavoritePatch(items, { favorited: false, type: "nominations", href: "/podcasts/a/guests/n" }).map((f) => f.key)).toEqual(["podcasts-a"]);
    // Adding what is there already replaces it (no duplicate).
    expect(applyFavoritePatch(items, { favorited: true, type: "podcasts", href: "/podcasts/a", item: { id: "a", name: "A", logo: "", creator: "" } }).filter((f) => f.href === "/podcasts/a")).toHaveLength(1);
  });

  it("reads only a well-formed control attribute", () => {
    const ok = { favorited: true, type: "podcasts", href: "/podcasts/b", item: { id: "b", name: "B", logo: "", creator: "" } };
    expect(readSidebarPatch(JSON.stringify(ok))).toEqual(ok);
    expect(readSidebarPatch(JSON.stringify({ ...ok, type: "polls" }))).toBeNull();
    expect(readSidebarPatch(JSON.stringify({ ...ok, href: "https://evil.example/" }))).toBeNull();
    expect(readSidebarPatch(JSON.stringify({ ...ok, item: { id: 1 } }))).toBeNull();
    expect(readSidebarPatch(undefined)).toBeNull();
    expect(readSidebarPatch("{")).toBeNull();
  });
});
