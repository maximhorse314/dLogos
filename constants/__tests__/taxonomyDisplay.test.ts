import { resolveDisplayTaxonomy } from "@/constants/taxonomyDisplay";

describe("resolveDisplayTaxonomy", () => {
  it("puts categories first, then tags, as one flat list", () => {
    expect(resolveDisplayTaxonomy(["ai", "crypto"], ["AI Safety"])).toEqual([
      { key: "ai", label: "Artificial Intelligence", kind: "category" },
      { key: "crypto", label: "Crypto & Blockchain", kind: "category" },
      { key: "ai-safety", label: "AI Safety", kind: "tag" },
    ]);
  });

  it("resolves category slugs to their registry labels", () => {
    // The reader never sees a raw slug — that is the point of flattening to {key,label}.
    expect(resolveDisplayTaxonomy(["mental-health"], [])[0].label).toBe("Mental Health");
  });

  it("renders an unknown slug as itself rather than dropping it", () => {
    // A slug written to the DB ahead of the registry should degrade visibly, not vanish.
    expect(resolveDisplayTaxonomy(["not-in-registry"], [])).toEqual([
      { key: "not-in-registry", label: "not-in-registry", kind: "category" },
    ]);
  });

  it("derives a slug-shaped key for tags, which have none stored", () => {
    expect(resolveDisplayTaxonomy([], ["Murder Investigations"])).toEqual([
      { key: "murder-investigations", label: "Murder Investigations", kind: "tag" },
    ]);
  });

  it("preserves tag casing so acronyms survive to the chip", () => {
    expect(resolveDisplayTaxonomy([], ["mRNA Vaccines"])[0].label).toBe("mRNA Vaccines");
  });

  it("dedupes a tag whose derived key collides with a category slug already shown", () => {
    // The `law` category and a "law" tag are one chip, not two. Note the collision is on
    // the KEY, so the category's registry label wins and the tag's spelling is dropped.
    expect(resolveDisplayTaxonomy(["law"], ["Law"])).toEqual([
      { key: "law", label: "Law & Justice", kind: "category" },
    ]);
  });

  it("dedupes repeated entries within each layer", () => {
    expect(resolveDisplayTaxonomy(["ai", "ai"], ["Alignment", "alignment"])).toHaveLength(2);
  });

  it("skips blanks and tolerates null/undefined on either side", () => {
    expect(resolveDisplayTaxonomy(["", "  "], ["", "   "])).toEqual([]);
    expect(resolveDisplayTaxonomy(null, undefined)).toEqual([]);
    expect(resolveDisplayTaxonomy(undefined, ["Parole"])).toHaveLength(1);
  });
});
