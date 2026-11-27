import { readNavDepth, recordNavDepth } from "../navDepth";

beforeEach(() => {
  window.sessionStorage.clear();
  jest.restoreAllMocks();
});

describe("navDepth", () => {
  it("reads 1 before anything is recorded", () => {
    expect(readNavDepth()).toBe(1);
  });

  it("counts each new pathname", () => {
    recordNavDepth("/explore");
    expect(readNavDepth()).toBe(1);
    recordNavDepth("/profiles/john-carmack-d3a001");
    expect(readNavDepth()).toBe(2);
  });

  it("counts the same pathname once (strict-mode double effect, reload)", () => {
    recordNavDepth("/explore");
    recordNavDepth("/explore");
    expect(readNavDepth()).toBe(1);
  });

  it("counts a return to an earlier page as a new step", () => {
    recordNavDepth("/explore");
    recordNavDepth("/podcasts/jre");
    recordNavDepth("/explore");
    expect(readNavDepth()).toBe(3);
  });

  it("treats unreadable storage as depth 1", () => {
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readNavDepth()).toBe(1);
  });

  it("does not throw when storage refuses writes", () => {
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => recordNavDepth("/explore")).not.toThrow();
    expect(readNavDepth()).toBe(1);
  });

  it("ignores a corrupt stored value", () => {
    window.sessionStorage.setItem("dlogos:nav-depth", "not json");
    expect(readNavDepth()).toBe(1);
    recordNavDepth("/explore");
    expect(readNavDepth()).toBe(1);
  });
});
