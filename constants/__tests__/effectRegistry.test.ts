import { EFFECT_KEYS, parseEffect } from "@/constants/effect_registry";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";

describe("effect registry", () => {
  it("lists every key once", () => {
    expect(EFFECT_KEYS).toEqual(["vote.recorded", "profile.xHandleSet"]);
  });

  it("accepts a vote.recorded batch by signature ids and its source", () => {
    expect(parseEffect("vote.recorded", { signatureIds: [A, B], source: "import" })).toEqual({
      ok: true,
      effect: { key: "vote.recorded", payload: { signatureIds: [A, B], source: "import" } },
    });
  });

  it("refuses an unknown key, a bad payload and extra fields", () => {
    expect(parseEffect("vote.cast", { signatureIds: [A], source: "fan" })).toMatchObject({ ok: false });
    expect(parseEffect("vote.recorded", { signatureIds: [], source: "fan" })).toMatchObject({ ok: false });
    expect(parseEffect("vote.recorded", { signatureIds: ["nope"], source: "fan" })).toMatchObject({ ok: false });
    expect(parseEffect("vote.recorded", { signatureIds: [A], source: "bot" })).toMatchObject({ ok: false });
    // People by profile id only: a handle is never part of a payload.
    expect(parseEffect("profile.xHandleSet", { profileId: A, xHandle: "@ada" })).toMatchObject({ ok: false });
  });

  it("accepts profile.xHandleSet by profile id", () => {
    expect(parseEffect("profile.xHandleSet", { profileId: A })).toEqual({ ok: true, effect: { key: "profile.xHandleSet", payload: { profileId: A } } });
  });
});
