// components/admin/podcastIndex/__tests__/PodcastIndexAdminSection.test.tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { PodcastIndexAdminSection } from "@/components/admin/podcastIndex/PodcastIndexAdminSection";

const speakerMutate = jest.fn();
jest.mock("@/hooks/queries/usePodcastIndexReview", () => ({
  useSpeakerReview: () => ({
    isLoading: false,
    error: null,
    data: {
      ambiguous: [],
      unmatched: [
        { row_id: "r1", podcast_id: "p", podcast_name: "The Show", name_norm: "bart ehrman", name: "Bart Ehrman", resolution: "unmatched", rows: 3, episodes: [{ episode_id: "e1", title: "Ep 1", published_at: null }] },
      ],
    },
  }),
  useIdentityReview: () => ({ isLoading: false, error: null, data: [] }),
  useHostSuggestions: () => ({ isLoading: false, error: null, data: [] }),
  useSpeakerAction: () => ({ mutate: speakerMutate, isPending: false }),
  useIdentityAction: () => ({ mutate: jest.fn(), isPending: false }),
  useAcceptHost: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

describe("PodcastIndexAdminSection", () => {
  beforeEach(() => speakerMutate.mockClear());

  it("lists unmatched names with how often they came up", () => {
    render(<PodcastIndexAdminSection />);
    expect(screen.getByText("Bart Ehrman")).toBeInTheDocument();
    expect(screen.getByText(/3 episodes on The Show/)).toBeInTheDocument();
  });

  it("links a name to the profile the admin typed", () => {
    render(<PodcastIndexAdminSection />);
    fireEvent.change(screen.getByLabelText("Profile for Bart Ehrman"), { target: { value: "bart-ehrman" } });
    fireEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(speakerMutate).toHaveBeenCalledWith({ rowId: "r1", action: { action: "link", profile: "bart-ehrman" } }, expect.any(Object));
  });

  it("asks for a profile's slug, link or id, never an X handle", () => {
    render(<PodcastIndexAdminSection />);
    expect(screen.getByLabelText("Profile for Bart Ehrman")).toHaveAttribute("placeholder", "slug, profile link or id");
  });

  it("sends a name to identification and ignores another", () => {
    render(<PodcastIndexAdminSection />);
    fireEvent.click(screen.getByRole("button", { name: "Identify" }));
    fireEvent.click(screen.getByRole("button", { name: "Ignore" }));
    expect(speakerMutate.mock.calls.map((c) => c[0].action)).toEqual([{ action: "identify" }, { action: "ignore" }]);
  });

  it("says when a pane has nothing to review", () => {
    render(<PodcastIndexAdminSection />);
    fireEvent.click(screen.getByRole("tab", { name: "Hosts" }));
    expect(screen.getByText("No host suggestions.")).toBeInTheDocument();
  });
});
