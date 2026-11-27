// Importing the route module transitively loads @/utils/apiSecurity, whose auth
// chain instantiates a Supabase client at module load (throws with no env). We only
// test the exported QuerySchema, so stub that side-effecting import out.
jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(),
  getClientIP: jest.fn(() => "203.0.113.7"),
}));

import { QuerySchema } from "@/app/api/v2/search/web-people/handler";

describe("web-people route QuerySchema", () => {
  it("accepts a normal query", () => {
    const parsed = QuerySchema.safeParse({ q: "sam altman" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.q).toBe("sam altman");
  });

  it("rejects a query shorter than 2 chars", () => {
    expect(QuerySchema.safeParse({ q: "s" }).success).toBe(false);
  });

  it("rejects a query longer than 80 chars", () => {
    expect(QuerySchema.safeParse({ q: "a".repeat(81) }).success).toBe(false);
  });

  it("accepts an 80-char query", () => {
    expect(QuerySchema.safeParse({ q: "a".repeat(80) }).success).toBe(true);
  });

  it("accepts provider 'openai', 'anthropic', and 'gemini'", () => {
    expect(QuerySchema.safeParse({ q: "sam altman", provider: "openai" }).success).toBe(true);
    expect(QuerySchema.safeParse({ q: "sam altman", provider: "anthropic" }).success).toBe(true);
    expect(QuerySchema.safeParse({ q: "sam altman", provider: "gemini" }).success).toBe(true);
  });

  it("rejects an unknown provider", () => {
    expect(QuerySchema.safeParse({ q: "sam altman", provider: "grok" }).success).toBe(false);
  });

  it("accepts nocache '1' and 'true'", () => {
    expect(QuerySchema.safeParse({ q: "sam altman", nocache: "1" }).success).toBe(true);
    expect(QuerySchema.safeParse({ q: "sam altman", nocache: "true" }).success).toBe(true);
  });

  it("rejects a non-whitelisted nocache value", () => {
    expect(QuerySchema.safeParse({ q: "sam altman", nocache: "yes" }).success).toBe(false);
  });
});

// ── surface (spend attribution) ───────────────────────────────────────────────
describe("web-people route surface param", () => {
  it("accepts the three real surfaces", () => {
    for (const surface of ["search_overlay", "engage_picker", "nominate"]) {
      expect(QuerySchema.safeParse({ q: "sam altman", surface }).success).toBe(true);
    }
  });

  it("is optional", () => {
    expect(QuerySchema.safeParse({ q: "sam altman" }).success).toBe(true);
  });

  it("rejects an unknown surface rather than storing junk", () => {
    expect(QuerySchema.safeParse({ q: "sam altman", surface: "nope" }).success).toBe(false);
  });
});
