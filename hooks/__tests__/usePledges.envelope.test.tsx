/**
 * The envelope's `message` is what a caller sees, and its stable `error` code stays reachable on the
 * Error for branching and logs. Both matter to the pledging admin helpers (confirm-episode,
 * charge-later, refund, the queue reads): they threw the CODE, so the release tools reported
 * "pledge_charging_disabled" to an operator instead of a sentence telling them what to do.
 *
 * `confirmEpisode` rethrows rather than reducing to state, so this is where that guarantee is
 * observable.
 *
 * P5-R1b: the data layer is TanStack Query now, so the wrapper is a `QueryClientProvider` with a
 * fresh client per test rather than an `SWRConfig` with a fresh Map. The reason is the same one the
 * SWR version gave — the cache is module-level otherwise, so every test after the first reads the
 * queue the previous one populated and never calls fetch, which is exactly what made the fetch
 * signal unreliable.
 */
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: jest.fn().mockResolvedValue("admin-token"),
}));

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePledgeAdminQueue } from "@/hooks/usePledges";

const NOMINATION_KEY = "podcast-1::nominee-1";
const EPISODE_URL = "https://example.com/ep/1";

let fetchMock: jest.Mock;
const realFetch = global.fetch;

/**
 * A fresh client per test, with retries off. Retries are the TanStack-specific hazard here: the
 * default retries a failed query three times with backoff, so a test asserting on a rejection would
 * wait seconds and a test counting fetch calls would count four.
 */
const freshQueryClient = ({ children }: { children: React.ReactNode }) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

/**
 * The hook also loads the admin queue through the same fetch, so answer the queue read successfully
 * and fail only the POST. Otherwise a failing queue read would be indistinguishable from the failure
 * under test.
 */
const respondWith = (failure: Record<string, unknown>) => {
  fetchMock = jest.fn().mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      return Promise.resolve({ ok: false, status: 503, json: async () => failure });
    }
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { queue: [] } }),
    });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
};

/**
 * `confirmEpisode` throws "Authentication required" until the access token that
 * `useOptionalAccessToken` resolves in an effect has landed, so every test here has to wait for it.
 *
 * Do NOT wait on `result.current.queue`. It is `data ?? []`, so it is never absent: the wait resolves
 * on its first synchronous check having waited for nothing, `confirmEpisode` then runs before the
 * token arrives and throws the auth error instead of the failure under test. That passed or failed
 * purely on whether the token's microtask won the race, which is why this suite flipped under
 * parallel load and passed in isolation.
 *
 * The queue read is the real signal: its query is disabled until the token is set, so a fetch having
 * happened at all proves the token landed and the hook re-rendered with it.
 */
const readyQueue = async () => {
  const { result } = renderHook(() => usePledgeAdminQueue(), { wrapper: freshQueryClient });
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  return result;
};

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  // Leaving a stub on the shared global is how one suite's fetch becomes another suite's mystery.
  global.fetch = realFetch;
});

describe("usePledges — envelope errors", () => {
  it("rejects with the user-facing sentence, not the error code", async () => {
    respondWith({
      success: false,
      error: "pledge_charging_disabled",
      message: "Charging is paused right now. Nothing was charged.",
    });

    const result = await readyQueue();

    await expect(result.current.confirmEpisode(NOMINATION_KEY, EPISODE_URL)).rejects.toThrow(
      "Charging is paused right now. Nothing was charged."
    );
  });

  it("keeps the code on the Error for branching and logs", async () => {
    respondWith({
      success: false,
      error: "pledge_charging_disabled",
      message: "Charging is paused right now. Nothing was charged.",
    });

    const result = await readyQueue();

    await expect(
      result.current.confirmEpisode(NOMINATION_KEY, EPISODE_URL)
    ).rejects.toMatchObject({
      message: "Charging is paused right now. Nothing was charged.",
      code: "pledge_charging_disabled",
    });
  });

  it("still surfaces the code for an older route that sends no message", async () => {
    respondWith({ success: false, error: "pledge_charging_disabled" });

    const result = await readyQueue();

    await expect(result.current.confirmEpisode(NOMINATION_KEY, EPISODE_URL)).rejects.toThrow(
      "pledge_charging_disabled"
    );
  });

  /**
   * THE READS ARE AUTHED, and the bearer is what scopes them. Asserting it here rather than trusting
   * the helper is what would catch a conversion that dropped the header while still returning data
   * (which for an admin route would be a 401 the surface renders as an empty queue).
   */
  it("sends the bearer on the queue read", async () => {
    respondWith({ success: false, error: "irrelevant" });

    await readyQueue();

    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string>)?.Authorization).toBe("Bearer admin-token");
  });
});
