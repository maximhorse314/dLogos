import type { ResolvedBeneficiary, VerifiedOrganization } from "@/interfaces/pledge";
import { deriveChosenBy, pickBeneficiary, toPublicBeneficiaryList } from "@/lib/pledging/beneficiary";

/**
 * The pure beneficiary helpers. The resolution itself (the tiers, S21 eligibility, the global
 * default) is `services/pledges/beneficiaryReads.ts`, tested against real SQL in
 * `services/__tests__/pglite/pledgeBeneficiary.pglite.ts`.
 */

const org = (id: string, name: string): VerifiedOrganization => ({
  id,
  name,
  website_url: "https://example.org",
  display_description: "d",
  ein: "12-3456789",
  is_active: true,
  is_501c3_verified: true,
  total_raised_cents: 0,
  total_backers_count: 0,
});

const beneficiary = (id: string, position: number, chosen_by: ResolvedBeneficiary["chosen_by"]): ResolvedBeneficiary => ({
  assignment_id: `a-${id}`,
  set_by_role: "admin",
  position,
  chosen_by,
  is_podcast_default: false,
  source: "nomination",
  organization: org(id, `Cause ${id}`),
  organization_name_snapshot: `Snapshot ${id}`,
  organization_ein_snapshot: "12-3456789",
});

const SET = [beneficiary("1", 1, "speaker"), beneficiary("2", 2, "dlogos"), beneficiary("3", 3, "fans")];

describe("pickBeneficiary", () => {
  it("defaults to the primary, picks the named one, and refuses an organization outside the set", () => {
    expect(pickBeneficiary(SET).assignment_id).toBe("a-1");
    expect(pickBeneficiary(SET, "2").assignment_id).toBe("a-2");
    expect(() => pickBeneficiary(SET, "99")).toThrow(expect.objectContaining({ code: "pledge_beneficiary_not_offered" }));
  });
});

describe("deriveChosenBy", () => {
  it("keeps an admin's explicit value, else reads set_by_role (a legacy admin row is dLogos's)", () => {
    expect(deriveChosenBy({ chosen_by: "fans", set_by_role: "admin" })).toBe("fans");
    expect(deriveChosenBy({ chosen_by: null, set_by_role: "podcaster" })).toBe("show");
    expect(deriveChosenBy({ chosen_by: "nonsense", set_by_role: "admin" })).toBe("dlogos");
  });
});

describe("toPublicBeneficiaryList", () => {
  it("is the primary with every option, snapshots as the names", () => {
    const list = toPublicBeneficiaryList(SET);
    expect(list.assignment_id).toBe("a-1");
    expect(list.organization.name).toBe("Snapshot 1");
    expect(list.beneficiaries?.map((b) => [b.position, b.chosen_by])).toEqual([[1, "speaker"], [2, "dlogos"], [3, "fans"]]);
  });
});
