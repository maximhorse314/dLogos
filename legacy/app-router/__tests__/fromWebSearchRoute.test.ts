// Importing the route module transitively loads @/utils/apiSecurity (whose auth
// chain instantiates a Supabase client at module load) and
// @/services/nomineeProfileService (which pulls the Elasticsearch client at module
// load). We only exercise the exported BodySchema here, so stub both side-effecting
// imports out. Mirrors services/__tests__/webPeopleSearch.route.test.ts.
jest.mock("@/utils/apiSecurity", () => ({ withPublicReadApi: jest.fn() }));
jest.mock("@/services/nomineeProfileService", () => ({
  createProfileFromWebPerson: jest.fn(),
}));

import { BodySchema } from "@/app/api/v2/profiles/from-web-search/handler";

const VALID_UUID = "123e4567-e89b-12d3-a456-426614174000";

describe("from-web-search BodySchema", () => {
  it("accepts a valid uuid search_id and a 16-char person_key", () => {
    const parsed = BodySchema.safeParse({
      search_id: VALID_UUID,
      person_key: "a".repeat(16),
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.search_id).toBe(VALID_UUID);
      expect(parsed.data.person_key).toBe("a".repeat(16));
      expect(parsed.data.force).toBeUndefined();
    }
  });

  it("accepts force: true", () => {
    const parsed = BodySchema.safeParse({
      search_id: VALID_UUID,
      person_key: "a".repeat(16),
      force: true,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.force).toBe(true);
  });

  it("rejects a non-uuid search_id", () => {
    expect(
      BodySchema.safeParse({ search_id: "not-a-uuid", person_key: "a".repeat(16) }).success,
    ).toBe(false);
  });

  it("rejects a 7-char person_key (below min 8)", () => {
    expect(
      BodySchema.safeParse({ search_id: VALID_UUID, person_key: "a".repeat(7) }).success,
    ).toBe(false);
  });

  it("rejects a 65-char person_key (above max 64)", () => {
    expect(
      BodySchema.safeParse({ search_id: VALID_UUID, person_key: "a".repeat(65) }).success,
    ).toBe(false);
  });

  it("rejects a missing person_key", () => {
    expect(BodySchema.safeParse({ search_id: VALID_UUID }).success).toBe(false);
  });
});
