import { parseProfileViewParam, resolveProfileViewKind, withProfileView } from "@/lib/profile/viewOverride";

describe("resolveProfileViewKind — ?v= (forced) precedence", () => {
  it("a forced view beats the admin override and node_type", () => {
    expect(resolveProfileViewKind({ node_type: "fan", page_config: { view_override: "fan" } }, "speaker")).toBe("kol");
    expect(resolveProfileViewKind({ node_type: "kol", page_config: { view_override: "speaker" } }, "fan")).toBe("fan");
  });

  it("no forced view leaves the override → node_type order untouched", () => {
    expect(resolveProfileViewKind({ node_type: "kol", page_config: { view_override: "fan" } }, null)).toBe("fan");
    expect(resolveProfileViewKind({ node_type: "kol", page_config: undefined }, undefined)).toBe("kol");
  });
});

describe("parseProfileViewParam / withProfileView", () => {
  it("accepts only speaker / fan (first value of a repeated param)", () => {
    expect(parseProfileViewParam("speaker")).toBe("speaker");
    expect(parseProfileViewParam(["fan", "speaker"])).toBe("fan");
    expect(parseProfileViewParam("kol")).toBeNull();
    expect(parseProfileViewParam(undefined)).toBeNull();
  });

  it("appends ?v= to a path, or &v= after an existing query", () => {
    expect(withProfileView("/profiles/sama", "fan")).toBe("/profiles/sama?v=fan");
    expect(withProfileView("/profiles/sama?x=1", "speaker")).toBe("/profiles/sama?x=1&v=speaker");
  });
});

describe("resolveProfileViewKind", () => {
  it("returns the override when set to speaker, regardless of node_type", () => {
    expect(
      resolveProfileViewKind({ node_type: "fan", page_config: { view_override: "speaker" } }),
    ).toBe("kol");
  });

  it("returns the override when set to fan, regardless of node_type", () => {
    expect(
      resolveProfileViewKind({ node_type: "kol", page_config: { view_override: "fan" } }),
    ).toBe("fan");
  });

  it("falls back to node_type when the override is null", () => {
    expect(resolveProfileViewKind({ node_type: "kol", page_config: { view_override: null } })).toBe("kol");
    expect(resolveProfileViewKind({ node_type: "fan", page_config: { view_override: null } })).toBe("fan");
  });

  it("falls back to node_type when page_config is absent entirely", () => {
    expect(resolveProfileViewKind({ node_type: "kol", page_config: undefined })).toBe("kol");
    expect(resolveProfileViewKind({ node_type: "fan", page_config: undefined })).toBe("fan");
  });

  it("treats a non-kol node_type as fan (matches the pre-override isFanProfile/isKOLProfile contract)", () => {
    expect(resolveProfileViewKind({ node_type: undefined, page_config: undefined })).toBe("fan");
    expect(resolveProfileViewKind({ node_type: "org" as unknown as "fan", page_config: undefined })).toBe("fan");
  });
});
