import { nomineeKey, nomineeRpcFilter, type ResolvedNominee } from "../nomineeIdentity";

const xless: ResolvedNominee = { id: "id-1", slug: "ada-historian-a1b2c3", x_handle: null };
const withX: ResolvedNominee = { id: "id-2", slug: "elon-musk-bd8ff6", x_handle: "@elonmusk" };
const legacy: ResolvedNominee = { id: null, slug: null, x_handle: "@ghosthandle" };

describe("nomineeKey", () => {
  it("prefers the slug", () => {
    expect(nomineeKey(withX)).toBe("elon-musk-bd8ff6");
    expect(nomineeKey(xless)).toBe("ada-historian-a1b2c3");
  });
  it("falls back to the bare lowercase handle on the legacy path", () => {
    expect(nomineeKey(legacy)).toBe("ghosthandle");
  });
  it("throws when neither identifier exists", () => {
    expect(() => nomineeKey({ id: null, slug: null, x_handle: null })).toThrow(
      "ResolvedNominee has neither slug nor x_handle",
    );
  });
  it("throws on the empty-string sentinel (x_handle: \"\" is not an identifier)", () => {
    expect(() => nomineeKey({ id: null, slug: null, x_handle: "" })).toThrow();
    expect(() => nomineeRpcFilter({ id: null, slug: null, x_handle: "" })).toThrow();
  });
});

describe("nomineeRpcFilter", () => {
  it("filters by profile id when known", () => {
    expect(nomineeRpcFilter(xless)).toEqual({ p_nominee_profile_id: "id-1" });
  });
  it("falls back to the handle on the legacy path", () => {
    expect(nomineeRpcFilter(legacy)).toEqual({ p_x_handle: "@ghosthandle" });
  });
});
