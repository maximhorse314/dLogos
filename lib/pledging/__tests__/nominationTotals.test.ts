const listTotals = jest.fn();
jest.mock("@/services/pledges/public", () => ({ listNominationPledgeTotals: (...a: unknown[]) => listTotals(...a) }));
jest.mock("@/services/boosts/reads", () => ({ listPaidBoostRows: jest.fn() }));

import { aggregateTotals, buildNominationPledgeTotals, pledgeCardFields } from "../nominationTotals";
import { fetchNominationPledgeTotals } from "@/services/pledges/totals";

/**
 * The batch pledge-total read (P6a U1).
 *
 * Two load-bearing claims are under test, and both are silent when broken
 * because their failure mode is a WRONG NUMBER on a public card rather than an
 * error:
 *
 *   1. HIDDEN AT ZERO IS STRUCTURAL. Nothing in this path can produce a zero
 *      for a renderer -- a nomination with no money has no row, and the lookup
 *      answers `null`.
 *   2. D7. A total never leaves this module without a backer count, so a
 *      nomination whose backers all deleted their accounts renders NEITHER
 *      number instead of "$100 from 0 backers".
 */

const row = (over: Partial<Record<string, unknown>> = {}) => ({
  podcast_id: "pod-1",
  nominee_profile_id: "nom-1",
  nominee_slug: "ada-lovelace",
  total_amount_cents: 3500,
  backer_count: 2,
  ...over,
});

describe("buildNominationPledgeTotals", () => {
  it("keys a row by (podcast, nominee) and returns both numbers together", () => {
    const totals = buildNominationPledgeTotals([row()]);
    expect(totals.totalsFor("pod-1", "nom-1")).toEqual({
      podcastId: "pod-1",
      nomineeProfileId: "nom-1",
      nomineeSlug: "ada-lovelace",
      totalAmountCents: 3500,
      backerCount: 2,
    });
  });

  // The discovery loaders hold slugs, never profile ids.
  it("also finds a row by the nominee's slug", () => {
    const totals = buildNominationPledgeTotals([row()]);
    expect(totals.totalsForSlug("pod-1", "ada-lovelace")?.totalAmountCents).toBe(3500);
    expect(totals.totalsForSlug("pod-1", "someone-else")).toBeNull();
  });

  // The trap this guards: an X-less nominee's card key can be an empty string,
  // and falling through would credit them with the show's general pledges.
  it("never resolves a blank slug, so a nominee card cannot inherit podcast-level money", () => {
    const totals = buildNominationPledgeTotals([
      row({ nominee_profile_id: null, nominee_slug: null, total_amount_cents: 4000, backer_count: 1 }),
    ]);
    expect(totals.totalsForSlug("pod-1", "")).toBeNull();
    expect(totals.totalsForSlug("pod-1", null)).toBeNull();
    expect(totals.totalsForSlug("pod-1", undefined)).toBeNull();
    // The money is still reachable as the podcast-level group.
    expect(totals.totalsFor("pod-1", null)?.totalAmountCents).toBe(4000);
  });

  it("answers null for a nomination the batch did not return", () => {
    const totals = buildNominationPledgeTotals([row()]);
    expect(totals.totalsFor("pod-1", "nom-OTHER")).toBeNull();
    expect(totals.totalsFor("pod-OTHER", "nom-1")).toBeNull();
  });

  it("is empty, not zero, when the batch found nothing -- P6a's whole-phase state", () => {
    const totals = buildNominationPledgeTotals([]);
    expect(totals.isEmpty).toBe(true);
    expect(totals.totalsFor("pod-1", "nom-1")).toBeNull();
    expect(totals.all()).toEqual([]);
    expect(totals.rowsForPodcast("pod-1")).toEqual([]);
  });

  it("treats a null row set the same as an empty one", () => {
    expect(buildNominationPledgeTotals(null).isEmpty).toBe(true);
    expect(buildNominationPledgeTotals(undefined).isEmpty).toBe(true);
  });

  // D7. This is the assertion that must fail if the guard is removed.
  it("drops a row with money but no countable backer rather than render half a claim", () => {
    const totals = buildNominationPledgeTotals([row({ backer_count: 0 })]);
    expect(totals.totalsFor("pod-1", "nom-1")).toBeNull();
    expect(totals.isEmpty).toBe(true);
  });

  it("drops a zero or negative total", () => {
    expect(buildNominationPledgeTotals([row({ total_amount_cents: 0 })]).isEmpty).toBe(true);
    expect(buildNominationPledgeTotals([row({ total_amount_cents: -100 })]).isEmpty).toBe(true);
  });

  it("coerces a bigint delivered as a string, and drops one that is not a number", () => {
    const ok = buildNominationPledgeTotals([
      row({ total_amount_cents: "9007199254740993", backer_count: "4" }),
    ]);
    expect(ok.totalsFor("pod-1", "nom-1")?.backerCount).toBe(4);

    const bad = buildNominationPledgeTotals([row({ total_amount_cents: "not-a-number" })]);
    expect(bad.isEmpty).toBe(true);
  });

  it("keeps the podcast-level (null nominee) group as its own row", () => {
    const totals = buildNominationPledgeTotals([
      row(),
      row({ nominee_profile_id: null, total_amount_cents: 4000, backer_count: 1 }),
    ]);
    expect(totals.totalsFor("pod-1", null)?.totalAmountCents).toBe(4000);
    // And it does not collide with the nominee-keyed row.
    expect(totals.totalsFor("pod-1", "nom-1")?.totalAmountCents).toBe(3500);
    expect(totals.rowsForPodcast("pod-1")).toHaveLength(2);
  });

  it("treats an undefined nominee the same as a null one, so a caller need not normalise", () => {
    const totals = buildNominationPledgeTotals([row({ nominee_profile_id: null })]);
    expect(totals.totalsFor("pod-1", undefined)).not.toBeNull();
  });

  it("drops a row with no podcast id", () => {
    expect(buildNominationPledgeTotals([row({ podcast_id: null })]).isEmpty).toBe(true);
  });
});

describe("pledgeCardFields", () => {
  // The g87 defence: the fields are ABSENT, not zero, so a card type's optional
  // scalars stay optional and no renderer is handed a zero to remember to hide.
  it("is an empty object when there is no pledge position", () => {
    expect(pledgeCardFields(null)).toEqual({});
    expect(Object.keys(pledgeCardFields(null))).toHaveLength(0);
  });

  it("carries both figures when there is one", () => {
    const totals = buildNominationPledgeTotals([row()]);
    expect(pledgeCardFields(totals.totalsFor("pod-1", "nom-1"))).toEqual({
      pledgeTotalCents: 3500,
      pledgeBackerCount: 2,
    });
  });

  // Spreading `{}` must not stamp `undefined` onto a card, because
  // `"pledgeTotalCents" in card` is how a later reader may test presence.
  it("never spreads an undefined key onto a card", () => {
    const card = { votes: 1, ...pledgeCardFields(null) };
    expect("pledgeTotalCents" in card).toBe(false);
    expect("pledgeBackerCount" in card).toBe(false);
  });
});

describe("aggregateTotals", () => {
  it("is null for an empty set, so a show aggregate is hidden at zero too", () => {
    expect(aggregateTotals([])).toBeNull();
  });

  it("sums money and counts nominations, including the podcast-level group", () => {
    const totals = buildNominationPledgeTotals([
      row({ nominee_profile_id: "nom-1", total_amount_cents: 3500, backer_count: 2 }),
      row({ nominee_profile_id: "nom-2", total_amount_cents: 700, backer_count: 1 }),
      row({ nominee_profile_id: null, total_amount_cents: 4000, backer_count: 1 }),
    ]);
    expect(aggregateTotals(totals.rowsForPodcast("pod-1"))).toEqual({
      totalAmountCents: 8200,
      nominationCount: 3,
    });
  });

  it("aggregates one person across shows, which is the speaker hero's figure", () => {
    const totals = buildNominationPledgeTotals([
      row({ podcast_id: "pod-1", total_amount_cents: 3500, backer_count: 2 }),
      row({ podcast_id: "pod-2", total_amount_cents: 600, backer_count: 1 }),
    ]);
    expect(aggregateTotals(totals.all())).toEqual({
      totalAmountCents: 4100,
      nominationCount: 2,
    });
  });

  // Stated as a test so nobody "fixes" the omission by summing backer counts.
  it("reports no backer count, because backer counts do not sum across nominations", () => {
    const aggregate = aggregateTotals(
      buildNominationPledgeTotals([
        row({ nominee_profile_id: "nom-1", backer_count: 3 }),
        row({ nominee_profile_id: "nom-2", backer_count: 3 }),
      ]).all()
    );
    expect(aggregate).not.toBeNull();
    expect(Object.keys(aggregate as object).sort()).toEqual(["nominationCount", "totalAmountCents"]);
  });
});

describe("fetchNominationPledgeTotals", () => {
  const db = {} as never;
  beforeEach(() => listTotals.mockReset());

  it("reads the batch once with deduped, compacted filters", async () => {
    listTotals.mockResolvedValue([row()]);
    const totals = await fetchNominationPledgeTotals(db, { podcastIds: ["pod-1", "pod-1", null, undefined, "pod-2"] });
    expect(listTotals).toHaveBeenCalledTimes(1);
    expect(listTotals).toHaveBeenCalledWith(db, { podcastIds: ["pod-1", "pod-2"], nomineeProfileIds: [] });
    expect(totals.totalsFor("pod-1", "nom-1")?.totalAmountCents).toBe(3500);
  });

  it("passes nominee ids for the speaker-level read", async () => {
    listTotals.mockResolvedValue([]);
    await fetchNominationPledgeTotals(db, { nomineeProfileIds: ["nom-1"] });
    expect(listTotals).toHaveBeenCalledWith(db, { podcastIds: [], nomineeProfileIds: ["nom-1"] });
  });

  it("does not read at all when both filters are empty", async () => {
    const totals = await fetchNominationPledgeTotals(db, { podcastIds: [] });
    expect(listTotals).not.toHaveBeenCalled();
    expect(totals.isEmpty).toBe(true);
  });

  // A grid must render its cards when the money read fails. The absence of a
  // chip is already the normal state, so a failure is indistinguishable on
  // screen from "no pledges" -- which is honest precisely because neither says
  // anything.
  it("returns the empty lookup instead of throwing when the read fails", async () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    listTotals.mockRejectedValue(new Error("network"));
    await expect(fetchNominationPledgeTotals(db, { podcastIds: ["pod-1"] })).resolves.toMatchObject({ isEmpty: true });
    spy.mockRestore();
  });
});
