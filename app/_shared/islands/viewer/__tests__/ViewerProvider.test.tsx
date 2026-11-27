import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";

const loadViewerAction = jest.fn();
const loadSignedInAction = jest.fn();
jest.mock("@/app/_shared/lib/viewer/actions", () => ({
  loadViewerAction: (input?: unknown) => loadViewerAction(input),
  loadSignedInAction: () => loadSignedInAction(),
}));

import { AuthHintCheck, ViewerProvider, useViewer } from "@/app/_shared/islands/viewer/ViewerProvider";
import { FAVORITES_KEPT_MS, KEPT_VIEWER_ATTR, VIEWER_KEPT_MS, VIEWER_STALE_MS, patchSidebarFavorites } from "@/app/_shared/islands/viewer/keptViewer";
import { refreshViewer } from "@/app/_shared/lib/viewer/refresh";
import type { SidebarFavorite } from "@/app/_shared/lib/viewer/favorites";
import { FAVORITES_CHANGED_EVENT } from "@/constants/favoritesEvents";
import { AUTH_HINT_COOKIE } from "@/utils/authHint";

function Status() {
  return <span data-testid="status">{useViewer().status}</span>;
}

const setHint = (signedIn: boolean) => {
  document.cookie = signedIn ? `${AUTH_HINT_COOKIE}=1; Path=/` : `${AUTH_HINT_COOKIE}=; Path=/; Max-Age=0`;
};

const VIEWER = { signedIn: true, profileId: "p", isAdmin: false, viewAsFan: false, display: {}, supabaseUserId: null, unread: 0, favorites: Promise.resolve({ stamp: "s0", items: [] }), sessionSecondsLeft: 3600 };

beforeEach(() => {
  loadViewerAction.mockReset();
  loadSignedInAction.mockReset();
  document.documentElement.removeAttribute("data-auth");
  localStorage.clear();
  sessionStorage.clear();
});

describe("ViewerProvider: the browser viewer call only when the hint says signed in", () => {
  it("a signed-out visitor is out at once and makes no viewer call", async () => {
    setHint(false);
    render(
      <ViewerProvider>
        <Status />
      </ViewerProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("out"));
    expect(loadViewerAction).not.toHaveBeenCalled();
    // A refresh (sign-out elsewhere) asks nothing while the hint says signed out.
    act(() => refreshViewer({ shell: true }));
    expect(loadViewerAction).not.toHaveBeenCalled();
  });

  it("a hinted signed-in visitor is pending until the one viewer call answers", async () => {
    setHint(true);
    let answer: (v: unknown) => void = () => {};
    loadViewerAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(
      <ViewerProvider>
        <Status />
      </ViewerProvider>,
    );
    expect(screen.getByTestId("status").textContent).toBe("pending");
    expect(loadViewerAction).toHaveBeenCalledTimes(1);
    await act(async () => answer(VIEWER));
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("in"));
  });

  it("a stale hint (the session is gone) is corrected by the answer", async () => {
    setHint(true);
    loadViewerAction.mockResolvedValue({ signedIn: false });
    render(
      <ViewerProvider>
        <Status />
      </ViewerProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("out"));
    expect(document.cookie).not.toMatch(new RegExp(`${AUTH_HINT_COOKIE}=1`));
    expect(document.documentElement.getAttribute("data-auth")).toBe("out");
  });
});

describe("AuthHintCheck", () => {
  it("asks nothing signed out; checks a signed-in hint", async () => {
    setHint(false);
    const { unmount } = render(<AuthHintCheck />);
    expect(loadSignedInAction).not.toHaveBeenCalled();
    unmount();
    setHint(true);
    loadSignedInAction.mockResolvedValue(0);
    render(<AuthHintCheck />);
    await waitFor(() => expect(loadSignedInAction).toHaveBeenCalledTimes(1));
    expect(loadViewerAction).not.toHaveBeenCalled();
    // The session is gone: the hint is corrected.
    await waitFor(() => expect(document.documentElement.getAttribute("data-auth")).toBe("out"));
  });
});

// The hint repair moved from the proxy to the viewer: a signed-in session without the hint (one from
// before the hint, or a hint the browser dropped) is asked once per session when this browser holds
// a stored user, and the answer sets the hint and the frame.
describe("the hint repair", () => {
  const storeUser = () => localStorage.setItem("userInfo", JSON.stringify({ id: "p", email: "fan@example.com", created_at: 1 }));
  const mount = () =>
    render(
      <ViewerProvider>
        <Status />
      </ViewerProvider>,
    );

  it("sets the hint for a signed-in session that lacks it", async () => {
    setHint(false);
    storeUser();
    loadViewerAction.mockResolvedValue(VIEWER);
    mount();
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("in"));
    expect(loadViewerAction).toHaveBeenCalledTimes(1);
    expect(document.cookie).toMatch(new RegExp(`${AUTH_HINT_COOKIE}=1`));
    expect(document.documentElement.getAttribute("data-auth")).toBe("in");
  });

  it("asks once per session when the stored user has no session", async () => {
    setHint(false);
    storeUser();
    loadViewerAction.mockResolvedValue({ signedIn: false });
    const first = mount();
    await waitFor(() => expect(loadViewerAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("out"));
    first.unmount();
    mount();
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("out"));
    expect(loadViewerAction).toHaveBeenCalledTimes(1);
    expect(document.cookie).not.toMatch(new RegExp(`${AUTH_HINT_COOKIE}=1`));
  });

  it("asks nothing for a visitor with neither a hint nor a stored user", async () => {
    setHint(false);
    mount();
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("out"));
    expect(loadViewerAction).not.toHaveBeenCalled();
  });

  it("repairs it outside the shell too (AuthHintCheck)", async () => {
    setHint(false);
    storeUser();
    loadSignedInAction.mockResolvedValue(3600);
    const cookieSet = jest.spyOn(document, "cookie", "set");
    render(<AuthHintCheck />);
    await waitFor(() => expect(document.documentElement.getAttribute("data-auth")).toBe("in"));
    expect(document.cookie).toMatch(new RegExp(`${AUTH_HINT_COOKIE}=1`));
    // The repaired hint ends with the identity: the seconds the session said it has left.
    expect(cookieSet).toHaveBeenCalledWith(expect.stringContaining("Max-Age=3600"));
    cookieSet.mockRestore();
  });
});


// The browser tier (docs/playbooks/caching.md, "browser tier"): the last answer, kept for its
// profile, is drawn before the call answers and revalidated by it.
describe("ViewerProvider: the browser tier", () => {
  const KEY = "dlogos:viewer";
  const row = (id: string) => ({ key: `podcasts-${id}`, type: "podcasts", id, name: id, logo: "", creator: "", href: `/podcasts/${id}`, addedAt: 1 }) as SidebarFavorite;
  const CHROME = { isAdmin: false, viewAsFan: false, display: { fullName: "Maya" }, supabaseUserId: null, unread: 3 };
  const answerWith = (profileId: string, stamp: string | null, items: SidebarFavorite[] | null, extra: object = {}) => ({
    ...VIEWER,
    ...extra,
    profileId,
    favorites: Promise.resolve({ stamp, items }),
  });
  const keep = (profileId: string, items: SidebarFavorite[] | null, options: { at?: number; favAt?: number; stamp?: string | null } = {}) => {
    // Past the stale time by default, so the page load still calls (a younger copy asks nothing).
    const { at = Date.now() - VIEWER_STALE_MS - 1000, stamp = "s1" } = options;
    const favAt = options.favAt ?? at;
    localStorage.setItem(KEY, JSON.stringify({ profileId, at, chrome: CHROME, favorites: items ? { stamp, at: favAt, items } : null }));
  };
  const kept = () => JSON.parse(localStorage.getItem(KEY) ?? "null");

  /** The rows as the sidebar gets them: an array at once, or a promise it waits on. */
  let shown: string[] | "waiting" | null = null;
  let unread: number | null = null;
  function Favorites() {
    const { viewer } = useViewer();
    React.useEffect(() => {
      let live = true;
      unread = viewer?.unread ?? null;
      const favorites = viewer?.favorites;
      if (!favorites) shown = null;
      else if (Array.isArray(favorites)) shown = favorites.map((f) => f.id);
      else {
        shown = "waiting";
        favorites.then((items) => live && (shown = items.map((f) => f.id)));
      }
      return () => {
        live = false;
      };
    }, [viewer]);
    return null;
  }
  const mount = () =>
    render(
      <ViewerProvider>
        <Status />
        <Favorites />
      </ViewerProvider>,
    );
  const never = () => new Promise(() => {});

  beforeEach(() => {
    shown = null;
    unread = null;
    setHint(true);
  });

  it("is drawn at once on load, before the call answers, and the call claims its favourites", () => {
    keep("p", [row("a")]);
    document.documentElement.setAttribute(KEPT_VIEWER_ATTR, "");
    loadViewerAction.mockReturnValue(never());
    mount();
    expect(screen.getByTestId("status").textContent).toBe("in");
    expect(shown).toEqual(["a"]);
    expect(unread).toBe(3);
    expect(loadViewerAction).toHaveBeenCalledWith({ favoritesOf: { profileId: "p", stamp: "s1" } });
    expect(document.documentElement.hasAttribute(KEPT_VIEWER_ATTR)).toBe(true);
  });

  it("within its stale time a page load asks nothing; a sign-in or sign-out still asks", async () => {
    keep("p", [row("a")], { at: Date.now() - 1000 });
    loadViewerAction.mockResolvedValue(answerWith("p", "s1", null));
    mount();
    expect(screen.getByTestId("status").textContent).toBe("in");
    expect(shown).toEqual(["a"]);
    expect(loadViewerAction).not.toHaveBeenCalled();
    act(() => refreshViewer({ shell: true }));
    await waitFor(() => expect(loadViewerAction).toHaveBeenCalledTimes(1));
  });

  it("the answer replaces it without a wait: the kept rows stay until the answer's rows resolve", async () => {
    keep("p", [row("a")]);
    let lists: (v: unknown) => void = () => {};
    loadViewerAction.mockResolvedValue({ ...answerWith("p", "s2", null), ...CHROME, unread: 5, favorites: new Promise((r) => (lists = r)) });
    mount();
    await waitFor(() => expect(unread).toBe(5));
    expect(shown).toEqual(["a"]);
    await act(async () => lists({ stamp: "s2", items: [row("b"), row("a")] }));
    await waitFor(() => expect(shown).toEqual(["b", "a"]));
    expect(kept()).toMatchObject({ profileId: "p", chrome: { unread: 5 }, favorites: { stamp: "s2", items: [{ id: "b" }, { id: "a" }] } });
  });

  it("keeps the first answer for the next load (no copy yet: the slots wait)", async () => {
    loadViewerAction.mockResolvedValue(answerWith("p", "s1", [row("a")]));
    mount();
    expect(screen.getByTestId("status").textContent).toBe("pending");
    expect(loadViewerAction).toHaveBeenLastCalledWith({});
    await waitFor(() => expect(kept()).toMatchObject({ profileId: "p", favorites: { stamp: "s1", items: [{ id: "a" }] } }));
  });

  it("is never drawn for another stored user, and is dropped", () => {
    keep("p", [row("a")]);
    localStorage.setItem("userInfo", JSON.stringify({ id: "q", email: "q@example.com", created_at: 1 }));
    loadViewerAction.mockReturnValue(never());
    mount();
    expect(screen.getByTestId("status").textContent).toBe("pending");
    expect(kept()).toBeNull();
    expect(loadViewerAction).toHaveBeenCalledWith({});
  });

  it("a user switch: an answer for another profile drops the copy and shows only the new viewer", async () => {
    keep("p", [row("a")]);
    loadViewerAction.mockResolvedValue(answerWith("q", "t1", [row("z")]));
    mount();
    await waitFor(() => expect(shown).toEqual(["z"]));
    expect(kept()).toMatchObject({ profileId: "q", favorites: { stamp: "t1", items: [{ id: "z" }] } });
  });

  it("sign-out drops it: a signed-out hint, or a signed-out answer", async () => {
    keep("p", [row("a")]);
    loadViewerAction.mockResolvedValue({ signedIn: false });
    const { unmount } = mount();
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("out"));
    expect(kept()).toBeNull();
    unmount();

    keep("p", [row("a")]);
    document.documentElement.setAttribute(KEPT_VIEWER_ATTR, "");
    setHint(false);
    mount();
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("out"));
    expect(kept()).toBeNull();
    expect(document.documentElement.hasAttribute(KEPT_VIEWER_ATTR)).toBe(false);
  });

  it("another tab signing out (the copy removed) asks again; its same-owner writes do not", async () => {
    keep("p", [row("a")]);
    loadViewerAction.mockResolvedValue(answerWith("p", "s1", null));
    mount();
    await waitFor(() => expect(loadViewerAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("in"));
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue: localStorage.getItem(KEY) }));
    });
    expect(loadViewerAction).toHaveBeenCalledTimes(1);
    setHint(false);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue: null }));
    });
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("out"));
  });

  it("revalidated when stale: favourites past their window are not claimed (the lists are read again)", async () => {
    keep("p", [row("a")], { favAt: Date.now() - FAVORITES_KEPT_MS - 1 });
    loadViewerAction.mockResolvedValue(answerWith("p", "s2", [row("b")]));
    mount();
    // Still drawn at once (stale while it revalidates) ...
    expect(shown).toEqual(["a"]);
    expect(loadViewerAction).toHaveBeenCalledWith({});
    // ... and replaced by the fresh lists.
    await waitFor(() => expect(shown).toEqual(["b"]));
  });

  it("a copy past the drawing window is not drawn (the slots wait for the answer)", () => {
    keep("p", [row("a")], { at: Date.now() - VIEWER_KEPT_MS - 1 });
    document.documentElement.setAttribute(KEPT_VIEWER_ATTR, "");
    loadViewerAction.mockReturnValue(never());
    mount();
    expect(screen.getByTestId("status").textContent).toBe("pending");
    expect(document.documentElement.hasAttribute(KEPT_VIEWER_ATTR)).toBe(false);
  });

  it("an answer that must not be kept (a list failed) drops the kept favourites", async () => {
    keep("p", [row("a")]);
    loadViewerAction.mockResolvedValue(answerWith("p", null, [row("b")]));
    mount();
    await waitFor(() => expect(shown).toEqual(["b"]));
    expect(kept()).toMatchObject({ profileId: "p", favorites: null });
  });

  it("a favourite toggle patches the sidebar at once; the settle event reads the lists again (reconcile)", async () => {
    jest.useFakeTimers();
    try {
      keep("p", [row("a")]);
      loadViewerAction.mockResolvedValue(answerWith("p", "s1", null));
      mount();
      await act(async () => {
        await Promise.resolve();
      });
      await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("in"));

      // Optimistic add, before the write answers.
      act(() => patchSidebarFavorites({ favorited: true, type: "podcasts", href: "/podcasts/b", item: { id: "b", name: "b", logo: "", creator: "" } }));
      expect(shown).toEqual(["b", "a"]);
      // The kept copy follows, and its stamp is dropped so the next call reads the lists.
      expect(kept()).toMatchObject({ favorites: { stamp: null, items: [{ id: "b" }, { id: "a" }] } });

      // Optimistic removal.
      act(() => patchSidebarFavorites({ favorited: false, type: "podcasts", href: "/podcasts/a" }));
      expect(shown).toEqual(["b"]);

      // The write failed: the settle event reads the lists again, which undoes the patch.
      loadViewerAction.mockResolvedValue(answerWith("p", "s1", [row("a")]));
      act(() => {
        window.dispatchEvent(new Event(FAVORITES_CHANGED_EVENT));
      });
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(loadViewerAction).toHaveBeenLastCalledWith({});
      await waitFor(() => expect(shown).toEqual(["a"]));
    } finally {
      jest.useRealTimers();
    }
  });
});
