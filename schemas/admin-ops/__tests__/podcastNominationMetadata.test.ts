import {
  PageConfigSchema,
  whyThisMattersInsertSchema,
  NominationSectionIdSchema,
} from "../podcastNominationMetadata";

describe("PageConfigSchema", () => {
  it("accepts sections with title/subtitle, activity_feed_speed, and hidden", () => {
    const r = PageConfigSchema.safeParse({
      sections: [{ id: "context", visible: true, order: 5, title: "X", subtitle: "Y" }],
      activity_feed_speed: 30,
      hidden: true,
    });
    expect(r.success).toBe(true);
  });

  it("accepts null", () => {
    expect(PageConfigSchema.safeParse(null).success).toBe(true);
  });

  it("rejects an unknown section id", () => {
    const r = NominationSectionIdSchema.safeParse("not_a_section");
    expect(r.success).toBe(false);
  });
});

describe("whyThisMattersInsertSchema", () => {
  it("accepts a page_config-only upsert row", () => {
    const r = whyThisMattersInsertSchema.safeParse({
      podcast_id: "11111111-1111-1111-1111-111111111111",
      x_handle: "@jane",
      page_config: { hidden: false, sections: [] },
    });
    expect(r.success).toBe(true);
  });

  it("still rejects unknown columns (strict)", () => {
    const r = whyThisMattersInsertSchema.safeParse({
      podcast_id: "11111111-1111-1111-1111-111111111111",
      x_handle: "@jane",
      bogus: 1,
    });
    expect(r.success).toBe(false);
  });
});
