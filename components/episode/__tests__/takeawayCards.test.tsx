import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { EpisodeSectionHeader } from "../EpisodeSectionHeader";
import { EpisodeBreakdownSections } from "../EpisodeBreakdownSections";

const mockShare = jest.fn();
const boundArgs: any[] = [];
jest.mock("@/hooks/useShare", () => ({
  useShare: (opts: any) => {
    boundArgs.push(opts);
    return { share: mockShare, copied: false, canNativeShare: false };
  },
}));
const mockSeekTo = jest.fn();
jest.mock("../playerContext", () => ({
  useEpisodePlayer: () => ({ seekTo: mockSeekTo }),
}));
jest.mock("@/hooks/episodeApi", () => ({
  episodeApiFetch: jest.fn(),
}));
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: true }),
}));
// AuthenticationDialog's import chain constructs a Supabase client at load.
jest.mock("@/components/auth/AuthenticationDialog", () => ({
  AuthenticationDialog: () => null,
}));
jest.mock("next/router", () => ({
  useRouter: () => ({ isReady: true, query: {} }),
}));

const episode = { id: "uuid-1", title: "Great Ep", slug: "great-ep" };
const podcast = { slug: "pod", name: "Pod" };

beforeEach(() => {
  jest.clearAllMocks();
  boundArgs.length = 0;
});

describe("EpisodeSectionHeader collapse", () => {
  test("children collapse and expand via the chevron", () => {
    render(
      <EpisodeSectionHeader title="Key takeaways">
        <p>the content</p>
      </EpisodeSectionHeader>
    );
    expect(screen.getByText("the content")).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: /collapse key takeaways/i });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(screen.queryByText("the content")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /expand key takeaways/i }));
    expect(screen.getByText("the content")).toBeInTheDocument();
  });
});

describe("takeaway quote cards", () => {
  const takeaways = [
    { text: "Scaling laws are empirical.", tags: ["AI"], position: 0, start_ms: 3_130_000 },
    { text: "Interpretability is an MRI for models.", tags: [], position: 1, start_ms: null },
  ];

  test("no 'The episode, distilled' subtitle", () => {
    render(
      <EpisodeBreakdownSections takeaways={takeaways} chapters={[]} episode={episode} podcast={podcast} />
    );
    expect(screen.queryByText(/the episode, distilled/i)).toBeNull();
  });

  test("each card gets its own share row bound to a takeaway content target", () => {
    render(
      <EpisodeBreakdownSections takeaways={takeaways} chapters={[]} episode={episode} podcast={podcast} />
    );
    const xButtons = screen.getAllByRole("button", { name: /post on x/i });
    expect(xButtons).toHaveLength(2);
    fireEvent.click(xButtons[1]);
    expect(mockShare).toHaveBeenCalledWith("x");
    const takeawayBindings = boundArgs.filter((a) => a?.target?.contentType === "takeaway");
    expect(takeawayBindings.length).toBeGreaterThanOrEqual(2);
    expect(takeawayBindings[1].text).toContain("Interpretability");
    expect(takeawayBindings[1].url).toContain("/podcasts/pod/episodes/great-ep");
  });

  test("timestamped takeaways get a ▶ chip that seeks and a ?t= share url", () => {
    render(
      <EpisodeBreakdownSections takeaways={takeaways} chapters={[]} episode={episode} podcast={podcast} />
    );
    fireEvent.click(screen.getByRole("button", { name: /play from 52:10/i }));
    expect(mockSeekTo).toHaveBeenCalledWith(3130);
    const timestamped = boundArgs.find(
      (a) => a?.target?.contentType === "takeaway" && a.url.includes("?t=")
    );
    expect(timestamped.url).toContain("/podcasts/pod/episodes/great-ep?t=3130");
    // The untimestamped card renders no chip.
    expect(screen.getAllByRole("button", { name: /play from/i })).toHaveLength(1);
  });
});
