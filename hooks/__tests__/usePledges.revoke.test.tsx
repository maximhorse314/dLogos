/**
 * THE REVOKE-SIDE MIRROR CLEAR (round 2, item 3).
 *
 * `clearLocalPledge` shipped with NO production caller while `writeLocalPledge` had one, so the local
 * mirror was written on pledge and never dropped on revoke: a fan who revoked kept reading "You pledged
 * $X" on the nomination page until the 15-minute TTL expired. The module's own docblock calls the TTL the
 * backstop rather than the mechanism.
 *
 * THE INTERESTING CASE IS THE THIRD ONE. A 200 does not mean the pledge is revoked: `revoke_pledge`
 * answers a charge in flight by recording the request in `revocation_requested_at` and DECLINING the
 * terminal transition, so the row can come back `(confirmed, active)` and still chargeable. Clearing
 * there would strip the banner from a pledge that may yet be charged — the same lie in the other
 * direction — so the clear is gated on the returned ROW, through the same `resolvePledgeOutcome` the
 * badge beside it uses.
 *
 * ALSO PINNED: this lives in the HOOK, not in the dashboard's button, so any second revoke control
 * inherits it. That is asserted by driving `cancelLaterCharge` directly with no component in sight.
 */
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: jest.fn().mockResolvedValue("fan-token"),
}));

const clearLocalPledge = jest.fn();
jest.mock("@/lib/pledging/localPledge", () => ({
  clearLocalPledge: (...args: unknown[]) => clearLocalPledge(...args),
}));

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useUserPledges } from "@/hooks/usePledges";

const PODCAST_ID = "22222222-2222-4222-8222-222222222222";
const NOMINEE_ID = "33333333-3333-4333-8333-333333333333";
const PLEDGE_ID = "44444444-4444-4444-8444-444444444444";

const realFetch = global.fetch;

const wrapper = ({ children }: { children: React.ReactNode }) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

/** The list read answers empty; only the POST's returned row matters here. */
const respondTo = (post: { ok: boolean; status: number; body: Record<string, unknown> }) => {
  const fetchMock = jest.fn().mockImplementation((_url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      return Promise.resolve({ ok: post.ok, status: post.status, json: async () => post.body });
    }
    return Promise.resolve({ ok: true, status: 200, json: async () => ({ success: true, data: [] }) });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
};

const row = (overrides: Record<string, unknown> = {}) => ({
  id: PLEDGE_ID,
  podcast_id: PODCAST_ID,
  nominee_profile_id: NOMINEE_ID,
  status: "confirmed",
  conditional_status: "canceled",
  reaffirmation_required_at: null,
  ...overrides,
});

/** The hook refuses before the token lands, so every case waits for the list read to fire. */
const readyHook = async (fetchMock: jest.Mock) => {
  const { result } = renderHook(() => useUserPledges(), { wrapper });
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  return result;
};

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  global.fetch = realFetch;
});

describe("revoking drops the local mirror", () => {
  it("clears it, keyed the way the write keys it", async () => {
    const fetchMock = respondTo({ ok: true, status: 200, body: { success: true, data: row() } });
    const result = await readyHook(fetchMock);

    await result.current.cancelLaterCharge(PLEDGE_ID);

    // `writeLocalPledge(podcastId, nomineeProfileId, cents)` — the same two identifiers, in that order.
    expect(clearLocalPledge).toHaveBeenCalledWith(PODCAST_ID, NOMINEE_ID);
  });

  /** The endpoint rewrites `status` only while the row is pending, so this shape is revoked too. */
  it("clears it for a pending draft that was revoked outright", async () => {
    const fetchMock = respondTo({
      ok: true,
      status: 200,
      body: { success: true, data: row({ status: "canceled", conditional_status: "canceled" }) },
    });
    const result = await readyHook(fetchMock);

    await result.current.cancelLaterCharge(PLEDGE_ID);

    expect(clearLocalPledge).toHaveBeenCalledWith(PODCAST_ID, NOMINEE_ID);
  });

  it("does not clear it when the revocation fails", async () => {
    const fetchMock = respondTo({
      ok: false,
      status: 409,
      body: {
        success: false,
        error: "pledge_not_revocable",
        message: "This pledge cannot be revoked right now.",
      },
    });
    const result = await readyHook(fetchMock);

    await expect(result.current.cancelLaterCharge(PLEDGE_ID)).rejects.toThrow(
      "This pledge cannot be revoked right now."
    );
    expect(clearLocalPledge).not.toHaveBeenCalled();
  });

  /**
   * THE CASE A BARE `onSuccess` WOULD HAVE GOT WRONG. The call succeeded, but `revoke_pledge` only
   * RECORDED the request because a charge was in flight, so the pledge is still `(confirmed, active)` and
   * still chargeable. Stripping its banner would tell a fan their money is safe before it is.
   */
  it("does not clear it when the revocation was only requested", async () => {
    const fetchMock = respondTo({
      ok: true,
      status: 200,
      body: {
        success: true,
        data: row({
          conditional_status: "active",
          revocation_requested_at: "2026-08-12T00:00:00.000Z",
        }),
      },
    });
    const result = await readyHook(fetchMock);

    await result.current.cancelLaterCharge(PLEDGE_ID);

    expect(clearLocalPledge).not.toHaveBeenCalled();
  });
});
