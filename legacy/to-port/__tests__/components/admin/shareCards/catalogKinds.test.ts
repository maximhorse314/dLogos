import { CATALOG_KINDS } from "../../../../components/admin/shareCards/ShareCardsCatalog";
import { CANDIDATE_ENTITY, type CandidateKind } from "@/lib/share-templates/shared/types";

/**
 * The catalog is the one place an admin sees every share card, so a family
 * missing from its list is simply absent from the page and nothing else would
 * notice. This pins it to the register.
 */
describe("CATALOG_KINDS", () => {
  const registered = Object.keys(CANDIDATE_ENTITY) as CandidateKind[];

  it("lists every registered card family exactly once", () => {
    const kinds = CATALOG_KINDS.map((c) => c.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect([...kinds].sort()).toEqual([...registered].sort());
  });

  it("files each family under the page kind it is shared from", () => {
    for (const { kind, entity } of CATALOG_KINDS) {
      expect(entity).toBe(CANDIDATE_ENTITY[kind]);
    }
  });

  it("keeps each page kind's families together (one heading per kind)", () => {
    const order = CATALOG_KINDS.map((c) => c.entity).filter((e, i, a) => i === 0 || a[i - 1] !== e);
    expect(order).toEqual(["nomination", "podcast", "speaker"]);
  });
});
