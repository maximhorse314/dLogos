import { render, screen } from "@testing-library/react";
import { FALLBACK_DELPHI_LANDING_DATA, type DelphiLandingData } from "@/lib/landing/landingDataFallback";
import type { TrendingSpeaker } from "@/lib/landing/trendingLogic";
import { loadLanding, loadLandingNumbers, type LandingNumbers } from "../../../_lib/loaders";
import { TrendingSpeakers } from "../DataSections";

// Ported from prototypes/delphi-landing/components/__tests__/TrendingSection.test.tsx.
// The App section reads the landing data from the server loader, not a context. A row states the
// content tier's counts (`loadLandingNumbers`); a row without them (a fallback row, a failed read)
// states the counts it was built with.

jest.mock("../../../_lib/loaders", () => ({ loadLanding: jest.fn(), loadLandingNumbers: jest.fn(), numbersKey: () => null, offerPairOf: () => null }));
// The cards' offer key only; the module's reads import `next/cache`, which jsdom cannot load.
jest.mock("@/app/_shared/lib/pledgeOffers", () => ({ offerKey: (p: { podcastSlug: string; nomineeSlug: string }) => `${p.podcastSlug}/${p.nomineeSlug}` }));

const NO_NUMBERS: LandingNumbers = { asOf: undefined, nominations: {}, podcasts: {}, speakers: {}, offers: {} };

function speaker(overrides: Partial<TrendingSpeaker> = {}): TrendingSpeaker {
  return {
    handle: "test-speaker",
    name: "Test Speaker",
    imageUrl: "",
    href: "/profiles/test-speaker",
    totalVotes: 0,
    topShowName: "Test Show",
    ...overrides,
  };
}

async function renderWith(overrides: Partial<DelphiLandingData>, numbers: LandingNumbers = NO_NUMBERS) {
  const delphiLanding: DelphiLandingData = {
    ...FALLBACK_DELPHI_LANDING_DATA,
    speakerNominations: { "test-speaker": 3 },
    // Empty the shows column so its own "N votes" text can't collide with
    // the speaker-row assertions below.
    trendingShows: [],
    ...overrides,
  };
  (loadLanding as jest.Mock).mockResolvedValue(delphiLanding);
  (loadLandingNumbers as jest.Mock).mockResolvedValue(numbers);
  render(await TrendingSpeakers());
}

describe("TrendingSection speaker rows", () => {
  it("shows the vote total alongside the nominations count when there is one", async () => {
    await renderWith({ trendingSpeakerList: [speaker({ totalVotes: 8 })] });
    expect(screen.getByText(/3 nominations/)).toBeInTheDocument();
    expect(screen.getByText(/8 votes/)).toBeInTheDocument();
  });

  it("states the content tier's counts for a row it has them for", async () => {
    await renderWith(
      { trendingSpeakerList: [speaker({ profileId: "p1", totalVotes: 8 })] },
      { ...NO_NUMBERS, speakers: { p1: { podcasts: 4, votes: 12, votes7d: 0, votes30d: 0 } } },
    );
    expect(screen.getByText(/4 nominations/)).toBeInTheDocument();
    expect(screen.getByText(/12 votes/)).toBeInTheDocument();
  });

  it("omits the votes clause when totalVotes is 0", async () => {
    await renderWith({ trendingSpeakerList: [speaker({ totalVotes: 0 })] });
    expect(screen.getByText(/3 nominations/)).toBeInTheDocument();
    expect(screen.queryByText(/votes/)).not.toBeInTheDocument();
  });
});
