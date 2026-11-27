import { act, renderHook } from "@testing-library/react";
import {
  CARD_THEME_KEY,
  effectiveCardTheme,
  readCardThemeChoice,
  resetCardThemeChoiceForTests,
  useCardTheme,
} from "../useCardTheme";

let siteTheme: string | undefined = "light";
jest.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: siteTheme }) }));

beforeEach(() => {
  siteTheme = "light";
  window.sessionStorage.clear();
  resetCardThemeChoiceForTests();
});

describe("effectiveCardTheme", () => {
  it("follows the site theme until the fan picks", () => {
    expect(effectiveCardTheme(null, "light")).toBe("light");
    expect(effectiveCardTheme(null, "dark")).toBe("dark");
    expect(effectiveCardTheme(null, undefined)).toBe("light");
  });

  it("holds the fan's pick whatever the site theme does", () => {
    expect(effectiveCardTheme("light", "dark")).toBe("light");
    expect(effectiveCardTheme("dark", "light")).toBe("dark");
  });
});

describe("useCardTheme", () => {
  it("defaults to the site theme", () => {
    siteTheme = "dark";
    const { result } = renderHook(() => useCardTheme());
    expect(result.current.theme).toBe("dark");
  });

  it("remembers a pick for the session and shares it with every deck", () => {
    const a = renderHook(() => useCardTheme());
    const b = renderHook(() => useCardTheme());
    act(() => a.result.current.choose("dark"));
    expect(a.result.current.theme).toBe("dark");
    expect(b.result.current.theme).toBe("dark");
    expect(window.sessionStorage.getItem(CARD_THEME_KEY)).toBe("dark");

    // A fresh page in the same tab reads it back.
    resetCardThemeChoiceForTests();
    expect(readCardThemeChoice()).toBe("dark");
  });

  it("ignores a stored value it does not know", () => {
    window.sessionStorage.setItem(CARD_THEME_KEY, "sepia");
    const { result } = renderHook(() => useCardTheme());
    expect(result.current.theme).toBe("light");
  });
});
