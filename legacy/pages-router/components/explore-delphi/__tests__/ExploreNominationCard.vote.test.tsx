// The card's Vote button must cast through the same engage-quick-vote flow
// (thank-you → comment/rally modal) as the rest of the app, not a bare
// signatures POST — see the postNominationSignature chokepoint. Mocking
// NominateModal captures exactly what useEngageQuickVote hands it, so these
// tests verify the wiring without needing a real signed-in browser session.
//
// RESTATED, not bent back: /explore used to open its own AuthenticationDialog
// before a signed-out reader could reach the flow at all. That pre-gate is gone
// (the flow asks for identity at the commit, where the reader has already said
// what they want), so the "signed out requests auth" case is replaced by one
// that pins the opposite contract.
const mockUseQuickVote = jest.fn();
jest.mock("@/hooks/useQuickVote", () => ({
  useQuickVote: (...args: unknown[]) => mockUseQuickVote(...args),
}));

const mockNominateModalProps: { current: Record<string, unknown> | null } = { current: null };
// useEngageQuickVote mounts the code-split wrapper (NominateModalLazy, a next/dynamic
// import); mocking the wrapper keeps the capture synchronous on the first click.
jest.mock("@/components/nominate/NominateModalLazy", () => ({
  __esModule: true,
  NominateModal: (props: Record<string, unknown>) => {
    mockNominateModalProps.current = props;
    return null;
  },
}));

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

// Share is irrelevant to the vote path and transitively constructs a real
// Supabase client at module load (utils/auth.ts) if left unmocked.
jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: jest.fn(), canNativeShare: false, copied: false }),
}));

// Same transitive Supabase-client-at-module-load issue via postNominationSignature.ts.
jest.mock("@/lib/nomination/postNominationSignature", () => ({
  postNominationSignature: jest.fn(),
  speakerIdentifier: (speaker: { slug?: string; x_handle?: string }) =>
    speaker.slug ?? (speaker.x_handle ? speaker.x_handle.replace(/^@/, "").toLowerCase() : null),
}));

import { render, screen, fireEvent, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ExploreNominationCard } from "@/components/explore-delphi/ExploreNominationCard";
import type { ExploreNomination } from "@/components/explore-delphi/types";

function nominateModalProps() {
  return mockNominateModalProps.current as {
    entry?: { kind: string };
    config?: { initialSpeaker?: unknown; initialPodcast?: unknown };
    onVoteCommitted?: (speaker: unknown, show: unknown, signature?: unknown) => void;
  } | null;
}

const nomination: ExploreNomination = {
  id: "pod-1:guest",
  podcastId: "pod-1",
  guest: "Jamie Lee Curtis",
  guestImage: null,
  xHandle: "guest",
  podcast: "The Tucker Carlson Show",
  podcastSlug: "the-tucker-carlson-show",
  podcastImage: null,
  votes: 12,
  votes7d: 2,
  tags: [],
  domains: [],
  href: "/podcasts/the-tucker-carlson-show/guests/guest",
};

// The contributor hovers read fetch through TanStack, so the card needs a client.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const renderCard = (n: ExploreNomination = nomination) =>
  render(
    <QueryClientProvider client={queryClient}>
      <ExploreNominationCard nomination={n} surface="explore" />
    </QueryClientProvider>,
  );

beforeEach(() => {
  mockNominateModalProps.current = null;
  mockUseQuickVote.mockReset();
});

describe("ExploreNominationCard — casting a vote", () => {
  it("opens the nominate flow's quick entry, with no page-level auth pre-gate", () => {
    mockUseQuickVote.mockReturnValue({ hasVoted: false, isLoading: false, mutate: jest.fn() });

    renderCard();
    fireEvent.click(screen.getByRole("button", { name: /^vote$/i }));

    expect(mockNominateModalProps.current).not.toBeNull();
    expect(nominateModalProps()?.entry).toEqual({ kind: "quick" });
    expect(nominateModalProps()?.config?.initialSpeaker).toEqual(
      expect.objectContaining({ x_handle: "guest", first_name: "Jamie", last_name: "Lee Curtis" }),
    );
    expect(nominateModalProps()?.config?.initialPodcast).toEqual(
      expect.objectContaining({ id: "pod-1", slug: "the-tucker-carlson-show" }),
    );
  });

  it("already voted: renders the quiet 'Voted' state, no button to trigger", () => {
    mockUseQuickVote.mockReturnValue({ hasVoted: true, isLoading: false, mutate: jest.fn() });

    renderCard();

    expect(screen.getByText("Voted")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^vote$/i })).not.toBeInTheDocument();
  });

  it("once the deferred vote actually commits, bumps the count and re-syncs the read state", () => {
    const mutate = jest.fn();
    mockUseQuickVote.mockReturnValue({ hasVoted: false, isLoading: false, mutate });

    renderCard();
    fireEvent.click(screen.getByRole("button", { name: /^vote$/i }));

    expect(screen.getByText("12")).toBeInTheDocument();

    act(() => {
      nominateModalProps()?.onVoteCommitted?.({ key: "speaker" }, { key: "show" }, { id: "s1" });
    });

    expect(screen.getByText("13")).toBeInTheDocument();
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  /*
   * A pairing with no show id has nothing to sign. The card must send the
   * reader to the nomination page rather than offer a button that quietly does
   * nothing — the landing's static fallback rows are exactly this case.
   */
  it("with no show id, the primary is a link to the nomination rather than a dead button", () => {
    mockUseQuickVote.mockReturnValue({ hasVoted: false, isLoading: false, mutate: jest.fn() });

    renderCard({ ...nomination, podcastId: "" });

    expect(screen.queryByRole("button", { name: /^vote$/i })).not.toBeInTheDocument();
    const link = screen.getByRole("link", { name: /^Vote: /i });
    expect(link).toHaveAttribute("href", nomination.href);
  });
});
