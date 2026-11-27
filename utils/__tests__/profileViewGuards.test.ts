import { isFanProfile, isKOLProfile } from "@/utils/utils";
import type { Profile } from "@/interfaces/petition";

// Minimal fixture — only the fields resolveProfileViewKind reads.
const profile = (overrides: Partial<Profile>): Profile =>
  ({ id: "p1", created_at: "", updated_at: "", ...overrides }) as Profile;

describe("isFanProfile / isKOLProfile — page_config.view_override precedence", () => {
  it("a low-follower fan profile forced to speaker renders as KOL", () => {
    const p = profile({ node_type: "fan", page_config: { view_override: "speaker" } });
    expect(isKOLProfile(p)).toBe(true);
    expect(isFanProfile(p)).toBe(false);
  });

  it("a real speaker forced to fan renders as fan", () => {
    const p = profile({ node_type: "kol", page_config: { view_override: "fan" } });
    expect(isFanProfile(p)).toBe(true);
    expect(isKOLProfile(p)).toBe(false);
  });

  it("with no override, node_type decides exactly as before", () => {
    expect(isKOLProfile(profile({ node_type: "kol" }))).toBe(true);
    expect(isFanProfile(profile({ node_type: "fan" }))).toBe(true);
    expect(isFanProfile(profile({ node_type: undefined }))).toBe(true);
  });
});
