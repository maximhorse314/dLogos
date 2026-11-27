import { xHandleOfLinks } from "@/services/catalysts/add";

// The pure half of the invite. Its reads and writes, and the page's (the card's "No." among them), are
// tested on real SQL: services/__tests__/pglite/catalysts.pglite.ts and catalystPage.pglite.ts.

describe("xHandleOfLinks", () => {
  it("reads the handle from an x.com or twitter.com link, lowercased", () => {
    expect(xHandleOfLinks([{ platform: "website", url: "https://maya.blog" }, { platform: "x", url: "https://x.com/MayaWrites" }])).toBe("mayawrites");
    expect(xHandleOfLinks([{ url: "https://twitter.com/jack/" }])).toBe("jack");
    expect(xHandleOfLinks([{ url: "https://www.x.com/pete_rizzo_?s=21" }])).toBe("pete_rizzo_");
  });

  it("is null for anything that is not a profile link", () => {
    expect(xHandleOfLinks(null)).toBeNull();
    expect(xHandleOfLinks([{ url: "https://x.com/mayawrites/status/1" }])).toBeNull();
    expect(xHandleOfLinks([{ url: "https://example.com/x.com/maya" }])).toBeNull();
    expect(xHandleOfLinks([{ platform: "x" }])).toBeNull();
  });
});
