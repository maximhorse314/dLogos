import { CatalystsSchema } from "../catalysts";

describe("CatalystsSchema", () => {
  it("accepts an empty list (research can honestly find nobody)", () => {
    expect(CatalystsSchema.parse({ catalysts: [] })).toEqual({ catalysts: [] });
  });

  it("defaults x_handle and catalyst_profile_id", () => {
    const out = CatalystsSchema.parse({ catalysts: [{ name: "Jane Doe", comment: "Covers this." }] });
    expect(out.catalysts[0].x_handle).toBe("");
    expect(out.catalysts[0].catalyst_profile_id).toBeNull();
  });

  it("caps the list at 10", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => ({ name: `P${i}`, comment: "c" }));
    expect(CatalystsSchema.safeParse({ catalysts: eleven }).success).toBe(false);
  });
});
