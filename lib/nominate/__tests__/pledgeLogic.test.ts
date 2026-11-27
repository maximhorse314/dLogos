/**
 * The pledge takeover's pure decisions, and the register its own strings sit in.
 *
 * Written before the module. Everything interesting about this step is a
 * judgement about money or about what the flow is allowed to CLAIM, and both are
 * cheaper to pin here than through a payment form: which amounts exist, what the
 * fee and earmark are for a given total, when a date may be named, and the
 * client half of the vote gate.
 */
import {
  PLEDGE_MAX_AMOUNT_CENTS,
  PLEDGE_MIN_AMOUNT_CENTS,
  estimatePledgeFeeCents,
} from "@/lib/pledging/shared";
import {
  PLEDGE_TAKEOVER_COPY,
  RALLY_EXCLAMATION_EXEMPT,
  amountLeadFor,
  formatPledgeMoney,
  nextRadioIndex,
  parsePledgeAmountInput,
  pledgeAmountPresets,
  openingPledgeAmountCents,
  pledgeAmountState,
  pledgeCastsVote,
  pledgeChargeSentence,
  pledgeDisplayName,
  pledgeIdentityState,
  pledgeTakeoverStrings,
  rallyCopyFor,
  resolvePledgeVoteGate,
  takeoverPledgeStats,
} from "../pledgeLogic";
import {
  STEPS,
  canPledgeFor,
  entryStepFor,
  isStepSubsequence,
  railFor,
  resolveEntry,
  speakerFromWebPerson,
  type Show,
  type Speaker,
} from "../logic";

const speaker: Speaker = {
  key: "demis-hassabis",
  slug: "demis-hassabis",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: "demishassabis",
  name: "Demis Hassabis",
  shortName: "Demis",
  imageUrl: "",
  openCount: 1,
  totalVotes: 20,
};

const show: Show = {
  key: "dwarkesh",
  slug: "dwarkesh",
  id: "00000000-0000-4000-8000-000000000001",
  name: "Dwarkesh Podcast",
  imageUrl: "",
  totals: { nominations: 10, votes: 200 },
  domains: [],
};

describe("the pledge entry's contract (S1)", () => {
  it("opens on the pledge step and charts Pledge, Pay, Rally", () => {
    const entry = resolveEntry({ kind: "pledge" }, speaker, show);
    expect(entry).toEqual({ kind: "pledge" });
    expect(entryStepFor(entry)).toBe("pledge");
    /*
     * Pay is not a rail entry (item 23): paying is how the Pledge step finishes.
     * Comment IS one, since the 2026-08-19 founder revision — a takeover writes
     * its vote bare, so the fan is asked why after the money lands.
     */
    expect(railFor(entry)).toEqual(["pledge", "backingComment", "rally"]);
  });

  /*
   * The property NominateFlow's railIndex depends on. Checked for every rail
   * this flow can build, not just the new one: inserting pledge/pay into STEPS
   * is exactly the change that could have broken an older entry's ordering.
   */
  it.each([
    [{ kind: "nominate" as const }],
    [{ kind: "voice" as const }],
    [{ kind: "rally" as const }],
    [{ kind: "pledge" as const }],
  ])("keeps %j's rail a subsequence of STEPS", (entry) => {
    const rail = railFor(entry);
    expect(isStepSubsequence(rail)).toBe(true);
    for (const step of rail) expect(STEPS).toContain(step);
  });

  it("degrades a pledge entry with half a pairing to the full journey", () => {
    expect(resolveEntry({ kind: "pledge" }, speaker, null)).toEqual({ kind: "nominate" });
    expect(resolveEntry({ kind: "pledge" }, null, show)).toEqual({ kind: "nominate" });
  });

  /*
   * The pledge-specific degrade. Names are enough to vote; a pledge needs the
   * money identity, and a payment step that cannot be prepared is worse than
   * the journey the fan can actually finish.
   */
  it("degrades a pledge entry whose show carries no podcast id", () => {
    expect(resolveEntry({ kind: "pledge" }, speaker, { ...show, id: null })).toEqual({
      kind: "nominate",
    });
  });

  it("degrades a pledge entry for a web-search speaker, who has no profile to resolve", () => {
    const web = speakerFromWebPerson({ person_key: "p1", name: "Ada Lovelace" }, "s1");
    expect(canPledgeFor(web, show)).toBe(false);
    expect(resolveEntry({ kind: "pledge" }, web, show)).toEqual({ kind: "nominate" });
  });

  /*
   * The case P1 exists for: no handle, and a profile id. Unaffected.
   */
  it("accepts an X-less nominee, who carries a profile id", () => {
    const xless: Speaker = { ...speaker, handle: null };
    expect(canPledgeFor(xless, show)).toBe(true);
  });

  /*
   * A slug-only nominee is REFUSED, and the reason is a seam rather than the wire: the
   * pledge route resolves a slug, but `useNominationBeneficiary` has no slug branch, so
   * the beneficiary read answers `unconfigured` — "not accepting pledges yet", a false
   * claim about a nomination whose beneficiary may be set. The narrower set wins until
   * that hook accepts a slug.
   */
  it("degrades a nominee known only by slug, whom the beneficiary read cannot key on", () => {
    const slugOnly: Speaker = { ...speaker, handle: null, profileId: null };
    expect(canPledgeFor(slugOnly, show)).toBe(false);
    expect(resolveEntry({ kind: "pledge" }, slugOnly, show)).toEqual({ kind: "nominate" });
  });

  it("accepts a nominee known only by handle", () => {
    const legacy: Speaker = { ...speaker, slug: null, profileId: null };
    expect(canPledgeFor(legacy, show)).toBe(true);
  });
});

describe("the amount", () => {
  it("keeps only presets inside the shared bounds", () => {
    expect(
      pledgeAmountPresets([50, PLEDGE_MIN_AMOUNT_CENTS, 2_500, PLEDGE_MAX_AMOUNT_CENTS + 1])
    ).toEqual([PLEDGE_MIN_AMOUNT_CENTS, 2_500]);
  });

  it("falls back to its own ladder when the page configures none", () => {
    const presets = pledgeAmountPresets(null);
    expect(presets.length).toBeGreaterThan(2);
    for (const cents of presets) {
      expect(cents).toBeGreaterThanOrEqual(PLEDGE_MIN_AMOUNT_CENTS);
      expect(cents).toBeLessThanOrEqual(PLEDGE_MAX_AMOUNT_CENTS);
    }
  });

  it("reads a typed amount in dollars, and refuses what is not one", () => {
    expect(parsePledgeAmountInput("25")).toBe(2_500);
    expect(parsePledgeAmountInput("25.50")).toBe(2_550);
    expect(parsePledgeAmountInput("$1,000")).toBe(100_000);
    expect(parsePledgeAmountInput("")).toBeNull();
    expect(parsePledgeAmountInput("abc")).toBeNull();
    expect(parsePledgeAmountInput("-5")).toBeNull();
    expect(parsePledgeAmountInput("0")).toBeNull();
  });

  it("names the bounds from the shared source and refuses outside them (D13)", () => {
    expect(pledgeAmountState(PLEDGE_MIN_AMOUNT_CENTS - 1).reason).toBe("below-min");
    expect(pledgeAmountState(PLEDGE_MAX_AMOUNT_CENTS + 1).reason).toBe("above-max");
    expect(pledgeAmountState(null).reason).toBe("empty");
    expect(pledgeAmountState(2_500).valid).toBe(true);
  });

  /*
   * The fee is the shared helper's figure, never re-derived. A local
   * `total * 0.05` would disagree with the consent text and the DB CHECK below
   * $10, where the 50c floor is what actually applies.
   */
  it("takes the fee from the shared helper and the earmark from total minus fee (D3)", () => {
    const state = pledgeAmountState(2_500);
    expect(state.feeCents).toBe(estimatePledgeFeeCents(2_500));
    expect(state.earmarkCents).toBe(2_500 - state.feeCents);
    expect(state.feeCents + state.earmarkCents).toBe(2_500);
  });

  /*
   * `computePledgeEarmarkCents` THROWS when the fee exceeds the total, which is
   * right for a write path and wrong on a keystroke: typing "0.25" must not
   * crash the takeover. Below the floor there is no earmark to name.
   */
  it("reports no earmark rather than throwing while the amount is under the fee floor", () => {
    const state = pledgeAmountState(25);
    expect(state.valid).toBe(false);
    expect(state.earmarkCents).toBe(0);
  });

  it("pads an odd-cent figure so it never reads as a broken number", () => {
    expect(formatPledgeMoney(2_500)).toBe("$25");
    expect(formatPledgeMoney(1_250)).toBe("$12.50");
  });
});

describe("the charge sentence", () => {
  /*
   * S23. The deadline comes from the pledge row or is not named at all. Before
   * an intent exists there is no row, and a client-side "now plus the window"
   * would be a date the fan's own consent may contradict.
   */
  it("names the row's date when there is one", () => {
    expect(pledgeChargeSentence("2026-11-04T00:00:00.000Z")).toContain("Nov 4, 2026");
  });

  it("names no date at all when the row has none", () => {
    const sentence = pledgeChargeSentence(null);
    expect(sentence).not.toMatch(/\d{4}/);
    expect(sentence).toMatch(/within 90 days of your pledge/i);
  });
});

describe("the has-voted read, and what it decides now (AR-1)", () => {
  /*
   * The read is async, so the answer is LATCHED. It used to matter because the RAIL was
   * derived from it and a stepper that rearranges itself under a fan reading the
   * beneficiary card is worse than one extra step. It still latches for a smaller
   * reason: the "pledging also casts your vote" sentence is derived from it, and a
   * sentence that appears and disappears mid-form reads as a fault.
   */
  it("stays unknown until the read resolves", () => {
    expect(resolvePledgeVoteGate("unknown", "unknown")).toBe("unknown");
  });

  it("latches the first resolved answer and never revises it", () => {
    expect(resolvePledgeVoteGate("unknown", "needs-vote")).toBe("needs-vote");
    expect(resolvePledgeVoteGate("needs-vote", "voted")).toBe("needs-vote");
    expect(resolvePledgeVoteGate("voted", "needs-vote")).toBe("voted");
  });

  /*
   * THE RAIL NO LONGER DEPENDS ON IT. P5-R2 put Comment in front of Pledge for a fan who
   * had not voted, which gave the pledge entry two rail shapes and made an unresolved
   * read a real hazard for the X-less nominees P1 exists for. AR-1 made pledging
   * independent: the step collects the vote's fields itself, so there is one rail
   * whatever the read says.
   */
  it("charts the same steps whatever the read answers", () => {
    expect(railFor({ kind: "pledge" })).toEqual(["pledge", "backingComment", "rally"]);
  });

  /*
   * What the read decides instead, and the asymmetry is the point: only a RESOLVED
   * "voted" skips the write. Unknown writes, because the write is idempotent (an
   * existing signature answers 409, which the vote chokepoint reports as success), and
   * the alternative is a pledge keyed to a nomination the fan never voted for — which
   * the server's own gate refuses anyway.
   */
  it("writes the vote unless the read has resolved to voted", () => {
    expect(pledgeCastsVote("voted")).toBe(false);
    expect(pledgeCastsVote("needs-vote")).toBe(true);
    expect(pledgeCastsVote("unknown")).toBe(true);
  });
});

/**
 * Who is pledging (AR-1).
 *
 * The rules are `NominationSignForm`'s, copied rather than imported because that
 * expression is a local inside a component another track owns. So the tests that matter
 * are the ones pinning the cases where a copy could DRIFT from the original: the
 * ordering of the email answers, the length ceiling, and what the trimmed value is.
 */
describe("the identity fields", () => {
  const good = { firstName: "Jane", lastName: "Doe", email: "Jane@Example.com" };

  it("accepts a full name and a real address, and normalizes what the writes receive", () => {
    const state = pledgeIdentityState({
      firstName: "  Jane ",
      lastName: " Doe  ",
      email: "  Jane@Example.com ",
    });
    expect(state.valid).toBe(true);
    // Lowercased: the signature is keyed on the address and the pledge route resolves a
    // profile by it, so a capitalised retype must not become a second identity.
    expect(state.value).toEqual({ firstName: "Jane", lastName: "Doe", email: "jane@example.com" });
  });

  it.each([
    ["", "first-name"],
    ["   ", "first-name"],
  ])("refuses a blank first name (%p)", (firstName, issue) => {
    expect(pledgeIdentityState({ ...good, firstName }).issues).toContain(issue);
  });

  it("refuses a blank surname, which the display name needs an initial from", () => {
    expect(pledgeIdentityState({ ...good, lastName: "  " }).issues).toContain("last-name");
  });

  /*
   * The order is the vote form's: empty, then format, then length. It matters because the
   * three have different messages, and a fan who typed nothing must be told that rather
   * than told their address is invalid.
   */
  it("answers an empty address before anything else", () => {
    expect(pledgeIdentityState({ ...good, email: "  " }).issues).toEqual(["email-missing"]);
  });

  it.each(["jane", "jane@", "jane@example", "jane example@x.com"])(
    "refuses %p as a format failure",
    (email) => {
      expect(pledgeIdentityState({ ...good, email }).issues).toEqual(["email-format"]);
    }
  );

  it("refuses an address past the 254-character ceiling", () => {
    const email = `${"a".repeat(250)}@example.com`;
    expect(email.length).toBeGreaterThan(254);
    expect(pledgeIdentityState({ ...good, email }).issues).toEqual(["email-length"]);
  });

  it("returns no value at all while anything is wrong", () => {
    expect(pledgeIdentityState({ firstName: "", lastName: "", email: "" }).value).toBeNull();
  });
});

/**
 * ONE TOGGLE, TWO WRITES. The derivation exists so the vote's public listing and the
 * pledge's `is_public` answer the same question, and it mirrors the vote form's own
 * "Jane D." / "Anonymous" convention.
 */
describe("the public-name derivation", () => {
  it("lists a named backer the way the vote form does", () => {
    expect(pledgeDisplayName({ firstName: "Jane", lastName: "Doe" }, true)).toBe("Jane D.");
  });

  it("says Anonymous when the fan chose not to be named", () => {
    expect(pledgeDisplayName({ firstName: "Jane", lastName: "Doe" }, false)).toBe("Anonymous");
  });

  /* The original renders "Jane  ." for an untrimmed surname and "Jane ." for an empty
     one. Trimmed here, and a surname that trims away leaves the first name alone. */
  it("trims before taking the initial, and drops the full stop when there is none", () => {
    expect(pledgeDisplayName({ firstName: "Jane", lastName: " Doe" }, true)).toBe("Jane D.");
    expect(pledgeDisplayName({ firstName: "Jane", lastName: "  " }, true)).toBe("Jane");
  });
});

/**
 * The board the first step states (AR-3).
 *
 * The read answers with zeros before it has data, when it fails, and when it never ran.
 * All three must reach the lead as NULL, because a zero there claims this fan's is the
 * first pledge on a nomination that may have a full board — review round 1's C2.
 */
describe("the board read the amount step is given", () => {
  const stats = { total_amount_cents: 125_000, unique_backers: 9 };

  it("passes a settled read through", () => {
    expect(
      takeoverPledgeStats({ ready: true, isLoading: false, isError: false, stats })
    ).toEqual({ totalAmountCents: 125_000, uniqueBackers: 9 });
  });

  it("passes a settled REAL zero through, which is the only way the first-backer line is earned", () => {
    const empty = { total_amount_cents: 0, unique_backers: 0 };
    expect(
      takeoverPledgeStats({ ready: true, isLoading: false, isError: false, stats: empty })
    ).toEqual({ totalAmountCents: 0, uniqueBackers: 0 });
    expect(amountLeadFor({ totalAmountCents: 0, uniqueBackers: 0 }).claimsBoard).toBe(true);
  });

  it.each([
    ["a read that never ran", { ready: false, isLoading: false, isError: false }],
    ["a read still in flight", { ready: true, isLoading: true, isError: false }],
    ["a read that failed", { ready: true, isLoading: false, isError: true }],
  ])("claims nothing for %s", (_label, read) => {
    const zeroed = { total_amount_cents: 0, unique_backers: 0 };
    expect(takeoverPledgeStats({ ...read, stats: zeroed })).toBeNull();
    expect(amountLeadFor(takeoverPledgeStats({ ...read, stats: zeroed })).claimsBoard).toBe(false);
  });
});

/**
 * Enumeration stays beside the source; every d7 rule lives in the central register.
 */
describe("pledge takeover copy enumeration", () => {
  const all = pledgeTakeoverStrings();

  it("enumerates every string the takeover renders", () => {
    // A string added to the copy object and not to the enumerator would be
    // unguarded, which is the one failure this suite cannot otherwise see.
    const enumerated = new Set(all.map(([, text]) => text));
    for (const value of Object.values(PLEDGE_TAKEOVER_COPY)) {
      if (typeof value === "string") expect(enumerated.has(value)).toBe(true);
    }
  });

  it("exempts exactly one sentence, named in full", () => {
    expect(RALLY_EXCLAMATION_EXEMPT).toEqual([
      "Almost done! Take the next step. Share today.",
    ]);
  });

  /* And that sentence is the one actually rendered, so the exemption is not aimed at a
     string nothing uses. */
  it("aims the exemption at the string the after-vote rally renders", () => {
    expect(RALLY_EXCLAMATION_EXEMPT).toContain(rallyCopyFor("after-vote", null).title);
  });
});

describe("the amount step's three board states (C2)", () => {
  /*
   * The bug: absent stats read as "nobody has pledged", so the takeover told every fan
   * on every nomination that theirs was the first pledge. Today NOTHING passes stats,
   * so the unknown state is what actually renders — it must claim nothing.
   */
  it("claims nothing about the board while the totals are unknown", () => {
    const lead = PLEDGE_TAKEOVER_COPY.amountLeadUnknown;
    expect(lead).not.toMatch(/first/i);
    expect(lead).not.toMatch(/\$/);
    expect(lead).not.toMatch(/backer/i);
  });

  it("keeps the first-backer claim for a real zero only", () => {
    expect(PLEDGE_TAKEOVER_COPY.amountLeadFirst).toMatch(/first/i);
  });

  /* The CHOICE, not only the strings it chooses between. */
  it.each([
    ["unknown", null, false],
    ["a real zero", { totalAmountCents: 0, uniqueBackers: 0 }, true],
    ["a real total", { totalAmountCents: 5_000, uniqueBackers: 3 }, true],
  ])("claims the board only when it knows it: %s", (_label, stats, claims) => {
    expect(amountLeadFor(stats as never).claimsBoard).toBe(claims);
  });

  it("names the total and the count when both are known", () => {
    expect(amountLeadFor({ totalAmountCents: 5_000, uniqueBackers: 3 }).lead).toBe(
      "$50 from 3 backers so far."
    );
  });

  it("never states a first pledge on an unknown board", () => {
    expect(amountLeadFor(null).lead).not.toBe(PLEDGE_TAKEOVER_COPY.amountLeadFirst);
  });
});

describe("the rally step's copy (C1)", () => {
  /*
   * THE PATH THIS PHASE SHIPS ON. Saving is off, so the ordinary route into rally from
   * a pledge entry is the refusal's own exit — with no pledge. Keyed on the entry kind
   * it rendered "You are in. Now bring others." over "$0 pledged."
   */
  it("makes no money claim when no pledge exists", () => {
    const copy = rallyCopyFor("after-pledge", null);
    expect(copy.claimsPledge).toBe(false);
    expect(copy.title).not.toMatch(/you are in/i);
    expect(`${copy.title} ${copy.lead}`).not.toMatch(/\$/);
    expect(`${copy.title} ${copy.lead}`).not.toMatch(/pledged/i);
  });

  it("treats a zero-amount pledge as no pledge", () => {
    expect(rallyCopyFor("after-pledge", { amountCents: 0 }).claimsPledge).toBe(false);
  });

  /*
   * The title is ANKIT'S OWN SENTENCE (founder round, 2026-08-19) and ships
   * verbatim, so it is pinned EXACTLY rather than by a loose match: the point of
   * a verbatim ruling is that a later rewording is a change somebody has to make
   * on purpose. The lead still carries the figure, which is the honesty half.
   */
  it("states the amount when a pledge did happen", () => {
    const copy = rallyCopyFor("after-pledge", { amountCents: 2_500 });
    expect(copy.claimsPledge).toBe(true);
    expect(copy.title).toBe("You're in. Now spread the message.");
    expect(copy.lead).toContain("$25");
  });

  it("leaves the other two variants' copy alone", () => {
    expect(rallyCopyFor("after-vote", null).claimsPledge).toBe(false);
    expect(rallyCopyFor("after-vote", null).lead).toMatch(/you have voted/i);
    expect(rallyCopyFor("share", null).title).toBe("Rally more voices.");
  });
});

describe("the radiogroup's keyboard model (I7)", () => {
  it("moves and wraps in both directions", () => {
    expect(nextRadioIndex("ArrowRight", 0, 4)).toBe(1);
    expect(nextRadioIndex("ArrowDown", 3, 4)).toBe(0);
    expect(nextRadioIndex("ArrowLeft", 0, 4)).toBe(3);
    expect(nextRadioIndex("ArrowUp", 2, 4)).toBe(1);
  });

  it("jumps to the ends, and ignores keys that are not its own", () => {
    expect(nextRadioIndex("Home", 2, 4)).toBe(0);
    expect(nextRadioIndex("End", 0, 4)).toBe(3);
    expect(nextRadioIndex("Tab", 0, 4)).toBeNull();
    expect(nextRadioIndex("Enter", 0, 4)).toBeNull();
  });

  /* Nothing selected is -1, and an arrow press must land on a real option. */
  it("starts from the first option when nothing is selected", () => {
    expect(nextRadioIndex("ArrowRight", -1, 4)).toBe(1);
    expect(nextRadioIndex("ArrowLeft", -1, 4)).toBe(3);
  });

  it("has nothing to move in an empty group", () => {
    expect(nextRadioIndex("ArrowRight", -1, 0)).toBeNull();
  });
});

describe("the presets (I8)", () => {
  /*
   * PhaseOnePledgeFlow's own default set. A third ladder is how a fan finds a preset on
   * one screen that does not exist on another.
   */
  it("falls back to the shipped flow's amounts", () => {
    expect(pledgeAmountPresets(null)).toEqual([500, 1_000, 2_500, 5_000, 10_000, 25_000]);
  });

  it("prefers the podcast's own configured amounts", () => {
    expect(pledgeAmountPresets([2_000, 4_000])).toEqual([2_000, 4_000]);
  });
});

describe("the amount the step opens on", () => {
  /* The suggested amount (2026-10-07 round): the step opens on $25, the tile marked Suggested. */
  it("opens on $25 from the shipped ladder", () => {
    expect(openingPledgeAmountCents(null)).toBe(2_500);
  });

  /*
   * THE DEFAULT IS ALWAYS A TILE. A show that configured its ladder without $10 left it
   * out on purpose, and selecting a figure with no tile lit would read as a broken step
   * while quietly deciding what the fan is about to pledge.
   */
  it("opens on the ladder's first rung when the podcast has no $25", () => {
    expect(openingPledgeAmountCents([2_000, 4_000])).toBe(2_000);
  });

  it("opens on $25 when a configured ladder happens to carry it", () => {
    expect(openingPledgeAmountCents([500, 2_500, 9_900])).toBe(2_500);
  });

  /* Every rung out of bounds leaves no ladder at all, and then nothing is chosen. */
  it("opens on nothing when the filtered ladder is empty", () => {
    expect(openingPledgeAmountCents([1])).toBeNull();
  });
});
