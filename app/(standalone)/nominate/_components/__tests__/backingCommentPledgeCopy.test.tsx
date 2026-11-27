import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { railFor } from "@/lib/nominate/logic";

/**
 * Shape after a pledge (`/nominate/backing-comment?entry=pledge…`) said "Your pledge is
 * recorded" from the URL alone: a hand-built link showed it to a fan who never pledged. The
 * claim now needs the pledge itself: `?pl=` read on the server as the signed-in fan's own
 * confirmed pledge on the pair (`loadViewerPledged`, the viewer part's read).
 */

jest.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
jest.mock("next/server", () => ({ connection: async () => undefined }));
// The step's loaders reach search and catalog services that open network clients at import.
jest.mock("@/services/podcastCatalog", () => ({}));
jest.mock("@/services/elasticsearchService", () => ({}));
// The other steps' loaders (`next/server` at import); Shape reads none of them.
jest.mock("../../_lib/data", () => ({}));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), prefetch: jest.fn() }) }));
jest.mock("@/hooks/useAuthState", () => ({ useAuthState: () => ({ userInfo: { id: "fan-1", email: "fan@example.com" } }) }));
jest.mock("@/app/_shared/votes/actions", () => ({ castVoteAction: jest.fn() }));
jest.mock("../../_lib/actions", () => ({ saveVoteCommentAction: jest.fn() }));
jest.mock("../islands/voteInBrowser", () => ({ afterVoteInBrowser: jest.fn(), referrerCode: () => null }));
// The recorder, the sign-in dialog and the beat load on intent; none of them is under test.
jest.mock("next/dynamic", () => () => () => null);
jest.mock("@/app/_shared/lib/timing", () => ({ timedQuery: (_label: string, promise: Promise<unknown>) => promise }));
jest.mock("../islands/ToastHost", () => ({ ToastHost: () => null }));
jest.mock("@/app/_shared/islands/viewer/ViewerProvider", () => ({ useViewer: () => ({ status: "in", viewer: null }) }));
// The other steps' islands, which `Steps.tsx` (`commentVariant`) imports.
jest.mock("../islands/lazy", () => ({
  NextUpDeck: () => null,
  PickerStage: () => null,
}));

const FAN = "33333333-3333-4333-8333-333333333333";
const OTHER_FAN = "44444444-4444-4444-8444-444444444444";
const FANS_PLEDGE = "55555555-5555-4555-8555-555555555555";
const OTHERS_PLEDGE = "66666666-6666-4666-8666-666666666666";

const show = {
  key: "the-peel-with-turner-novak",
  slug: "the-peel-with-turner-novak",
  id: "04b431d8-07d7-4490-a4ad-12dd37299e5e",
  name: "The Peel with Turner Novak",
  imageUrl: "",
  totals: null,
  domains: [],
} as unknown as LiveShow;

const speaker: LiveSpeaker = {
  key: "siqi-chen-1a2b3c",
  slug: "siqi-chen-1a2b3c",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: null,
  name: "Siqi Chen",
  shortName: "Siqi",
  imageUrl: "",
  openCount: null,
  totalVotes: null,
};

/** `podcast_pledges` as PostgREST would answer the read: every `.eq` filter applies. */
const PLEDGES = [
  { id: FANS_PLEDGE, backer_id: FAN, podcast_id: show.id, nominee_profile_id: speaker.profileId, status: "confirmed" },
  { id: OTHERS_PLEDGE, backer_id: OTHER_FAN, podcast_id: show.id, nominee_profile_id: speaker.profileId, status: "confirmed" },
];
const pledgeReads = jest.fn();

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  // The step's reads take the service-role client with the read deadline.
  createBackendServiceRoleReadClient: () => ({
    from: (table: string) => ({
      select: () => {
        pledgeReads(table);
        const filters: Record<string, unknown> = {};
        const chain = {
          eq: (column: string, value: unknown) => {
            filters[column] = value;
            return chain;
          },
          maybeSingle: () =>
            Promise.resolve({
              data: (table === "podcast_pledges" ? PLEDGES : []).find((row) => Object.entries(filters).every(([k, v]) => (row as Record<string, unknown>)[k] === v)) ?? null,
              error: null,
            }),
        };
        return chain;
      },
    }),
  }),
}));

// The confirmed-pledge fact is a Drizzle read (filters proven in services/__tests__/pglite/pledgeReadsParity.pglite.ts);
// here it answers from the same rows, every filter applied.
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/pledges", () => ({
  ...jest.requireActual("@/services/pledges"),
  hasConfirmedBackerPledge: async (_db: unknown, s: { profileId: string; pledgeId: string; podcastId: string; nomineeProfileId: string }) => {
    pledgeReads("podcast_pledges");
    return PLEDGES.some((r) => r.id === s.pledgeId && r.backer_id === s.profileId && r.podcast_id === s.podcastId && r.nominee_profile_id === s.nomineeProfileId && r.status === "confirmed");
  },
}));

import { loadViewerPledged } from "../../_lib/pledgeReads";
import { parseFlowUrl } from "../../_lib/state";
import type { FlowModel } from "../../_lib/flow";
import { ShapeSub } from "../ShapeCopy";
import { commentVariant } from "../Steps";
import type { ShapeViewerData } from "../islands/ShapeViewer";
import { renderShape } from "./shapeHarness";

const RECORDED = /Your pledge is recorded/;

function backingCommentModel(pledgeId: string | null) {
  const state = parseFlowUrl({ podcast: show.slug, guest: speaker.slug as string, entry: "pledge", ...(pledgeId ? { pl: pledgeId } : {}) }, "backingComment");
  const entry = { kind: "pledge" } as FlowModel["entry"];
  return { state, entry, step: "backingComment", speaker, show, rail: railFor(entry), locked: true, reachedIndex: 0, entryRailIndex: 0, hostname: null } as unknown as FlowModel & {
    speaker: LiveSpeaker;
    show: LiveShow;
  };
}

type Model = ReturnType<typeof backingCommentModel>;
type Own = { id: string; inviteCode: string | null; signatureNumber: number | null; comment: string | null } | null;

/** Shape's line under the title (`ShapeSub`), as the step or its viewer part renders it. */
const line = (model: Model, own: Own, moneyRecorded?: boolean) => (
  <ShapeSub variant={commentVariant(model)} speaker={model.speaker} show={model.show} own={own} moneyRecorded={moneyRecorded} />
);

/** Shape's frame after a pledge, its data published (and the viewer part's answer, when given). */
function renderFrame(model: Model, viewer: ShapeViewerData | null = null) {
  return renderShape(
    { variant: "pledge", entryKind: "pledge", speaker, show, existing: null, awaitsViewer: true, backHref: null, rallyState: model.state },
    { step: "backingComment", viewer },
  );
}

/** The viewer part's render for the signed-in fan: the read, then the line. */
async function renderFor(fan: string, pledgeId: string | null) {
  const model = backingCommentModel(pledgeId);
  const pledged = await loadViewerPledged(fan, model.state.pledgeId, show, speaker);
  render(line(model, null, pledged));
  return pledged;
}

beforeEach(() => pledgeReads.mockClear());

describe("Shape after a pledge: the pledge copy needs the fan's own pledge", () => {
  it("says the pledge is recorded when ?pl= is the fan's confirmed pledge on the pair", async () => {
    expect(await renderFor(FAN, FANS_PLEDGE)).toBe(true);
    expect(screen.getByText(RECORDED)).toBeInTheDocument();
  });

  it("says nothing about a pledge for entry=pledge with no ?pl=, and reads nothing", async () => {
    expect(await renderFor(FAN, null)).toBe(false);
    expect(pledgeReads).not.toHaveBeenCalled();
    expect(screen.queryByText(RECORDED)).not.toBeInTheDocument();
    expect(screen.getByText(/Your comment adds depth/)).toBeInTheDocument();
  });

  it("says nothing about a pledge when ?pl= is another fan's", async () => {
    expect(await renderFor(FAN, OTHERS_PLEDGE)).toBe(false);
    expect(screen.queryByText(RECORDED)).not.toBeInTheDocument();
  });

  it("says nothing about a pledge in the signed-out render, which cannot know whose it is", () => {
    render(line(backingCommentModel(FANS_PLEDGE), null));
    expect(screen.queryByText(RECORDED)).not.toBeInTheDocument();
  });

  it("falls back to the voted fan's copy when the step attaches to their existing vote", () => {
    const own = { id: "22222222-2222-4222-8222-222222222222", inviteCode: null, signatureNumber: 4, comment: null };
    render(line(backingCommentModel(null), own));
    expect(screen.queryByText(RECORDED)).not.toBeInTheDocument();
    expect(screen.getByText(/You already voted for this one/)).toBeInTheDocument();
  });
});

describe("Shape after a pledge: the recap under the chip", () => {
  const FACT = { amountCents: 2_500, organizationName: "St. Jude Children's Research Hospital", organizationLogoUrl: null };

  it("shows the fan's pledge and cause when the viewer part hands it over", () => {
    renderFrame(backingCommentModel(FANS_PLEDGE), { existing: null, pledgeRecap: FACT });
    expect(screen.getByTestId("pledge-recap")).toHaveTextContent("You pledged $25");
    expect(screen.getByTestId("pledge-recap")).toHaveTextContent("St. Jude Children's Research Hospital");
  });

  it("shows no recap in the signed-out render or when the read gave nothing", () => {
    renderFrame(backingCommentModel(FANS_PLEDGE));
    expect(screen.queryByTestId("pledge-recap")).not.toBeInTheDocument();
  });
});
