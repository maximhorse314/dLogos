import {
  UpsertRatingSchema,
  SaveKindSchema,
  CreateEpisodeCommentSchema,
} from "@/schemas/episode";

describe("UpsertRatingSchema", () => {
  it("accepts stars 1-5 with optional review", () => {
    expect(UpsertRatingSchema.safeParse({ stars: 5 }).success).toBe(true);
    expect(UpsertRatingSchema.safeParse({ stars: 3, review: "solid" }).success).toBe(true);
  });
  // HALF-STARS ARE VALID. The schema is .min(0.5).max(5).multipleOf(0.5), so the
  // granularity is a half star, not a whole one — this assertion previously demanded
  // 4.5 be rejected and had been failing since the schema gained multipleOf(0.5).
  it("accepts half stars", () => {
    expect(UpsertRatingSchema.safeParse({ stars: 4.5 }).success).toBe(true);
    expect(UpsertRatingSchema.safeParse({ stars: 0.5 }).success).toBe(true);
  });
  it("rejects stars outside 0.5-5 and values off the half-star grid", () => {
    expect(UpsertRatingSchema.safeParse({ stars: 0 }).success).toBe(false);
    expect(UpsertRatingSchema.safeParse({ stars: 6 }).success).toBe(false);
    expect(UpsertRatingSchema.safeParse({ stars: 4.3 }).success).toBe(false);
  });
  it("rejects reviews over 2000 chars", () => {
    expect(
      UpsertRatingSchema.safeParse({ stars: 4, review: "x".repeat(2001) }).success
    ).toBe(false);
  });
});

describe("SaveKindSchema", () => {
  it("accepts only watchlist/favorite", () => {
    expect(SaveKindSchema.safeParse("watchlist").success).toBe(true);
    expect(SaveKindSchema.safeParse("favorite").success).toBe(true);
    expect(SaveKindSchema.safeParse("like").success).toBe(false);
  });
});

describe("CreateEpisodeCommentSchema", () => {
  it("requires non-empty content", () => {
    expect(CreateEpisodeCommentSchema.safeParse({ content: "" }).success).toBe(false);
    expect(CreateEpisodeCommentSchema.safeParse({ content: "gm" }).success).toBe(true);
  });
  it("accepts null timestamp_ms (non-pinned comments send null)", () => {
    expect(
      CreateEpisodeCommentSchema.safeParse({ content: "no pin", timestamp_ms: null }).success
    ).toBe(true);
  });
  it("accepts optional timestamp_ms >= 0 and parent id", () => {
    expect(
      CreateEpisodeCommentSchema.safeParse({ content: "at the 1h mark", timestamp_ms: 3600000 }).success
    ).toBe(true);
    expect(
      CreateEpisodeCommentSchema.safeParse({ content: "x", timestamp_ms: -5 }).success
    ).toBe(false);
  });
});
