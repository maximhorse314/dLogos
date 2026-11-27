import { dismissPrompt, shouldShowFavoritesPrompt, wasPromptDismissed } from "../promptRules";
import { PROMPT_DISMISSED_COOKIE, promptDismissedCookie, promptDismissedIn } from "../promptDismissal";

describe("shouldShowFavoritesPrompt", () => {
  it("shows for a signed-in fan who follows nothing", () => {
    expect(shouldShowFavoritesPrompt({ profileId: "p1", follows: false, dismissed: false })).toBe(true);
  });

  it("hides while the lists are still reading or a read failed (null)", () => {
    expect(shouldShowFavoritesPrompt({ profileId: "p1", follows: null, dismissed: false })).toBe(false);
  });

  it("hides once the fan follows anything, when signed out, and after Not now", () => {
    expect(shouldShowFavoritesPrompt({ profileId: "p1", follows: true, dismissed: false })).toBe(false);
    expect(shouldShowFavoritesPrompt({ profileId: null, follows: false, dismissed: false })).toBe(false);
    expect(shouldShowFavoritesPrompt({ profileId: "p1", follows: false, dismissed: true })).toBe(false);
  });
});

describe("Not now", () => {
  beforeEach(() => {
    document.cookie = `${PROMPT_DISMISSED_COOKIE}=; Path=/; Max-Age=0`;
  });

  it("is remembered per account in this browser, in a cookie the server reads", () => {
    expect(wasPromptDismissed("p1")).toBe(false);
    dismissPrompt("p1");
    expect(wasPromptDismissed("p1")).toBe(true);
    expect(wasPromptDismissed("p2")).toBe(false);
    expect(promptDismissedIn(`a=1; ${document.cookie}`, "p1")).toBe(true);
  });

  it("reads an unreadable cookie as not dismissed", () => {
    document.cookie = `${PROMPT_DISMISSED_COOKIE}=%E0%A4%A; Path=/`;
    expect(wasPromptDismissed("p1")).toBe(false);
  });
});

describe("promptDismissedCookie", () => {
  it("keeps the newest five accounts, without repeats", () => {
    let cookie = "";
    for (const id of ["a", "b", "c", "d", "e", "f", "b"]) cookie = promptDismissedCookie(cookie, id).split(";")[0];
    expect(promptDismissedIn(cookie, "a")).toBe(false);
    expect(cookie).toBe(`${PROMPT_DISMISSED_COOKIE}=${encodeURIComponent("c.d.e.f.b")}`);
  });
});
