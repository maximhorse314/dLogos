import { renderHook, waitFor } from "@testing-library/react";
import { usePledgeVoteGate } from "../usePledgeVoteGate";
import type { Show, Speaker } from "../data";

const mockAuth = {
  userSignedIn: false,
  userInfo: null as { email?: string } | null,
  isLoaded: false,
};
const mockVote = { hasVoted: false, isLoading: false };

jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ ...mockAuth }),
}));
jest.mock("@/hooks/useQuickVote", () => ({
  useQuickVote: () => ({ ...mockVote }),
}));

const speaker = {
  key: "ada-lovelace",
  slug: "ada-lovelace",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: "ada",
  name: "Ada Lovelace",
  shortName: "Ada",
  imageUrl: "",
  openCount: 1,
  totalVotes: 10,
} satisfies Speaker;

const show = {
  key: "test-show",
  slug: "test-show",
  id: "00000000-0000-4000-8000-000000000001",
  name: "Test Show",
  imageUrl: "",
  totals: { nominations: 1, votes: 10 },
  domains: [],
} satisfies Show;

beforeEach(() => {
  mockAuth.userSignedIn = false;
  mockAuth.userInfo = null;
  mockAuth.isLoaded = false;
  mockVote.hasVoted = false;
  mockVote.isLoading = false;
});

describe("usePledgeVoteGate auth hydration", () => {
  it("does not latch signed-out before auth has loaded", async () => {
    const { result, rerender } = renderHook(() =>
      usePledgeVoteGate({ speaker, show, enabled: true })
    );
    expect(result.current).toBe("unknown");

    mockAuth.isLoaded = true;
    mockAuth.userSignedIn = true;
    mockAuth.userInfo = { email: "ada@example.com" };
    mockVote.hasVoted = true;
    rerender();

    await waitFor(() => expect(result.current).toBe("voted"));
  });

  it("resolves a loaded signed-out visitor to needs-vote", async () => {
    mockAuth.isLoaded = true;
    const { result } = renderHook(() =>
      usePledgeVoteGate({ speaker, show, enabled: true })
    );
    await waitFor(() => expect(result.current).toBe("needs-vote"));
  });

  it("keeps an X-less nominee unknown because no handle-keyed read can run", () => {
    mockAuth.isLoaded = true;
    mockAuth.userSignedIn = true;
    mockAuth.userInfo = { email: "ada@example.com" };
    const { result } = renderHook(() =>
      usePledgeVoteGate({ speaker: { ...speaker, handle: null }, show, enabled: true })
    );
    expect(result.current).toBe("unknown");
  });
});
