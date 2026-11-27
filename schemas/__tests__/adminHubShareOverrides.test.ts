import { PodcastPageConfigSchema } from "@/schemas/admin-ops/podcastPageConfig";
import { ProfilePageConfigSchema } from "@/schemas/admin-ops/profilePageConfig";
import { PageConfigSchema } from "@/schemas/admin-ops/podcastNominationMetadata";
import { ShareOverridesSchema } from "@/schemas/admin-ops/shareOverrides";
import { HubEntityRefSchema } from "@/schemas/adminHub";

/**
 * WHY THE SCHEMA HALF IS NOT OPTIONAL: all three page-config schemas reject (or,
 * for the nomination one, silently STRIP) keys they do not declare. A page that
 * carries a persisted `share_overrides` would therefore have its whole layout
 * save rejected — or its overrides dropped — on the next admin edit.
 */
describe("share_overrides on the three page configs", () => {
  const ov = { share_overrides: { speakerImageUrl: "https://a/b.jpg" } };

  it("is accepted by all three", () => {
    expect(PodcastPageConfigSchema.safeParse(ov).success).toBe(true);
    expect(ProfilePageConfigSchema.safeParse(ov).success).toBe(true);
    expect(PageConfigSchema.safeParse(ov).success).toBe(true);
  });

  /**
   * Acceptance is not enough for the nomination shape: `PageConfigSchema` is not
   * strict, so an UNDECLARED key parses fine and is then DROPPED — which is the
   * quieter half of the same bug. Assert the value survives the parse.
   */
  it("survives the parse rather than being stripped", () => {
    for (const schema of [PodcastPageConfigSchema, ProfilePageConfigSchema, PageConfigSchema]) {
      const parsed = schema.parse({ sections: [], ...ov }) as { share_overrides?: unknown };
      expect(parsed.share_overrides).toEqual({ speakerImageUrl: "https://a/b.jpg" });
    }
  });

  it("rejects unknown override keys and non-http URLs", () => {
    expect(ShareOverridesSchema.safeParse({ nope: "x" }).success).toBe(false);
    expect(ShareOverridesSchema.safeParse({ speakerImageUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(ShareOverridesSchema.safeParse({ speakerImageUrl: "ftp://a/b" }).success).toBe(false);
    // blank allowed = clear
    expect(ShareOverridesSchema.safeParse({ speakerImageUrl: "https://a/b.jpg", podcastImageUrl: "" }).success).toBe(true);
  });

  /**
   * CTA persistence (the hub half). The card RENDERER lives on the cards branch;
   * this schema is what stores and edits the two fields, so the checks that matter
   * here are that the http refine does NOT reach them and that a made-up style is
   * refused rather than stored for the renderer to fall over on.
   */
  it("accepts a CTA label and one of the five styles", () => {
    expect(ShareOverridesSchema.safeParse({ ctaLabel: "Vote now", ctaStyle: "gold" }).success).toBe(true);
    for (const ctaStyle of ["primary", "gold", "goldOutline", "secondary", "none"]) {
      expect(ShareOverridesSchema.safeParse({ ctaStyle }).success).toBe(true);
    }
  });

  it("does not apply the http rule to the CTA fields", () => {
    // A label is prose. If the URL refine leaked onto it, this would be rejected.
    expect(ShareOverridesSchema.safeParse({ ctaLabel: "Vote for this conversation" }).success).toBe(true);
  });

  it("rejects a style outside the five and a label past 40 characters", () => {
    expect(ShareOverridesSchema.safeParse({ ctaStyle: "rainbow" }).success).toBe(false);
    expect(ShareOverridesSchema.safeParse({ ctaLabel: "x".repeat(41) }).success).toBe(false);
    expect(ShareOverridesSchema.safeParse({ ctaLabel: `${"x".repeat(40)}  ` }).success).toBe(true);
  });

  it("treats blank as clear for both CTA fields, the same as every other key", () => {
    expect(ShareOverridesSchema.safeParse({ ctaLabel: "", ctaStyle: "" }).success).toBe(true);
    expect(ShareOverridesSchema.safeParse({ ctaLabel: "   " }).success).toBe(true);
  });

  it("carries the CTA fields through all three page configs", () => {
    const cta = { share_overrides: { ctaLabel: "Vote now", ctaStyle: "gold" } };
    for (const schema of [PodcastPageConfigSchema, ProfilePageConfigSchema, PageConfigSchema]) {
      const parsed = schema.parse({ sections: [], ...cta }) as { share_overrides?: unknown };
      expect(parsed.share_overrides).toEqual({ ctaLabel: "Vote now", ctaStyle: "gold" });
    }
  });

  it("rejects an override key an unknown-key page config would have smuggled in", () => {
    expect(PodcastPageConfigSchema.safeParse({ share_overrides: { nope: "https://a/b.jpg" } }).success).toBe(false);
    expect(ProfilePageConfigSchema.safeParse({ share_overrides: { nope: "https://a/b.jpg" } }).success).toBe(false);
    expect(PageConfigSchema.safeParse({ share_overrides: { nope: "https://a/b.jpg" } }).success).toBe(false);
  });
});

describe("HubEntityRefSchema", () => {
  const P = "10000000-0000-4000-8000-000000000001";
  const S = "20000000-0000-4000-8000-000000000002";

  it("accepts each kind with exactly the refs it needs", () => {
    expect(HubEntityRefSchema.safeParse({ kind: "podcast", podcastId: P }).success).toBe(true);
    expect(HubEntityRefSchema.safeParse({ kind: "speaker", profileId: S }).success).toBe(true);
    expect(HubEntityRefSchema.safeParse({ kind: "nomination", podcastId: P, profileId: S }).success).toBe(true);
  });

  it("rejects refs that do not match the kind", () => {
    expect(HubEntityRefSchema.safeParse({ kind: "podcast", profileId: S }).success).toBe(false);
    expect(HubEntityRefSchema.safeParse({ kind: "podcast", podcastId: P, profileId: S }).success).toBe(false);
    expect(HubEntityRefSchema.safeParse({ kind: "speaker", podcastId: P, profileId: S }).success).toBe(false);
    expect(HubEntityRefSchema.safeParse({ kind: "nomination", podcastId: P }).success).toBe(false);
    expect(HubEntityRefSchema.safeParse({ kind: "episode", podcastId: P }).success).toBe(false);
  });
});
