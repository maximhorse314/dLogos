import { CreateEpisodeCommentSchema, UpsertRatingSchema } from "../episode";

describe("CreateEpisodeCommentSchema", () => {
  test("accepts a top-level comment with null timestamp and null parent", () => {
    const r = CreateEpisodeCommentSchema.safeParse({
      content: "hello world!",
      timestamp_ms: null,
      parent_comment_id: null,
    });
    expect(r.success).toBe(true);
  });

  test("accepts a pinned reply with uuid parent", () => {
    const r = CreateEpisodeCommentSchema.safeParse({
      content: "reply",
      timestamp_ms: 754_000,
      parent_comment_id: "580dce83-cf83-4644-be92-9a7d34dbbba8",
    });
    expect(r.success).toBe(true);
  });

  test("rejects a non-uuid parent", () => {
    const r = CreateEpisodeCommentSchema.safeParse({
      content: "x",
      parent_comment_id: "nope",
    });
    expect(r.success).toBe(false);
  });
});

describe("UpsertRatingSchema (half-star grid)", () => {
  test.each([0.5, 3, 4.5, 5])("accepts %p", (stars) => {
    expect(UpsertRatingSchema.safeParse({ stars }).success).toBe(true);
  });
  test.each([0, 4.3, 5.5, -1])("rejects %p", (stars) => {
    expect(UpsertRatingSchema.safeParse({ stars }).success).toBe(false);
  });
});
