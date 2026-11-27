import { act, renderHook, waitFor } from "@testing-library/react";
import type { Poll } from "@/services/polls";
import { usePollVote } from "../usePollVote";

/** The card's vote: shown at once, settled on the action's counts, and every outcome says what happened. */

const mockVotePoll = jest.fn();
jest.mock("../../actions", () => ({ votePoll: (...a: unknown[]) => mockVotePoll(...a) }));
const mockRemember = jest.fn();
jest.mock("@/lib/polls/voteStorage", () => ({
  readOrCreateAnonId: () => "anon-12345678",
  rememberMyVote: (...a: unknown[]) => mockRemember(...a),
}));
const toastInfo = jest.fn();
const toastError = jest.fn();
jest.mock("sonner", () => ({ toast: { info: (...a: unknown[]) => toastInfo(...a), error: (...a: unknown[]) => toastError(...a) } }));

const option = (id: string, votesCount: number) => ({ id, position: 0, label: id, votesCount, isWinner: false, entity: null });
const poll: Poll = {
  id: "p1",
  slug: "a-poll-abc123",
  kind: "guest",
  archetype: "who",
  question: "Who?",
  stake: "",
  categories: [],
  status: "open",
  source: "manual",
  subject: null,
  options: [option("a", 1), option("b", 0)],
  votesCount: 1,
  openedAt: null,
  decidedAt: null,
  outcome: null,
  createdAt: "2026-10-01T00:00:00Z",
} as unknown as Poll;

beforeEach(() => jest.clearAllMocks());

test("a recorded vote shows at once and settles on the action's counts, with no toast", async () => {
  let resolve!: (v: unknown) => void;
  mockVotePoll.mockReturnValueOnce(new Promise((r) => (resolve = r)));
  const { result } = renderHook(() => usePollVote({ poll, surface: "polls_permalink" }));

  act(() => result.current.vote("b"));
  expect(result.current.votedOptionId).toBe("b");
  expect(result.current.poll.votesCount).toBe(2);

  await act(async () => resolve({ success: true, data: { recorded: true, optionId: "b", votes: 3, options: { a: 1, b: 2 } }, message: "Your vote is in." }));
  await waitFor(() => expect(result.current.poll.votesCount).toBe(3));
  expect(result.current.votedOptionId).toBe("b");
  expect(mockRemember).toHaveBeenCalledWith("p1", "b");
  expect(toastInfo).not.toHaveBeenCalled();
  expect(toastError).not.toHaveBeenCalled();
});

test("a vote the server did not record settles on the earlier choice and says so", async () => {
  mockVotePoll.mockResolvedValueOnce({
    success: true,
    data: { recorded: false, optionId: "a", votes: 1, options: { a: 1, b: 0 } },
    message: "You had already voted in this poll.",
  });
  const { result } = renderHook(() => usePollVote({ poll, surface: "polls_index" }));

  await act(async () => result.current.vote("b"));
  await waitFor(() => expect(result.current.votedOptionId).toBe("a"));
  expect(result.current.poll.votesCount).toBe(1);
  await waitFor(() => expect(toastInfo).toHaveBeenCalledWith("You had already voted in this poll."));
});

test("a failed vote rolls back and toasts the action's message", async () => {
  mockVotePoll.mockResolvedValueOnce({ success: false, message: "This poll has already been decided.", error: "poll_closed" });
  const { result } = renderHook(() => usePollVote({ poll, surface: "polls_index" }));

  await act(async () => result.current.vote("b"));
  await waitFor(() => expect(toastError).toHaveBeenCalledWith("This poll has already been decided."));
  expect(result.current.votedOptionId).toBeNull();
  expect(result.current.poll.votesCount).toBe(1);
});
