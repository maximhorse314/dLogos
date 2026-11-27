/**
 * A REFUSED PREPARE MUST SAY WHY (Ankit's testnet report, 2026-08-13).
 *
 * The failure he hit: an expired session made `withApiSecurity` answer 401 with
 * `{success:false, error:"Authentication required"}` and NO `message`. Two defects
 * turned that into a sentence about nothing:
 *
 *   1. the fetch layer fell through to `result.error`, a developer string;
 *   2. the sentence was then parked in React state and read back in the SAME TICK,
 *      before the render that would have made it visible — so the caller saw null and
 *      rendered `refusedBody`, which is reserved for a refusal carrying no sentence
 *      at all.
 *
 * These pin both halves. The first is a unit of the mapping; the second is the
 * same-tick property, asserted the way the bug actually happened: set the error and
 * read it back without awaiting a render.
 */
import { renderHook, act } from "@testing-library/react";
import { usePodcastPledge } from "@/hooks/usePodcastPledge";

const podcastId = "11111111-1111-4111-8111-111111111111";

function mockFetchOnce(status: number, body: Record<string, unknown>) {
  global.fetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as unknown as typeof fetch;
}

jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn(async () => "stale-token") }));

const payload = {
  total_amount_cents: 1000,
  split_now_percent: 0,
  split_later_percent: 100,
  is_public: true,
  attempt_key: "k1",
};

describe("a refused prepare carries a sentence a fan can read", () => {
  // Every case drives a refused prepare, which the hook logs before mapping it.
  let errorSpy: jest.SpyInstance;
  beforeEach(() => {
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => errorSpy.mockRestore());

  it("turns a message-less 401 into fan copy, never the developer string", async () => {
    mockFetchOnce(401, { success: false, error: "Authentication required" });
    const { result } = renderHook(() => usePodcastPledge(podcastId));

    await act(async () => {
      await result.current.preparePledgeIntent(payload as never);
    });

    const sentence = result.current.readLastError();
    expect(sentence).toMatch(/sign in to pledge/i);
    expect(sentence).not.toMatch(/Authentication required/);
    expect(errorSpy).toHaveBeenCalledWith("Error preparing pledge:", expect.any(Error));
  });

  it("is readable in the SAME TICK as the rejection, not one render later", async () => {
    mockFetchOnce(401, { success: false, error: "Authentication required" });
    const { result } = renderHook(() => usePodcastPledge(podcastId));

    // No re-render is awaited between the failure and the read — this is exactly
    // what `preparePledge` does, and what used to yield null.
    let sentenceAtRejection: string | null = "unset";
    await act(async () => {
      await result.current.preparePledgeIntent(payload as never);
      sentenceAtRejection = result.current.readLastError();
    });

    expect(sentenceAtRejection).toMatch(/sign in to pledge/i);
  });

  it("prefers the server's own sentence when it sent one", async () => {
    mockFetchOnce(409, {
      success: false,
      error: "pledge_closed_for_nomination",
      message: "Pledging is closed for this nomination.",
    });
    const { result } = renderHook(() => usePodcastPledge(podcastId));

    await act(async () => {
      await result.current.preparePledgeIntent(payload as never);
    });

    expect(result.current.readLastError()).toBe("Pledging is closed for this nomination.");
    expect(errorSpy).toHaveBeenCalledWith("Error preparing pledge:", expect.objectContaining({ message: "Pledging is closed for this nomination." }));
  });

  it("clears the stale sentence when a later attempt starts", async () => {
    mockFetchOnce(401, { success: false, error: "Authentication required" });
    const { result } = renderHook(() => usePodcastPledge(podcastId));
    await act(async () => {
      await result.current.preparePledgeIntent(payload as never);
    });
    expect(result.current.readLastError()).not.toBeNull();

    mockFetchOnce(200, { success: true, data: { client_secret: "cs", pledge_id: "p", intent_type: "setup" } });
    await act(async () => {
      await result.current.preparePledgeIntent(payload as never);
    });

    expect(result.current.readLastError()).toBeNull();
  });
});
