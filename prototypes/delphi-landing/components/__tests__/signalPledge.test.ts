import { ACTIVITY_TABS, rowsForTab, verbFor, isTabLive } from "../signalLogic";
import type { ActivityRow } from "../signalData";

/**
 * The signed-out homepage's Pledges tab (P6a U5).
 *
 * Two of this band's shipped honesty rules have to keep holding for the new
 * kind, and both are the sort of thing that quietly stops being true:
 *   * the LIVE pill is DERIVED per tab on a 48h window, so a Pledges tab with no
 *     rows must say so rather than wear a badge (the astroturf read j364 flagged);
 *   * a tab filters on the row's own `kind`, so a pledge row cannot leak into
 *     Votes and a vote cannot leak into Pledges.
 */

const row = (over: Partial<ActivityRow> = {}): ActivityRow => ({
  id: "r1",
  kind: "vote",
  actorName: "Alice Signer",
  actorImage: "",
  target: "Ada Lovelace",
  podcastName: "The Analytical Engine",
  href: "/podcasts/the-analytical-engine/guests/ada-lovelace",
  createdAt: new Date().toISOString(),
  ...over,
});

const SNAPSHOT_AT = "2026-08-12T12:00:00.000Z";
const hoursBefore = (h: number) =>
  new Date(Date.parse(SNAPSHOT_AT) - h * 60 * 60 * 1000).toISOString();

describe("the signal band's Pledges tab", () => {
  it("offers a Pledges tab alongside the three fan actions", () => {
    expect(ACTIVITY_TABS.map((t) => t.key)).toEqual(["all", "vote", "question", "topic", "pledge"]);
  });

  it("names the act in the band's own present-tense register", () => {
    expect(verbFor("pledge")).toBe("Pledged");
  });

  it("keeps a pledge row out of the other tabs, and vice versa", () => {
    const rows = [row({ id: "v", kind: "vote" }), row({ id: "p", kind: "pledge" })];
    expect(rowsForTab(rows, "pledge").map((r) => r.id)).toEqual(["p"]);
    expect(rowsForTab(rows, "vote").map((r) => r.id)).toEqual(["v"]);
    expect(rowsForTab(rows, "all")).toHaveLength(2);
  });

  // THE ASTROTURF GUARD. With saving off there are no pledge rows at all, so this
  // is the whole-phase state of that tab.
  it("refuses the LIVE pill on an empty Pledges tab", () => {
    const rows = [row({ kind: "vote", createdAt: hoursBefore(1) })];
    expect(isTabLive(rows, "vote", SNAPSHOT_AT)).toBe(true);
    expect(isTabLive(rows, "pledge", SNAPSHOT_AT)).toBe(false);
  });

  it("earns the LIVE pill only when a pledge row is inside the window", () => {
    const fresh = [row({ kind: "pledge", createdAt: hoursBefore(2) })];
    expect(isTabLive(fresh, "pledge", SNAPSHOT_AT)).toBe(true);

    const stale = [row({ kind: "pledge", createdAt: hoursBefore(72) })];
    expect(isTabLive(stale, "pledge", SNAPSHOT_AT)).toBe(false);
  });
});
