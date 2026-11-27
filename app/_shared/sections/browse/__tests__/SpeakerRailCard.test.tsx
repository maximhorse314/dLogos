import { render, screen } from "@testing-library/react";
import { SpeakerRailCard } from "../RailCards";
import type { ExploreSpeakerCard } from "@/lib/explore/types";

// Ported from components/explore-delphi/__tests__/SpeakerRailCard.test.tsx.

function speaker(overrides: Partial<ExploreSpeakerCard> = {}): ExploreSpeakerCard {
  return {
    handle: "michael-saylor",
    name: "Michael Saylor",
    image: null,
    votes: 1053,
    votesPeriod: null,
    href: "/profiles/michael-saylor",
    ...overrides,
  };
}

describe("SpeakerRailCard", () => {
  it("renders the all-time votes and no period line when votesPeriod is null", () => {
    render(<SpeakerRailCard speaker={speaker({ votesPeriod: null })} />);
    expect(screen.getByText(/1,053 votes/)).toBeInTheDocument();
    expect(screen.queryByText(/this month/)).not.toBeInTheDocument();
  });

  it("renders a votes-this-month line when votesPeriod is a positive number", () => {
    render(<SpeakerRailCard speaker={speaker({ votesPeriod: 14 })} />);
    expect(screen.getByText(/1,053 votes/)).toBeInTheDocument();
    expect(screen.getByText(/14 votes this month/)).toBeInTheDocument();
  });

  it("omits the this-month line when votesPeriod is 0", () => {
    render(<SpeakerRailCard speaker={speaker({ votesPeriod: 0 })} />);
    expect(screen.queryByText(/this month/)).not.toBeInTheDocument();
  });
});
