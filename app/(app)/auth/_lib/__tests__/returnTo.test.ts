import { takeReturnTo, withAuthParam } from "../returnTo";

const ORIGIN = "https://dlogos.xyz";

describe("takeReturnTo", () => {
  beforeEach(() => localStorage.clear());

  it("reads and clears the stored path", () => {
    localStorage.setItem("returnTo", "/podcasts/jre?x=1");
    expect(takeReturnTo("/")).toBe("/podcasts/jre?x=1");
    expect(localStorage.getItem("returnTo")).toBeNull();
  });

  it("falls back when nothing is stored, or it is empty", () => {
    expect(takeReturnTo("/me")).toBe("/me");
    localStorage.setItem("returnTo", "");
    expect(takeReturnTo("/")).toBe("/");
  });
});

describe("withAuthParam", () => {
  it("sets ?auth=<method>, keeping the query", () => {
    expect(withAuthParam("/nominate?step=2", "x", ORIGIN)).toBe("/nominate?step=2&auth=x");
    expect(withAuthParam("/", "google", ORIGIN)).toBe("/?auth=google");
  });

  it("replaces a stale auth param rather than adding a second one", () => {
    expect(withAuthParam("/?auth=google", "x", ORIGIN)).toBe("/?auth=x");
  });

  it("drops the hash and the origin, as the Pages callbacks did", () => {
    expect(withAuthParam("/podcasts/jre#shape", "x", ORIGIN)).toBe("/podcasts/jre?auth=x");
    expect(withAuthParam("https://evil.example/x", "x", ORIGIN)).toBe("/x?auth=x");
  });

  it("only normalises when no method is given", () => {
    expect(withAuthParam("/podcasts/jre?a=1#b", null, ORIGIN)).toBe("/podcasts/jre?a=1");
  });
});
