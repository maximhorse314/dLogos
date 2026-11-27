import { PodcastPledgeCreateSchema } from "@/schemas/podcast-pledge";

const ORG_ID = "00000000-0000-4000-8000-000000000101";
const ATTEMPT_KEY = "11111111-1111-4111-8111-111111111111";

function base(overrides: Record<string, unknown> = {}) {
  return {
    total_amount_cents: 2500,
    attempt_key: ATTEMPT_KEY,
    is_public: true,
    ...overrides,
  };
}

describe("PodcastPledgeCreateSchema", () => {
  it("accepts an explicit conditional-only split", () => {
    const result = PodcastPledgeCreateSchema.safeParse(
      base({ split_now_percent: 0, split_later_percent: 100, nominee_slug: "lex-fridman" })
    );
    expect(result.success).toBe(true);
  });

  it("defaults an omitted split to conditional-only, so a collapsed client UI needs no split fields", () => {
    const result = PodcastPledgeCreateSchema.safeParse(base());
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.split_now_percent).toBe(0);
    expect(result.data.split_later_percent).toBe(100);
  });

  // D1: the send-now presets are not "unsupported for now", they are gone. A pledge
  // that charges today cannot honestly say "no charge until it happens".
  it.each([
    [100, 0],
    [20, 80],
    [50, 50],
    [1, 99],
    [99, 1],
  ])("rejects the %i/%i split", (now, later) => {
    const result = PodcastPledgeCreateSchema.safeParse(
      base({ split_now_percent: now, split_later_percent: later })
    );
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues[0]?.message).toContain("charged only after the episode happens");
  });

  it("never silently rewrites a send-now split into conditional-only", () => {
    // The dangerous alternative to rejecting: coercing 20/80 to 0/100 would change
    // what the fan agreed to without telling them.
    const result = PodcastPledgeCreateSchema.safeParse(
      base({ split_now_percent: 20, split_later_percent: 80 })
    );
    expect(result.success).toBe(false);
  });

  it("rejects splits that do not add up to 100", () => {
    const result = PodcastPledgeCreateSchema.safeParse(
      base({ split_now_percent: 0, split_later_percent: 90 })
    );
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues[0]?.message).toContain("add up to 100");
  });

  it("requires a uuid attempt key", () => {
    expect(PodcastPledgeCreateSchema.safeParse(base({ attempt_key: undefined })).success).toBe(false);
    expect(PodcastPledgeCreateSchema.safeParse(base({ attempt_key: "not-a-uuid" })).success).toBe(false);
  });

  /**
   * D4: the beneficiary is a property of the NOMINATION, set by an admin and resolved
   * server-side. It is no longer on the wire at all, so it can be neither required nor
   * honoured. A client still sending it has the key STRIPPED rather than refused, which
   * keeps an older build working while taking away its ability to steer where the money
   * goes.
   */
  it("no longer accepts a client-chosen beneficiary, and does not refuse one either", () => {
    const result = PodcastPledgeCreateSchema.safeParse(base({ recipient_organization_id: ORG_ID }));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).not.toHaveProperty("recipient_organization_id");
  });

  it("does not require a beneficiary to be named", () => {
    expect(PodcastPledgeCreateSchema.safeParse(base()).success).toBe(true);
  });

  // O1. These must match the DB CHECK exactly: zod refusing at one boundary while the
  // constraint refuses at another turns a readable message into an opaque 23514.
  it("bounds the amount at $1 and $250,000 (O1)", () => {
    expect(PodcastPledgeCreateSchema.safeParse(base({ total_amount_cents: 99 })).success).toBe(false);
    expect(PodcastPledgeCreateSchema.safeParse(base({ total_amount_cents: 100 })).success).toBe(true);
    expect(PodcastPledgeCreateSchema.safeParse(base({ total_amount_cents: 25_000_000 })).success).toBe(true);
    expect(PodcastPledgeCreateSchema.safeParse(base({ total_amount_cents: 25_000_001 })).success).toBe(false);
  });

  // The old $1,000 ceiling is gone. Asserted so nobody reinstates it by reflex when
  // reading a five-figure pledge as a typo.
  it("accepts an amount the old $1,000 ceiling refused", () => {
    expect(PodcastPledgeCreateSchema.safeParse(base({ total_amount_cents: 100_001 })).success).toBe(true);
  });

  it("states the bounds in dollars rather than as a rate", () => {
    const tooSmall = PodcastPledgeCreateSchema.safeParse(base({ total_amount_cents: 1 }));
    expect(tooSmall.success).toBe(false);
    if (tooSmall.success) return;
    expect(tooSmall.error.issues[0]?.message).toContain("$1");
    expect(tooSmall.error.issues[0]?.message).not.toContain("%");
  });

  it("still requires whole cents", () => {
    expect(PodcastPledgeCreateSchema.safeParse(base({ total_amount_cents: 2500.5 })).success).toBe(false);
  });
});
