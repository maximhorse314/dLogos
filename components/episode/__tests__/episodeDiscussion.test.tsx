import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EpisodeCommentsSection } from "../EpisodeCommentsSection";
import { formatTimeAgo } from "@/lib/episodes/time";

// CommentRow uses a TanStack useMutation (comment-report), so renders need a
// QueryClientProvider — the app supplies a global one in pages/_app.tsx.
function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const mockFetch = jest.fn().mockResolvedValue(undefined);
jest.mock("@/hooks/episodeApi", () => ({
  episodeApiFetch: (...args: unknown[]) => mockFetch(...args),
}));
const mockSeekTo = jest.fn();
jest.mock("../playerContext", () => ({
  useEpisodePlayer: () => ({
    getCurrentSeconds: () => 42,
    seekTo: mockSeekTo,
    isPlaying: () => false,
  }),
}));
let signedIn = true;
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: signedIn }),
}));
jest.mock("@/components/auth/AuthenticationDialog", () => ({
  AuthenticationDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="auth-dialog" /> : null,
}));
jest.mock("@/components/ui/atoms/avatars/HexagonVoterAvatar", () => ({
  HexagonVoterAvatar: ({ alt }: { alt: string }) => (
    <div data-testid="hex-avatar" data-alt={alt} />
  ),
}));

const mkComment = (over: any = {}) => ({
  id: "c1",
  content: "Great point about scaling",
  timestamp_ms: 3_130_000, // 52:10
  parent_comment_id: null,
  created_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
  likes_count: 214,
  liked_by_me: false,
  author: {
    id: "u1",
    name: "Maya Chen",
    username: "maya",
    image_url: null,
    rating: 5,
  },
  ...over,
});

let commentsPayload: any = { comments: [mkComment()] };
const mockMutate = jest.fn();
jest.mock("@/hooks/useEpisodeComments", () => ({
  useEpisodeComments: () => ({
    comments: commentsPayload,
    isLoading: false,
    mutate: mockMutate,
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  signedIn = true;
  commentsPayload = { comments: [mkComment()] };
});

test("formatTimeAgo buckets", () => {
  const now = Date.now();
  expect(formatTimeAgo(new Date(now - 30_000).toISOString(), now)).toBe("just now");
  expect(formatTimeAgo(new Date(now - 5 * 60_000).toISOString(), now)).toBe("5m ago");
  expect(formatTimeAgo(new Date(now - 2 * 3600_000).toISOString(), now)).toBe("2h ago");
  expect(formatTimeAgo(new Date(now - 3 * 86_400_000).toISOString(), now)).toBe("3d ago");
});

test("prototype row: hex avatar, profile link, handle, stars, time-ago, play chip", () => {
  renderWithClient(<EpisodeCommentsSection episodeId="ep-1" />);
  expect(screen.getByTestId("hex-avatar")).toHaveAttribute("data-alt", "Maya Chen");
  const nameLink = screen.getByRole("link", { name: "Maya Chen" });
  expect(nameLink).toHaveAttribute("href", "/profiles/maya");
  expect(screen.getByText("@maya")).toBeInTheDocument();
  expect(screen.getByTitle("5/5")).toBeInTheDocument();
  expect(screen.getByText("2h ago")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /play from 52:10/i }));
  expect(mockSeekTo).toHaveBeenCalledWith(3130);
});

test("like toggles optimistically and calls the like API", async () => {
  renderWithClient(<EpisodeCommentsSection episodeId="ep-1" />);
  const like = screen.getByRole("button", { name: "Like" });
  expect(like).toHaveTextContent("214");
  fireEvent.click(like);
  expect(screen.getByRole("button", { name: "Unlike" })).toHaveTextContent("215");
  await waitFor(() =>
    expect(mockFetch).toHaveBeenCalledWith("/api/v2/episodes/comments/c1/like", {
      method: "POST",
    })
  );
});

test("signed-out like opens the auth dialog", () => {
  signedIn = false;
  renderWithClient(<EpisodeCommentsSection episodeId="ep-1" />);
  fireEvent.click(screen.getByRole("button", { name: "Like" }));
  expect(mockFetch).not.toHaveBeenCalled();
  expect(screen.getByTestId("auth-dialog")).toBeInTheDocument();
});

test("reply flow posts with parent_comment_id and renders replies indented", async () => {
  commentsPayload = {
    comments: [
      mkComment(),
      mkComment({
        id: "c2",
        parent_comment_id: "c1",
        content: "Same with the security one",
        author: { id: "u2", name: "Brian", username: "brian", image_url: null, rating: 5 },
      }),
    ],
  };
  renderWithClient(<EpisodeCommentsSection episodeId="ep-1" />);
  expect(screen.getByText("Same with the security one")).toBeInTheDocument();
  // replies (depth 1) get no Reply button — single-level threading
  expect(screen.getAllByRole("button", { name: "Reply" })).toHaveLength(1);

  fireEvent.click(screen.getByRole("button", { name: "Reply" }));
  expect(screen.getByText(/replying to maya chen/i)).toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText(/reply to maya chen/i), {
    target: { value: "totally agree" },
  });
  fireEvent.click(screen.getByRole("button", { name: /post/i }));
  await waitFor(() =>
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/v2/episodes/ep-1/comments",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          content: "totally agree",
          timestamp_ms: null,
          parent_comment_id: "c1",
        }),
      })
    )
  );
});
