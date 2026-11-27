import { PodcastDescriptionSchema } from "@/schemas/seeding/podcastDescription";
import { PodcastHostSocialsSchema } from "@/schemas/seeding/podcastHostSocials";

describe("PodcastDescriptionSchema", () => {
  it("accepts a non-empty description", () => {
    expect(PodcastDescriptionSchema.parse({ description: "A great show" })).toEqual({
      description: "A great show",
    });
  });
  it("rejects an empty description", () => {
    expect(() => PodcastDescriptionSchema.parse({ description: "" })).toThrow();
  });
});

// PodcastCategoriesSchema is gone — the podcast surface now uses the generalized
// TAXONOMY_SCHEMAS.podcast (categories + tags), covered in ./taxonomy.test.ts.
// Note one of its assertions was deliberately RETIRED rather than moved: the old schema
// defaulted `categories` to [] when omitted, whereas the taxonomy contract requires at
// least one, because an empty array persists as "seeded but empty" and reads back as
// never-seeded to checkMissingPodcastSections.

describe("PodcastHostSocialsSchema (multiple hosts)", () => {
  it("accepts a hosts array + social links", () => {
    const r = PodcastHostSocialsSchema.parse({
      hosts: [{ name: "Jane Doe", x_handle: "@jane" }, { name: "Co Host" }],
      social_links: [{ name: "X", url: "https://x.com/jane" }],
    });
    expect(r).toEqual({
      hosts: [{ name: "Jane Doe", x_handle: "@jane" }, { name: "Co Host" }],
      social_links: [{ name: "X", url: "https://x.com/jane" }],
    });
  });
  it("defaults hosts and social_links to empty arrays", () => {
    expect(PodcastHostSocialsSchema.parse({})).toEqual({ hosts: [], social_links: [] });
  });
  it("rejects a host with an empty name", () => {
    expect(() => PodcastHostSocialsSchema.parse({ hosts: [{ name: "" }] })).toThrow();
  });
  it("rejects a social link with a non-url", () => {
    expect(() =>
      PodcastHostSocialsSchema.parse({ hosts: [{ name: "Jane" }], social_links: [{ name: "X", url: "nope" }] }),
    ).toThrow();
  });
});
