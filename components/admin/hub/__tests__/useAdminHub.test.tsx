// components/admin/hub/__tests__/useAdminHub.test.tsx
import { renderHook, act } from "@testing-library/react";
import { useAdminHub } from "@/components/admin/hub/useAdminHub";

let search = "";
jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));

const replaceState = jest.spyOn(window.history, "replaceState");
const lastUrl = () => replaceState.mock.calls[replaceState.mock.calls.length - 1][2];

function at(url: string) {
  window.history.pushState(null, "", url);
  search = new URL(url, "http://localhost").search;
  replaceState.mockClear();
}

describe("useAdminHub", () => {
  it("is closed by default and opens on the overview section", () => {
    at("/podcasts/x");
    const { result } = renderHook(() => useAdminHub());
    expect(result.current.open).toBe(false);
    act(() => result.current.openHub());
    expect(lastUrl()).toBe("/podcasts/x?hub=overview");
  });

  it("reads ?hub= as open on that section", () => {
    at("/podcasts/x?hub=compose&f=shape");
    const { result } = renderHook(() => useAdminHub());
    expect(result.current.open).toBe(true);
    expect(result.current.section).toBe("compose");
  });

  it("closing removes only the hub key", () => {
    at("/podcasts/x?hub=compose&f=shape");
    const { result } = renderHook(() => useAdminHub());
    act(() => result.current.closeHub());
    expect(lastUrl()).toBe("/podcasts/x?f=shape");
  });

  it("switching section rewrites the key", () => {
    at("/podcasts/x?hub=overview");
    const { result } = renderHook(() => useAdminHub());
    act(() => result.current.setSection("share"));
    expect(lastUrl()).toBe("/podcasts/x?hub=share");
  });

  // The pages deep-link their own sections through the hash (#comment, #rally, the section navs).
  it("keeps the hash, on open and on close", () => {
    at("/podcasts/x?hub=overview#rally");
    const { result } = renderHook(() => useAdminHub());
    act(() => result.current.setSection("share"));
    expect(lastUrl()).toBe("/podcasts/x?hub=share#rally");
    act(() => result.current.closeHub());
    expect(lastUrl()).toBe("/podcasts/x#rally");
  });

  it("ignores an unknown section", () => {
    at("/podcasts/x?hub=nope");
    const { result } = renderHook(() => useAdminHub());
    expect(result.current.open).toBe(false);
  });
});

// Next's patched replaceState passes a call through untouched, WITHOUT updating useSearchParams,
// when the state it is given carries its own `__NA` flag: handing it `window.history.state` (which
// does) left the URL at ?hub=overview and the hub shut (the demo walk, 2026-10-15).
describe("useAdminHub writes so the App Router sees the change", () => {
  it("never hands replaceState Next's own history state", () => {
    window.history.replaceState({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: {} }, "", "/podcasts/x");
    search = "";
    replaceState.mockClear();
    const { result } = renderHook(() => useAdminHub());
    act(() => result.current.openHub());
    const state = replaceState.mock.calls[replaceState.mock.calls.length - 1][0] as { __NA?: unknown } | null;
    expect(state?.__NA).toBeUndefined();
  });
});
