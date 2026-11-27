/** @jest-environment jsdom */
import { armReturnScroll, rememberLeaveScroll, takeReturnScroll } from "@/app/_shared/lib/returnScroll";

describe("returnScroll", () => {
  beforeEach(() => sessionStorage.clear());

  it("returns the page's scroll once the flow armed it", () => {
    rememberLeaveScroll("/podcasts/foo", 1234.4);
    armReturnScroll();
    expect(takeReturnScroll("/podcasts/foo")).toBe(1234);
    expect(takeReturnScroll("/podcasts/foo")).toBeNull();
  });

  it("ignores a page left for anywhere but the flow", () => {
    rememberLeaveScroll("/podcasts/foo", 800);
    expect(takeReturnScroll("/podcasts/foo")).toBeNull();
  });

  it("drops the record on a landing elsewhere", () => {
    rememberLeaveScroll("/podcasts/foo", 800);
    armReturnScroll();
    expect(takeReturnScroll("/explore")).toBeNull();
    expect(takeReturnScroll("/podcasts/foo")).toBeNull();
  });

  it("keeps the armed record across a reload inside the flow", () => {
    rememberLeaveScroll("/", 500);
    armReturnScroll();
    armReturnScroll();
    expect(takeReturnScroll("/")).toBe(500);
  });
});
