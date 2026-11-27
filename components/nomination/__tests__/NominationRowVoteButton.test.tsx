/**
 * The row button's state → variant map is the design-system contract for a
 * nomination row: Vote is the one primary, the post-vote steps are the soft
 * secondary (never the retired gold/black), and Voted is the ghost done-state.
 * These pin the classes the atom emits so a variant swap cannot ship unnoticed.
 */
import { render, screen } from "@testing-library/react";
import { NominationRowVoteButton } from "../NominationRowVoteButton";

const useAuthState = jest.fn();
const useQuickVote = jest.fn();
jest.mock("@/hooks/useAuthState", () => ({ useAuthState: () => useAuthState() }));
jest.mock("@/hooks/useQuickVote", () => ({ useQuickVote: () => useQuickVote() }));
// The row button imports the vote chokepoint for its identifier helper only;
// the real module boots the browser Supabase client at import time.
jest.mock("@/lib/nomination/postNominationSignature", () => ({
  speakerIdentifier: (s: { slug?: string | null; handle?: string | null }) => s?.slug || s?.handle || null,
}));

const base = {
  podcastId: "pod-1",
  nomineeIdentifier: "bryan-johnson",
  onVote: jest.fn(),
  onRequireAuth: jest.fn(),
};

beforeEach(() => {
  useAuthState.mockReturnValue({ userSignedIn: true });
  useQuickVote.mockReturnValue({ hasVoted: false, isLoading: false });
});

describe("NominationRowVoteButton variants", () => {
  it("renders Vote as the primary (violet) when the row is unvoted", () => {
    render(<NominationRowVoteButton {...base} onShape={jest.fn()} onRally={jest.fn()} />);
    const btn = screen.getByRole("button", { name: "Vote" });
    expect(btn.className).toContain("bg-dld-violet");
    expect(btn.className).not.toContain("bg-dld-btn2");
  });

  it("renders Shape and Rally as the soft secondary, never gold", () => {
    useQuickVote.mockReturnValue({ hasVoted: true, isLoading: false });
    const { rerender } = render(
      <NominationRowVoteButton {...base} onShape={jest.fn()} onRally={jest.fn()} hasEngagedWithTopics={false} />,
    );
    const shape = screen.getByRole("button", { name: "Shape" });
    expect(shape.className).toContain("bg-dld-btn2");
    expect(shape.className).toContain("text-dld-ink");
    expect(shape.className).not.toMatch(/bg-dld-black|ring-dld-gold|text-dld-goldInk/);

    rerender(
      <NominationRowVoteButton {...base} onShape={jest.fn()} onRally={jest.fn()} hasEngagedWithTopics={true} />,
    );
    const rally = screen.getByRole("button", { name: "Rally" });
    expect(rally.className).toContain("bg-dld-btn2");
    expect(rally.className).not.toMatch(/bg-dld-black|ring-dld-gold/);
  });

  it("renders Voted as the ghost done-state: hairline, inert, not dimmed", () => {
    useQuickVote.mockReturnValue({ hasVoted: true, isLoading: false });
    render(<NominationRowVoteButton {...base} />);
    const voted = screen.getByRole("button", { name: /Voted/ });
    expect(voted.className).toContain("btn-ghost");
    expect(voted.className).toContain("disabled:opacity-100");
    expect(voted).toBeDisabled();
    // transparent at rest — the btn2 fill is the hover only
    expect(voted.className).not.toMatch(/(^|\s)bg-dld-btn2(\s|$)/);
    expect(voted.className).toContain("hover:bg-dld-btn2");
  });

  it("uses the compact 8px corner at row size, not the 12px lg corner", () => {
    render(<NominationRowVoteButton {...base} />);
    const btn = screen.getByRole("button", { name: "Vote" });
    expect(btn.className).toContain("rounded-lg");
    expect(btn.className).not.toContain("rounded-xl");
  });
});
