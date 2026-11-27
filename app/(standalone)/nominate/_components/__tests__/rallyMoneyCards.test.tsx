import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { railFor } from "@/lib/nominate/logic";

/**
 * Rally's pledge and boost cards are drawn from the row `?pl=` / `?bo=` names. They checked the
 * pair but not the fan, so a link carrying another fan's pledge or boost id showed that money as
 * the viewer's. The cards now need the row to be the signed-in fan's own (`backer`, the viewer
 * part's); the signed-out render reads no money at all.
 */

jest.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("@/services/podcastCatalog", () => ({}));
jest.mock("@/services/elasticsearchService", () => ({}));
jest.mock("../../_lib/data", () => ({
  loadPairStatus: async () => null,
  loadCatalysts: async () => [],
  loadCustomCards: async () => [],
  loadRecommendations: async () => [],
}));
jest.mock("@/app/_shared/lib/timing", () => ({ timedQuery: (_label: string, promise: Promise<unknown>) => promise }));
jest.mock("../islands/ToastHost", () => ({ ToastHost: () => null }));
jest.mock("../islands/lazy", () => ({
  NextUpDeck: () => null,
  PickerStage: () => null,
}));

const FAN = "33333333-3333-4333-8333-333333333333";
const OTHER_FAN = "44444444-4444-4444-8444-444444444444";
const PLEDGE = "55555555-5555-4555-8555-555555555555";
const BOOST = "66666666-6666-4666-8666-666666666666";

const show = { key: "the-peel", slug: "the-peel", id: "04b431d8-07d7-4490-a4ad-12dd37299e5e", name: "The Peel", imageUrl: "", totals: null, domains: [] } as unknown as LiveShow;
const speaker: LiveSpeaker = {
  key: "siqi-chen",
  slug: "siqi-chen",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: null,
  name: "Siqi Chen",
  shortName: "Siqi",
  imageUrl: "",
  openCount: null,
  totalVotes: null,
};

/** Both money tables' rows. */
const ROWS: Record<string, Record<string, unknown>[]> = {
  podcast_pledges: [
    {
      id: PLEDGE,
      backer_id: FAN,
      podcast_id: show.id,
      nominee_profile_id: speaker.profileId,
      status: "confirmed",
      total_amount_cents: 2_500,
      recipient_organization_name_snapshot: "Against Malaria Foundation",
      recipient_organization_id: null,
      is_public: false,
      customer_name: null,
    },
  ],
  nomination_boosts: [
    { id: BOOST, profile_id: FAN, podcast_id: show.id, nominee_profile_id: speaker.profileId, status: "paid", amount_cents: 1_000, display_name: null },
  ],
};
const reads = jest.fn();

// The money facts are Drizzle reads (filters proven on rows in services/__tests__/pglite/nominatePledgeReads.pglite.ts
// and pledgeReadsParity.pglite.ts); here they answer from the rows above, every filter applied.
jest.mock("@/services/pledges/backingFacts", () => ({
  getBackerPledgeFact: async (_db: unknown, s: { pledgeId: string; backerId: string; podcastId: string; nomineeProfileId: string }) => {
    reads("podcast_pledges");
    const row = ROWS.podcast_pledges.find(
      (r) => r.id === s.pledgeId && r.backer_id === s.backerId && r.podcast_id === s.podcastId && r.nominee_profile_id === s.nomineeProfileId && r.status === "confirmed",
    );
    return row
      ? { amountCents: row.total_amount_cents as number, organizationName: row.recipient_organization_name_snapshot as string, organizationLogoUrl: null, backerName: null, backerImageUrl: null }
      : null;
  },
  getStandingPublicPledgeFact: async () => {
    reads("podcast_pledges");
    return null;
  },
}));

// The paid-boost fact is a Drizzle read (filters proven in services/__tests__/pglite/pledgeReadsParity.pglite.ts);
// here it answers from the same rows, every filter applied.
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/boosts", () => ({
  ...jest.requireActual("@/services/boosts"),
  getBackerPaidBoost: async (_db: unknown, s: { profileId: string; boostId: string; podcastId: string; nomineeProfileId?: string | null }) => {
    reads("nomination_boosts");
    const row = ROWS.nomination_boosts.find(
      (r) => r.id === s.boostId && r.profile_id === s.profileId && r.podcast_id === s.podcastId && (!s.nomineeProfileId || r.nominee_profile_id === s.nomineeProfileId) && r.status === "paid",
    );
    return row ? { amount_cents: row.amount_cents as number, booster_name: null } : null;
  },
}));

import { parseFlowUrl } from "../../_lib/state";
import type { FlowModel } from "../../_lib/flow";
import { rallyData } from "../frames/rallyData";

function rallyModel(kind: "pledge" | "boost", money: { pl?: string; bo?: string }) {
  const state = parseFlowUrl({ podcast: show.slug, guest: speaker.slug as string, entry: kind, ...money }, "rally");
  const entry = { kind } as FlowModel["entry"];
  return { state, entry, step: "rally", speaker, show, rail: railFor(entry), locked: true, reachedIndex: 0, entryRailIndex: 0, hostname: null } as unknown as FlowModel & {
    speaker: LiveSpeaker;
    show: LiveShow;
  };
}

/** What the step's controls are handed (`RallyData`): its variant and money cards. */
async function rallyFor(backer: string | null, kind: "pledge" | "boost", money: { pl?: string; bo?: string }) {
  const data = await rallyData(rallyModel(kind, money), null, backer);
  return { variant: data.variant, pledge: data.pledge, boost: data.boost, initialCardId: data.initialCardId };
}

beforeEach(() => reads.mockClear());

describe("Rally's money cards need the fan's own pledge or boost", () => {
  it("shows the pledge card for the fan's own confirmed ?pl=", async () => {
    const deck = await rallyFor(FAN, "pledge", { pl: PLEDGE });
    expect(deck).toMatchObject({ variant: "after-pledge", pledge: { amountCents: 2_500, organizationName: "Against Malaria Foundation" }, initialCardId: "pledge" });
  });

  it("shows no pledge card when ?pl= is another fan's", async () => {
    expect(await rallyFor(OTHER_FAN, "pledge", { pl: PLEDGE })).toMatchObject({ variant: "share", pledge: null, initialCardId: null });
  });

  it("shows the boost card for the fan's own paid ?bo=", async () => {
    expect(await rallyFor(FAN, "boost", { bo: BOOST })).toMatchObject({ variant: "after-boost", boost: { amountCents: 1_000 }, initialCardId: "boost" });
  });

  it("shows no boost card when ?bo= is another fan's", async () => {
    expect(await rallyFor(OTHER_FAN, "boost", { bo: BOOST })).toMatchObject({ variant: "share", boost: null, initialCardId: null });
  });

  it("reads no money in the signed-out render, which cannot know whose it is", async () => {
    expect(await rallyFor(null, "pledge", { pl: PLEDGE, bo: BOOST })).toMatchObject({ variant: "share", pledge: null, boost: null });
    expect(reads).not.toHaveBeenCalled();
  });
});
