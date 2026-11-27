// components/admin/hub/__tests__/logic.test.ts
import {
  postLength,
  POST_MAX,
  sectionFromQuery,
  withHubSection,
  milestoneRuleState,
} from "@/components/admin/hub/logic";
import { MILESTONE_RULES } from "@/constants/milestone_registry";

describe("postLength", () => {
  it("counts every URL as 23 characters (t.co)", () => {
    expect(postLength("hello")).toBe(5);
    expect(postLength("see https://dlogos.xyz/podcasts/x/guests/y")).toBe(4 + 23);
    expect(postLength("a https://x.co b http://y.co")).toBe(2 + 23 + 3 + 23);
  });
  it("exposes the 280 limit", () => expect(POST_MAX).toBe(280));
});

describe("sectionFromQuery / withHubSection", () => {
  it("reads a valid section and ignores junk", () => {
    expect(sectionFromQuery({ hub: "compose" })).toBe("compose");
    expect(sectionFromQuery({ hub: "nope" })).toBeNull();
    expect(sectionFromQuery({})).toBeNull();
    expect(sectionFromQuery({ hub: ["milestones", "x"] })).toBe("milestones");
  });
  it("writes and clears the hub key without touching other params", () => {
    expect(withHubSection({ f: "shape" }, "share")).toEqual({ f: "shape", hub: "share" });
    expect(withHubSection({ f: "shape", hub: "share" }, null)).toEqual({ f: "shape" });
  });
});

describe("milestoneRuleState", () => {
  const votes = MILESTONE_RULES.find((r) => r.key === "nomination.votes")!;
  it("reports fired and next for a ladder rule", () => {
    const s = milestoneRuleState(votes, [5, 10, 50], 12, [5, 10]);
    expect(s.firedAt).toBe(10);
    expect(s.nextAt).toBe(50);
  });
  it("a value we do not have is unknown, never zero", () => {
    const s = milestoneRuleState(votes, [5, 10], null, []);
    expect(s.current).toBeNull();
    expect(s.nextAt).toBeNull();
    expect(s.firedAt).toBeNull();
  });
  it("event and cadence rules carry no ladder", () => {
    const featured = MILESTONE_RULES.find((r) => r.key === "nomination.comment_featured")!;
    const s = milestoneRuleState(featured, null, null, []);
    expect(s.ladder).toBeNull();
    expect(s.nextAt).toBeNull();
  });
});
