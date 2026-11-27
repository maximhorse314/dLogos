import { podcastEmbeddedMediaInsertSchema } from "@/schemas/admin-ops/podcastEmbeddedMedia";
import { nominationUpdatesInsertSchema } from "@/schemas/admin-ops/nominationUpdates";
import { catalystsInsertSchema } from "@/schemas/admin-ops/nominationCatalysts";

const uuid = "11111111-1111-1111-1111-111111111111";

describe("podcastEmbeddedMediaInsertSchema", () => {
  const good = {
    podcast_id: uuid, x_handle: "@n", asset_url: "https://x.com/a/1",
    description: "note", order: 0, status: "approved", asset_type: "media",
    show_on_podcast: false, show_on_speaker: false, show_on_nomination: true,
    creator_id: uuid, approver_id: uuid, approved_at: "2026-06-17T00:00:00.000Z",
  };
  it("accepts the full formatRows row shape", () => {
    expect(podcastEmbeddedMediaInsertSchema.safeParse(good).success).toBe(true);
  });
  it("rejects an unknown extra column (strict)", () => {
    expect(podcastEmbeddedMediaInsertSchema.safeParse({ ...good, bogus: 1 }).success).toBe(false);
  });
  it("rejects a bad status enum", () => {
    expect(podcastEmbeddedMediaInsertSchema.safeParse({ ...good, status: "live" }).success).toBe(false);
  });
});

describe("nominationUpdatesInsertSchema", () => {
  it("accepts a null title", () => {
    const r = nominationUpdatesInsertSchema.safeParse({
      podcast_id: uuid, x_handle: "@n", title: null, content: "hi", author_id: uuid,
    });
    expect(r.success).toBe(true);
  });
  it("rejects empty content", () => {
    expect(nominationUpdatesInsertSchema.safeParse({
      podcast_id: uuid, x_handle: "@n", title: null, content: "", author_id: uuid,
    }).success).toBe(false);
  });
});

describe("catalystsInsertSchema (comment added)", () => {
  it("accepts a comment field", () => {
    const r = catalystsInsertSchema.safeParse({
      podcast_id: uuid, x_handle: "@n", name: "Jo", comment: "aligned",
      descriptor: null, social_url: null, image_url: null, display_order: 0, created_by: uuid,
    });
    expect(r.success).toBe(true);
  });

  // The seeding schema (schemas/seeding/catalysts.ts) intentionally allows
  // social_url/image_url to be any ≤500-char string (the model returns a bare
  // handle / "N/A" when it can't verify a URL), and formatRows passes those
  // through. The WRITE schema must therefore NOT demand .url(), or a generated
  // catalyst would pass generation and then fail the save.
  it("accepts a non-URL but bounded string for social_url/image_url", () => {
    const r = catalystsInsertSchema.safeParse({
      podcast_id: uuid, x_handle: "@n", name: "Jo", comment: "aligned",
      social_url: "@jo_handle", image_url: "not a url",
    });
    expect(r.success).toBe(true);
  });

  it("rejects an over-long social_url (>500 chars)", () => {
    const r = catalystsInsertSchema.safeParse({
      podcast_id: uuid, x_handle: "@n", name: "Jo", comment: "aligned",
      social_url: "x".repeat(501),
    });
    expect(r.success).toBe(false);
  });
});
