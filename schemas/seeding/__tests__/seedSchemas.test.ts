import { EmbeddedMediaSchema } from "@/schemas/seeding/embeddedMedia";
import { UpdatesSchema } from "@/schemas/seeding/updates";
import { CatalystsSchema } from "@/schemas/seeding/catalysts";

describe("EmbeddedMediaSchema", () => {
  it("accepts a valid items array", () => {
    const r = EmbeddedMediaSchema.parse({ items: [{ url: "https://x.com/a/1", description: "note" }] });
    expect(r.items).toHaveLength(1);
  });
  it("allows an empty items array (the model may legitimately find no embeds)", () => {
    expect(EmbeddedMediaSchema.parse({ items: [] })).toEqual({ items: [] });
  });
  it("rejects a non-url", () => {
    expect(() => EmbeddedMediaSchema.parse({ items: [{ url: "nope", description: "x" }] })).toThrow();
  });
});

describe("UpdatesSchema", () => {
  it("defaults an empty title and keeps content", () => {
    const r = UpdatesSchema.parse({ updates: [{ content: "Created" }] });
    expect(r.updates[0]).toEqual({ title: "", content: "Created" });
  });
  it("rejects more than five updates", () => {
    const many = Array.from({ length: 6 }, () => ({ content: "x" }));
    expect(() => UpdatesSchema.parse({ updates: many })).toThrow();
  });
});

describe("CatalystsSchema", () => {
  it("accepts a catalyst with required name + comment and defaults the rest", () => {
    const r = CatalystsSchema.parse({ catalysts: [{ name: "Jo", comment: "aligned" }] });
    expect(r.catalysts[0]).toEqual({
      name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "",
      type: "person", x_handle: "", catalyst_profile_id: null,
    });
  });
  it("rejects a catalyst missing comment", () => {
    expect(() => CatalystsSchema.parse({ catalysts: [{ name: "Jo" }] })).toThrow();
  });
  // Catalyst research (2026-09-28): an empty list is a real answer (nobody verifiable),
  // recorded as "found nobody" rather than a generation failure.
  it("accepts an empty catalysts array", () => {
    expect(CatalystsSchema.parse({ catalysts: [] })).toEqual({ catalysts: [] });
  });
});
