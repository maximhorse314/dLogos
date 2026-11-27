import type { HottestNomination } from "@/app/_shared/lib/deckNomination";
import { activityTargets, engagedCampaigns, toSuggestions } from "../dashboardModel";
import { pledgesByCampaign, standingPledgeCents, withPledges, type PledgeInput } from "../fanDataLogic";
import type { Campaign } from "../types";

const NO_STEPS = { voted: false, commented: false, topic: false, shared: false, boosted: false, pledged: false };

function campaign(over: Partial<Campaign> & { id: string }): Campaign {
  return {
    guestName: "Guest",
    guestImageUrl: null,
    podcastName: "Show",
    podcastImageUrl: "",
    href: "/podcasts/show/guests/guest",
    votes: 0,
    steps: { ...NO_STEPS },
    stepsKnown: true,
    votesKnown: true,
    ...over,
  } as Campaign;
}

function deckRow(over: Partial<HottestNomination>): HottestNomination {
  return {
    nominee_profile_id: "",
    x_handle: null,
    signatures_count: 3,
    signatures_count_period: 0,
    votes_count: 3,
    votes_count_period: 0,
    podcast_count: 1,
    first_signed_at: null,
    latest_signed_at: null,
    top_podcast_id: "pod-1",
    nominee: null,
    podcast: null,
    ...over,
  } as HottestNomination;
}

describe("dashboardModel", () => {
  it("keeps only engaged campaigns once votes answered, never emptying the board", () => {
    const voted = campaign({ id: "a", steps: { ...NO_STEPS, voted: true } });
    const idle = campaign({ id: "b" });
    expect(engagedCampaigns([voted, idle], false)).toHaveLength(2);
    expect(engagedCampaigns([voted, idle], true).map((c) => c.id)).toEqual(["a"]);
    expect(engagedCampaigns([idle], true)).toHaveLength(1);
  });

  it("drops suggestions the fan already backs, even without a nominee id", () => {
    const backed = campaign({ id: "pod-1:prof-1", podcastId: "pod-1", nomineeXHandle: "@sama", href: "/podcasts/jre/guests/sam-altman" });
    const bySlug = deckRow({ nominee: { id: "", slug: "sam-altman", x_handle: null, first_name: "Sam", last_name: "Altman", image_url: null, bio: null }, podcast: { id: "pod-1", name: "JRE", slug: "jre", image_url: null } });
    const byHandle = deckRow({ x_handle: "SAMA" });
    const fresh = deckRow({ x_handle: "@jensen", nominee_profile_id: "prof-2", podcast: { id: "pod-1", name: "JRE", slug: "jre", image_url: null } });
    const out = toSuggestions([bySlug, byHandle, fresh], [backed]);
    expect(out.map((s) => s.nomineeXHandle)).toEqual(["@jensen"]);
    expect(out[0].href).toBe("/podcasts/jre/guests/jensen");
  });

  it("dedupes activity targets by activity key across board and suggestions", () => {
    const c = campaign({ id: "pod-1:prof-1", podcastId: "pod-1", nomineeProfileId: "prof-1" });
    const targets = activityTargets([c, c], [{ id: "x", podcastId: "pod-1", nomineeProfileId: "prof-1" } as never, { id: "y", podcastId: "pod-2", nomineeXHandle: "@a" } as never]);
    expect(targets).toEqual([
      { podcastId: "pod-1", nomineeProfileId: "prof-1", xHandle: null },
      { podcastId: "pod-2", nomineeProfileId: null, xHandle: "@a" },
    ]);
  });
});

describe("pledge fold-in", () => {
  const pledge = (over: Partial<PledgeInput>): PledgeInput =>
    ({ podcast_id: "pod-1", nominee_profile_id: "prof-1", status: "pending", conditional_status: "none", created_at: "2026-08-01T00:00:00Z", total_amount_cents: 1000, ...over }) as PledgeInput;

  it("ticks the pledged step only where a pledge stands, and sums standing money", () => {
    const pledges = [
      pledge({}),
      pledge({ nominee_profile_id: "prof-2", status: "canceled", total_amount_cents: 500 }),
      pledge({ nominee_profile_id: null, total_amount_cents: 200 }),
    ];
    const map = pledgesByCampaign(pledges);
    expect(map.size).toBe(2);
    const [a, b, c] = withPledges(
      [campaign({ id: "pod-1:prof-1" }), campaign({ id: "pod-1:prof-2" }), campaign({ id: "pod-9:prof-9" })],
      map,
    );
    expect(a.steps.pledged).toBe(true);
    expect(b.steps.pledged).toBe(false);
    expect(b.pledgeState).toBeTruthy();
    expect(c.pledgeState).toBeUndefined();
    // Standing only; a podcast-level pledge is money too, it just has no card.
    expect(standingPledgeCents(pledges)).toBe(1200);
  });
});
