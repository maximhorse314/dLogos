import { PLEDGE_SUGGESTED_CENTS, pledgeTakeoverStrings, pledgeTitlePairs } from "@/lib/nominate/pledgeLogic";
import { HOW_PLEDGING_WORKS, PLEDGE_CHARGE_CONDITION_SHORT } from "@/lib/pledging/copy";

/**
 * The pledge step's rotating title and subtext. Each pair states something the system
 * actually does; a pair that needs a figure we do not have is left out rather than
 * rendered with a zero or a blank (the board's totals can be unknown).
 */
const base = {
  totalCents: 142_500 as number | null,
  backers: 7 as number | null,
  guestName: "Michael Saylor",
  showName: "The Joe Rogan Experience",
  beneficiaryName: "St. Jude Children's Research Hospital" as string | null,
  amountCents: 2_500 as number | null,
  earmarkCents: 2_375 as number | null,
};

describe("pledgeTitlePairs", () => {
  it("offers five pairs when every figure is known, opening on the mechanism", () => {
    const pairs = pledgeTitlePairs(base);
    expect(pairs).toHaveLength(5);
    expect(pairs[0]).toEqual({
      title: "Pledge now. Pay only if the episode is published.",
      subtext: `$1,425 from 7 backers so far. ${HOW_PLEDGING_WORKS[0]}`,
    });
    expect(pairs[1].subtext).toBe(
      "Charged only if Michael Saylor's episode on The Joe Rogan Experience is published. If it doesn't happen, you pay nothing.",
    );
    expect(pairs[2].subtext).toBe("St. Jude Children's Research Hospital receives $23.75 if the episode is published.");
    expect(pairs[3].subtext).toBe(PLEDGE_CHARGE_CONDITION_SHORT);
    expect(pairs[4].subtext).toBe("$1,425 is waiting on this episode. Add yours.");
  });

  it("drops the board's figures when the totals are unknown, and never prints a zero", () => {
    const pairs = pledgeTitlePairs({ ...base, totalCents: null, backers: null });
    expect(pairs[0].subtext).toBe(HOW_PLEDGING_WORKS[0]);
    expect(pairs.some((p) => p.title === "Votes ask. Pledges commit.")).toBe(false);
    expect(pairs.map((p) => p.subtext).join(" ")).not.toMatch(/\$0\b/);
  });

  it("treats an empty board like an unknown one for the waiting line", () => {
    const pairs = pledgeTitlePairs({ ...base, totalCents: 0, backers: 0 });
    expect(pairs[0].subtext).toBe(HOW_PLEDGING_WORKS[0]);
    expect(pairs.some((p) => p.title === "Votes ask. Pledges commit.")).toBe(false);
  });

  it("drops the earmark pair without a beneficiary or a valid amount", () => {
    expect(pledgeTitlePairs({ ...base, beneficiaryName: null }).some((p) => p.title.startsWith("Your pledge is released"))).toBe(false);
    expect(pledgeTitlePairs({ ...base, amountCents: null }).some((p) => p.title.startsWith("Your pledge is released"))).toBe(false);
  });

  it("uses the singular for one backer", () => {
    expect(pledgeTitlePairs({ ...base, totalCents: 2_500, backers: 1 })[0].subtext).toBe(
      `$25 from 1 backer so far. ${HOW_PLEDGING_WORKS[0]}`,
    );
  });

  /* The central register (lib/pledging/__tests__/copyRegister.test.ts) holds every
     enumerated string to the house rules; the pairs are enumerated with sample names. */
  it("puts every pair through the copy register", () => {
    const entries = pledgeTakeoverStrings();
    const texts = entries.map(([, text]) => text);
    const keys = entries.map(([key]) => key);
    pledgeTitlePairs(base).forEach(({ title }, i) => {
      expect(texts).toContain(title);
      expect(keys).toContain(`titles.${i}.subtext`);
    });
  });
});

describe("the suggested amount", () => {
  it("is $25", () => {
    expect(PLEDGE_SUGGESTED_CENTS).toBe(2_500);
  });
});

describe("recent pledge names", () => {
  // `shortBackerName` and the line live with the takeover's copy so the register sees them.
  const { shortBackerName, PLEDGE_TAKEOVER_LINES } = jest.requireActual("@/lib/nominate/pledgeLogic");
  it("keeps a first name and the last name's initial", () => {
    expect(shortBackerName("Emma Stone")).toBe("Emma S.");
    expect(shortBackerName("  Mary Ann  van Dyke ")).toBe("Mary D.");
  });
  it("keeps a single name whole and passes the generic label through", () => {
    expect(shortBackerName("Cher")).toBe("Cher");
    expect(shortBackerName("A backer")).toBe("A backer");
  });
  it("states the pledge in the takeover's words", () => {
    expect(PLEDGE_TAKEOVER_LINES.recentPledge("Emma S.", 25_000)).toBe("Emma S. pledged $250");
  });
});

describe("recentPledgesFrom", () => {
  const { recentPledgesFrom } = jest.requireActual("@/lib/nominate/pledgeLogic");
  const row = (name: string, cents: number, at: string) => ({
    rank: 1,
    backer_id: null,
    display_name: name,
    avatar_url: null,
    total_amount_cents: cents,
    first_pledged_at: at,
    is_founder: false,
  });
  it("orders the board newest first, shortens names, and caps the list", () => {
    const rows = [
      row("Ada Lovelace", 50_000, "2026-09-01T00:00:00Z"),
      row("Emma Stone", 25_000, "2026-10-01T00:00:00Z"),
      ...Array.from({ length: 10 }, (_, i) => row(`Fan ${i} Person`, 1_000, `2026-08-0${(i % 9) + 1}T00:00:00Z`)),
    ];
    const out = recentPledgesFrom(rows);
    expect(out[0]).toEqual({ name: "Emma S.", amountCents: 25_000 });
    expect(out[1]).toEqual({ name: "Ada L.", amountCents: 50_000 });
    expect(out).toHaveLength(8);
  });
  it("skips rows with no amount", () => {
    expect(recentPledgesFrom([row("Emma Stone", 0, "2026-10-01T00:00:00Z")])).toEqual([]);
  });
});
