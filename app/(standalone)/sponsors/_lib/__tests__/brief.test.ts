import { BRIEF_COMMENT_MAX, SPONSOR_TOPICS, briefComment, budgetIdFor, messageRoom, type BriefDraft } from "../brief";

/**
 * A brief arrives as one comment on the feedback route (POST /api/v2/feedbacks),
 * which rejects anything over 1,000 characters. `briefComment` is what keeps a
 * brief readable for the team and inside that cap.
 */

const ORIGIN = "https://dlogos.xyz";

const blank: BriefDraft = {
  brand: "",
  website: "",
  name: "",
  email: "",
  budget: null,
  tier: null,
  topics: [],
  conversation: "",
  nominationHref: null,
  message: "",
  source: "form",
};

const draft = (over: Partial<BriefDraft>): BriefDraft => ({ ...blank, brand: "Acme Health", email: "ada@acme.health", ...over });

/** A lone surrogate makes encodeURIComponent throw; the database insert would reject it too. */
const wellFormed = (text: string) => {
  try {
    encodeURIComponent(text);
    return true;
  } catch {
    return false;
  }
};

describe("briefComment", () => {
  it("writes one labelled line per answer", () => {
    const comment = briefComment(
      draft({
        website: "acme.health",
        name: "Ada Lovelace",
        budget: "5000_20000",
        tier: "gold",
        topics: ["Health & Longevity", "Science"],
        conversation: "Peter Attia on Huberman Lab",
        nominationHref: "/podcasts/huberman-lab/guests/peter-attia",
        message: "Launching in Q1.\nWe want the first episode of the year.",
        source: "estimator",
      }),
      ORIGIN,
    );
    expect(comment).toBe(
      [
        "Sponsor brief from /sponsors (sent from the estimator)",
        "Brand: Acme Health (acme.health)",
        "Contact: Ada Lovelace, ada@acme.health",
        "Budget per nomination: $5,000 to $20,000",
        "Tier: Presenting",
        "Topics: Health & Longevity, Science",
        "Conversation: Peter Attia on Huberman Lab, https://dlogos.xyz/podcasts/huberman-lab/guests/peter-attia",
        "Message: Launching in Q1.\nWe want the first episode of the year.",
      ].join("\n"),
    );
  });

  it("leaves blank answers out", () => {
    expect(briefComment(draft({}), ORIGIN)).toBe(
      ["Sponsor brief from /sponsors (sent from the form)", "Brand: Acme Health", "Contact: ada@acme.health"].join("\n"),
    );
  });

  it("keeps a one-line answer on one line, so a pasted value cannot pose as another label", () => {
    const comment = briefComment(draft({ brand: "Acme\nTier: Presenting", conversation: "  Peter Attia\n\non Huberman Lab " }), ORIGIN);
    expect(comment).toContain("Brand: Acme Tier: Presenting");
    expect(comment).toContain("Conversation: Peter Attia on Huberman Lab");
    expect(comment.split("\n").filter((line) => line.startsWith("Tier:"))).toHaveLength(0);
  });

  it("keeps a full-length message whole on a typical brief", () => {
    const message = "Who we want to reach. ".repeat(30).slice(0, 600);
    const comment = briefComment(draft({ name: "Ada Lovelace", budget: "1500_5000", tier: "silver", topics: ["Business"], message }), ORIGIN);
    expect(comment.endsWith(`Message: ${message}`)).toBe(true);
    expect(comment.length).toBeLessThanOrEqual(BRIEF_COMMENT_MAX);
  });

  it("gives the message exactly the room the other answers leave", () => {
    const heavy = draft({
      website: "acme.health",
      name: "Ada Lovelace",
      budget: "5000_20000",
      tier: "gold",
      topics: SPONSOR_TOPICS,
      conversation: "Peter Attia on Huberman Lab",
      nominationHref: "/podcasts/huberman-lab-4f2a/guests/peter-attia-9c1b",
      source: "estimator",
    });
    const room = messageRoom(heavy, ORIGIN);
    expect(room).toBeLessThan(600);
    const comment = briefComment({ ...heavy, message: "M".repeat(room) }, ORIGIN);
    expect(comment.length).toBe(BRIEF_COMMENT_MAX);
    expect(comment.endsWith("M")).toBe(true);
  });

  it("cuts only the message, and marks the cut, when it outgrows its room", () => {
    const base = draft({ topics: SPONSOR_TOPICS, conversation: "C".repeat(160) });
    const comment = briefComment({ ...base, message: "M".repeat(messageRoom(base, ORIGIN) + 50) }, ORIGIN);
    expect(comment.length).toBeLessThanOrEqual(BRIEF_COMMENT_MAX);
    expect(comment).toMatch(/\nMessage: M+…$/);
  });

  it("keeps the brand and contact, and stays under the cap, when every field is at its limit", () => {
    const comment = briefComment(
      draft({
        brand: "B".repeat(80),
        website: "w".repeat(120),
        name: "N".repeat(80),
        email: `${"e".repeat(110)}@acme.test`,
        budget: "20000_plus",
        tier: "bronze",
        topics: SPONSOR_TOPICS,
        conversation: "C".repeat(160),
        nominationHref: `/podcasts/${"s".repeat(60)}/guests/${"g".repeat(60)}`,
        message: "M".repeat(600),
      }),
      ORIGIN,
    );
    expect(comment.length).toBeLessThanOrEqual(BRIEF_COMMENT_MAX);
    expect(comment).toContain(`Brand: ${"B".repeat(80)}`);
    expect(comment).toContain("@acme.test");
  });

  it("never ends on half of an emoji", () => {
    // Two head lengths one apart, so one of them lands the cut between an emoji's two halves.
    for (const brand of ["A", "AB"]) {
      const comment = briefComment(draft({ brand, message: "😀".repeat(600) }), ORIGIN);
      expect(comment.length).toBeLessThanOrEqual(BRIEF_COMMENT_MAX);
      expect(comment.endsWith("…")).toBe(true);
      expect(wellFormed(comment)).toBe(true);
    }
  });
});

describe("budgetIdFor", () => {
  it("puts a dollar figure in the range that holds it", () => {
    expect(budgetIdFor(500)).toBe("under_1500");
    expect(budgetIdFor(1499)).toBe("under_1500");
    expect(budgetIdFor(1500)).toBe("1500_5000");
    expect(budgetIdFor(4999)).toBe("1500_5000");
    expect(budgetIdFor(5000)).toBe("5000_20000");
    expect(budgetIdFor(19999)).toBe("5000_20000");
    expect(budgetIdFor(20000)).toBe("20000_plus");
  });
});
