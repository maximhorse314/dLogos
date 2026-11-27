import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  FeaturedBreakdownAddActions,
  FeaturedBreakdownGenerateAction,
  FeaturedEpisodeReview,
} from "@/components/admin/ui/shared/FeaturedEpisodeReview";
import type { FeaturedEpisodeDraft } from "@/schemas/featuredEpisode";

// The picker reads the feed and each pick's breakdown state; this suite is about what sits under it.
jest.mock("@/components/admin/manage/setups/FeaturedEpisodePicker", () => ({
  FeaturedEpisodePicker: ({ breakdownControls }: { breakdownControls?: string }) => (
    <div data-testid="picker" data-controls={breakdownControls} />
  ),
  GenerateBreakdownButton: ({ episodeId }: { episodeId: string }) => <button>Generate {episodeId}</button>,
}));

const EP1 = "11111111-1111-4111-8111-111111111111";
const EP2 = "22222222-2222-4222-8222-222222222222";
const breakdown = { id: EP1, title: "#2559", ai_summary: "Old summary", takeaways: [], chapters: [], claims: [] };

function renderReview(value: FeaturedEpisodeDraft) {
  const onChange = jest.fn();
  render(<FeaturedEpisodeReview items={[value]} onChange={onChange} context={{ podcast_id: "p1" }} />);
  return onChange;
}

describe("FeaturedEpisodeReview", () => {
  it("edits the pick's breakdown in the same section, marking it edited", () => {
    const onChange = renderReview({ episodes: [{ id: EP1, title: "#2559" }], breakdowns: [breakdown] });
    expect(screen.getByTestId("picker")).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue("Old summary"), { target: { value: "New summary" } });
    const [[next]] = onChange.mock.calls[onChange.mock.calls.length - 1];
    expect(next.breakdowns).toEqual([{ ...breakdown, ai_summary: "New summary", edited: true }]);
    expect(next.episodes).toEqual([{ id: EP1, title: "#2559" }]);
  });

  it("a pick made this session is editable after the save", () => {
    renderReview({ episodes: [{ id: EP2, title: "#2560" }], breakdowns: [breakdown] });
    expect(screen.queryByDisplayValue("Old summary")).toBeNull();
    expect(screen.getByText(/Save to edit this episode/)).toBeInTheDocument();
  });

  it("with one pick, the Add buttons and Generate move to the section footer", () => {
    renderReview({ episodes: [{ id: EP1, title: "#2559" }], breakdowns: [breakdown] });
    expect(screen.queryByRole("button", { name: /Add takeaway/ })).toBeNull();
    expect(screen.getByTestId("picker")).toHaveAttribute("data-controls", "status");
  });

  it("with several picks, each keeps its own Add buttons and Generate", () => {
    const second = { ...breakdown, id: EP2, title: "#2560" };
    renderReview({ episodes: [{ id: EP1, title: "#2559" }, { id: EP2, title: "#2560" }], breakdowns: [breakdown, second] });
    expect(screen.getAllByRole("button", { name: /Add claim/ })).toHaveLength(2);
    expect(screen.getByTestId("picker")).toHaveAttribute("data-controls", "generate");
  });
});

describe("featured episode footer", () => {
  const value: FeaturedEpisodeDraft = { episodes: [{ id: EP1, title: "#2559" }], breakdowns: [breakdown] };

  it("adds a blank row to the pick's list, marking the breakdown edited", () => {
    const onChange = jest.fn();
    render(<FeaturedBreakdownAddActions items={[value]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Add claim/ }));
    const [[[next]]] = onChange.mock.calls;
    expect(next.breakdowns[0].edited).toBe(true);
    expect(next.breakdowns[0].claims).toEqual([expect.objectContaining({ claim: "", model: "admin" })]);
    expect(next.breakdowns[0].takeaways).toEqual([]);
  });

  it("shows nothing until the pick's breakdown is loaded", () => {
    const { container } = render(
      <FeaturedBreakdownAddActions items={[{ episodes: [{ id: EP2, title: "#2560" }], breakdowns: [breakdown] }]} onChange={jest.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("puts the pick's Generate button on the right", () => {
    render(<FeaturedBreakdownGenerateAction items={[value]} onChange={jest.fn()} />);
    expect(screen.getByRole("button", { name: `Generate ${EP1}` })).toBeInTheDocument();
  });
});
