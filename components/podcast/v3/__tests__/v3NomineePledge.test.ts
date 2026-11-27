import { mapNominationsToV3Nominees } from "../v3DataMappers";
import type { PodcastNomination } from "@/interfaces/podcast";

/**
 * The pledge pair surviving the wire-to-view mapping (P6a U3).
 *
 * `mapNominationsToV3Nominees` is a hand-written field-by-field mapper, which is
 * the exact g87 shape: a new column reaches the API, the mapper never mentions
 * it, and the leaderboard renders nothing forever while every other layer looks
 * correctly wired. The route's own snake_case fields and the view's camelCase
 * ones are different names, so nothing about this is caught by the type checker
 * unless the mapper is asked about it.
 */

const nomination = (over: Partial<PodcastNomination> = {}): PodcastNomination =>
  ({
    id: "nom-1",
    podcast_id: "pod-1",
    nominee_profile_id: "prof-1",
    slug: "ada-lovelace",
    x_handle: "ada",
    status: "accepted",
    votes_count: 42,
    ...over,
  }) as PodcastNomination;

describe("mapNominationsToV3Nominees pledge fields", () => {
  it("carries the pair through from the route's snake_case wire shape", () => {
    const [row] = mapNominationsToV3Nominees([
      nomination({ pledge_total_cents: 350000, pledge_backer_count: 4 }),
    ]);
    expect(row.pledgeTotalCents).toBe(350000);
    expect(row.pledgeBackerCount).toBe(4);
  });

  // The whole-phase state: saving is off, so the route omits both fields.
  it("leaves both fields ABSENT when the route sent neither", () => {
    const [row] = mapNominationsToV3Nominees([nomination()]);
    expect("pledgeTotalCents" in row).toBe(false);
    expect("pledgeBackerCount" in row).toBe(false);
  });

  // D7 from the mapper's side: half a pair is not a claim worth carrying.
  it("carries neither field when only one arrived", () => {
    const [onlyMoney] = mapNominationsToV3Nominees([
      nomination({ pledge_total_cents: 350000 }),
    ]);
    expect("pledgeTotalCents" in onlyMoney).toBe(false);

    const [onlyCount] = mapNominationsToV3Nominees([
      nomination({ pledge_backer_count: 4 }),
    ]);
    expect("pledgeBackerCount" in onlyCount).toBe(false);
  });

  it("does not disturb the vote count it sits beside", () => {
    const [row] = mapNominationsToV3Nominees([
      nomination({ pledge_total_cents: 350000, pledge_backer_count: 4 }),
    ]);
    expect(row.voteCount).toBe(42);
  });
});
