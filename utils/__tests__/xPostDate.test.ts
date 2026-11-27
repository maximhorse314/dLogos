import { normalizeXPostDate, pickXPostDate, dateFromTweetId } from "@/utils/xPostDate";

describe("normalizeXPostDate", () => {
  it("returns null for empty/whitespace input", () => {
    expect(normalizeXPostDate(undefined)).toBeNull();
    expect(normalizeXPostDate(null)).toBeNull();
    expect(normalizeXPostDate("")).toBeNull();
    expect(normalizeXPostDate("   ")).toBeNull();
  });

  it("parses ISO 8601", () => {
    expect(normalizeXPostDate("2025-11-16T22:51:00.000Z")).toBe(
      "2025-11-16T22:51:00.000Z"
    );
  });

  it("parses X's rendered format with a middle dot", () => {
    expect(normalizeXPostDate("10:51 PM · Nov 16 2025")).toBe(
      new Date("Nov 16 2025 10:51 PM").toISOString()
    );
  });

  it("parses date-only strings", () => {
    expect(normalizeXPostDate("Nov 16 2025")).toBe(
      new Date("Nov 16 2025").toISOString()
    );
  });

  it("tolerates stray commas", () => {
    expect(normalizeXPostDate("10:51 PM · Nov 16, 2025")).toBe(
      new Date("Nov 16 2025 10:51 PM").toISOString()
    );
  });

  it("returns null for unparseable garbage", () => {
    expect(normalizeXPostDate("not a date")).toBeNull();
  });
});

describe("pickXPostDate", () => {
  it("prefers `timestamp` over other aliases", () => {
    const row = {
      timestamp: "Nov 16 2025",
      created_at: "Jan 1 2020",
    };
    expect(pickXPostDate(row)).toBe(new Date("Nov 16 2025").toISOString());
  });

  it("falls through the alias list when earlier columns are absent", () => {
    const row = { tweet_created_at: "Jan 1 2020" };
    expect(pickXPostDate(row)).toBe(new Date("Jan 1 2020").toISOString());
  });

  it("never reads scraped_at/uploaded_at/imported_at", () => {
    const row = { scraped_at: "Nov 16 2025", uploaded_at: "Nov 16 2025" } as Record<
      string,
      string | undefined
    >;
    expect(pickXPostDate(row)).toBeUndefined();
  });

  it("returns undefined when no column has a usable value", () => {
    expect(pickXPostDate({})).toBeUndefined();
    expect(pickXPostDate({ timestamp: "garbage" })).toBeUndefined();
  });
});

describe("dateFromTweetId", () => {
  it("decodes a real Snowflake status ID to its known creation date", () => {
    // https://x.com/i/status/1622533112574558209 — a real, non-deleted tweet
    // whose creation timestamp is public record.
    expect(dateFromTweetId("1622533112574558209")).toBe(
      "2023-02-06T09:50:13.902Z"
    );
  });

  it("returns null for short/placeholder IDs that aren't real Snowflake IDs", () => {
    // The download-example CSV in AddVoterFromCSVDialog uses fake 10-digit IDs
    // like this — must not be decoded as if they were real.
    expect(dateFromTweetId("1234567890")).toBeNull();
    expect(dateFromTweetId("20")).toBeNull();
  });

  it("returns null for non-numeric or empty input", () => {
    expect(dateFromTweetId(null)).toBeNull();
    expect(dateFromTweetId(undefined)).toBeNull();
    expect(dateFromTweetId("")).toBeNull();
    expect(dateFromTweetId("not-an-id")).toBeNull();
    expect(dateFromTweetId("12345abc678901234")).toBeNull();
  });

  it("returns null for a decoded date in the future (implausible ID)", () => {
    // A 20-digit all-9s value decodes to a date far past `Date.now()`.
    expect(dateFromTweetId("99999999999999999999")).toBeNull();
  });
});
