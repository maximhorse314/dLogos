import { cleanScreen, lastScreenBefore, recordScreen } from "../lastScreen";

describe("last screen", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("returns the screen before a full-screen flow", () => {
    recordScreen("/explore");
    recordScreen("/podcasts/jre/guests/saylor?f=shape");
    recordScreen("/spin");
    expect(lastScreenBefore("/spin")).toBe("/podcasts/jre/guests/saylor?f=shape");
  });

  it("never returns sign-in plumbing or the flow itself, even after an OAuth round trip", () => {
    recordScreen("/speakers");
    recordScreen("/auth/signin-with-x-callback?code=abc");
    recordScreen("/spin?resume=1");
    expect(lastScreenBefore("/spin")).toBe("/speakers");
  });

  it("drops auth= so going back does not reopen sign-in or onboarding", () => {
    expect(cleanScreen("/podcasts?auth=signin&sort=new#top")).toBe("/podcasts?sort=new#top");
    recordScreen("/explore?auth=x");
    expect(lastScreenBefore("/spin")).toBe("/explore");
  });

  it("falls back to the home page when the tab has no earlier screen", () => {
    recordScreen("/spin");
    expect(lastScreenBefore("/spin")).toBe("/");
  });
});
