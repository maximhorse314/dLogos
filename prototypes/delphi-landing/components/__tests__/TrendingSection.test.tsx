import { render, screen } from "@testing-library/react";
import { TrendingSection } from "../TrendingSection";
import { LandingDataProvider, FALLBACK_DELPHI_LANDING_DATA, type DelphiLandingData } from "../landingData";
import type { TrendingSpeaker } from "../trendingLogic";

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

function renderWith(overrides: Partial<DelphiLandingData>) {
  const data: DelphiLandingData = {
    ...FALLBACK_DELPHI_LANDING_DATA,
    speakerNominations: { "test-speaker": 3 },
    // Empty the shows column so its own "N votes" text can't collide with
    // the speaker-row assertions below.
    trendingShows: [],
    ...overrides,
  };
  render(
    <LandingDataProvider data={data}>
      <TrendingSection />
    </LandingDataProvider>,
  );
}

describe("TrendingSection speaker rows", () => {
  it("shows the vote total alongside the nominations count when there is one", () => {
    renderWith({ trendingSpeakerList: [speaker({ totalVotes: 8 })] });
    expect(screen.getByText(/3 nominations/)).toBeInTheDocument();
    expect(screen.getByText(/8 votes/)).toBeInTheDocument();
  });

  it("omits the votes clause when totalVotes is 0", () => {
    renderWith({ trendingSpeakerList: [speaker({ totalVotes: 0 })] });
    expect(screen.getByText(/3 nominations/)).toBeInTheDocument();
    expect(screen.queryByText(/votes/)).not.toBeInTheDocument();
  });
});
