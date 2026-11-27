import { act, renderHook } from "@testing-library/react";
import {
  readViewAsFan,
  setViewAsFan,
  useViewAsFan,
  viewAsFanFromCookies,
  VIEW_AS_FAN_COOKIE,
} from "../viewAsFan";

jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => mockAuth,
}));
let mockAuth: { userInfo: { email: string } | null; isLoaded: boolean } = { userInfo: null, isLoaded: true };

import { useIsAdmin } from "@/hooks/useIsAdmin";

afterEach(() => {
  setViewAsFan(false);
});

describe("view as a fan", () => {
  it("is off until an admin turns it on, and the cookie carries it", () => {
    expect(readViewAsFan()).toBe(false);
    setViewAsFan(true);
    expect(readViewAsFan()).toBe(true);
    expect(document.cookie).toContain(`${VIEW_AS_FAN_COOKIE}=1`);
    setViewAsFan(false);
    expect(readViewAsFan()).toBe(false);
  });

  it("reads the same cookie on the server, from a header or a parsed map", () => {
    expect(viewAsFanFromCookies(`a=1; ${VIEW_AS_FAN_COOKIE}=1; b=2`)).toBe(true);
    expect(viewAsFanFromCookies({ [VIEW_AS_FAN_COOKIE]: "1" })).toBe(true);
    expect(viewAsFanFromCookies({ [VIEW_AS_FAN_COOKIE]: "0" })).toBe(false);
    expect(viewAsFanFromCookies(undefined)).toBe(false);
  });

  it("re-renders listeners when it changes", () => {
    const { result } = renderHook(() => useViewAsFan());
    expect(result.current).toBe(false);
    act(() => setViewAsFan(true));
    expect(result.current).toBe(true);
  });

  it("hides an admin's controls while keeping them a real admin", () => {
    mockAuth = { userInfo: { email: "someone@dlogos.xyz" }, isLoaded: true };
    const { result } = renderHook(() => useIsAdmin());
    expect(result.current).toMatchObject({ isAdmin: true, isRealAdmin: true });
    act(() => setViewAsFan(true));
    expect(result.current).toMatchObject({ isAdmin: false, isRealAdmin: true });
  });

  it("never makes a fan an admin", () => {
    mockAuth = { userInfo: { email: "fan@example.com" }, isLoaded: true };
    const { result } = renderHook(() => useIsAdmin());
    expect(result.current).toMatchObject({ isAdmin: false, isRealAdmin: false });
  });
});
