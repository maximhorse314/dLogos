import { isUuid } from "../isUuid";

describe("isUuid", () => {
  test("accepts canonical UUIDs (any case)", () => {
    expect(isUuid("9b2f6a44-1c3d-4e5f-8a9b-0c1d2e3f4a5b")).toBe(true);
    expect(isUuid("9B2F6A44-1C3D-4E5F-8A9B-0C1D2E3F4A5B")).toBe(true);
  });

  test("rejects handle-shaped ids carried by engage speaker objects", () => {
    // V3 leaderboard share context puts the xHandle in speaker.id — that must
    // never be sent as nominee_profile_id.
    expect(isUuid("@saylor")).toBe(false);
    expect(isUuid("saylor")).toBe(false);
  });

  test("rejects empty / null / undefined / near-miss strings", () => {
    expect(isUuid("")).toBe(false);
    expect(isUuid(null)).toBe(false);
    expect(isUuid(undefined)).toBe(false);
    expect(isUuid("9b2f6a44-1c3d-4e5f-8a9b-0c1d2e3f4a5")).toBe(false); // short
    expect(isUuid("9b2f6a441c3d4e5f8a9b0c1d2e3f4a5b")).toBe(false); // no dashes
  });
});
