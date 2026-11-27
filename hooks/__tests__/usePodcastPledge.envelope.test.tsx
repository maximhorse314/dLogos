/**
 * The API envelope carries `message` (written for the fan) and `error` (a stable
 * code to branch on or log). This hook threw the CODE, and its message is
 * rendered verbatim in the pledge flow, so a fan whose podcast had pledging
 * switched off was shown "pledge_not_enabled_for_podcast".
 */
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: jest.fn().mockResolvedValue("test-token"),
}));

import { act, renderHook, waitFor } from "@testing-library/react";
import { usePodcastPledge } from "@/hooks/usePodcastPledge";

const PODCAST_ID = "22222222-2222-4222-8222-222222222222";

// No `recipient_organization_id`: D4 took it off the wire, and the type no longer
// declares it, so a caller cannot reintroduce it without a compile error.
const payload = {
  total_amount_cents: 2500,
  split_now_percent: 0,
  split_later_percent: 100,
  is_public: true,
  attempt_key: "99999999-9999-4999-8999-999999999999",
};

const respondWith = (body: Record<string, unknown>) => {
  const fetchMock = jest.fn().mockResolvedValue({ ok: false, status: 400, json: async () => body });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe("usePodcastPledge — envelope errors", () => {
  // preparePledgeIntent logs the refusal it reduces to `error`; pinned, not printed.
  let logged: jest.SpyInstance;
  beforeEach(() => {
    logged = jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => logged.mockRestore());

  /** Prepares inside act (the failure sets state), and checks the refusal was logged. */
  async function prepareRefused(result: { current: ReturnType<typeof usePodcastPledge> }) {
    await act(async () => {
      await result.current.preparePledgeIntent(payload);
    });
    expect(logged).toHaveBeenCalledWith("Error preparing pledge:", expect.any(Error));
  }

  it("surfaces the user-facing sentence, not the error code", async () => {
    respondWith({
      success: false,
      error: "pledge_not_enabled_for_podcast",
      message: "This show is not accepting pledges yet.",
    });

    const { result } = renderHook(() => usePodcastPledge(PODCAST_ID));
    await prepareRefused(result);

    await waitFor(() =>
      expect(result.current.error).toBe("This show is not accepting pledges yet.")
    );
    expect(result.current.error).not.toContain("pledge_not_enabled_for_podcast");
  });

  it("still surfaces the code for an older route that sends no message", async () => {
    respondWith({ success: false, error: "pledge_not_enabled_for_podcast" });

    const { result } = renderHook(() => usePodcastPledge(PODCAST_ID));
    await prepareRefused(result);

    // Not the sentence, but not silence either: something actionable reaches the
    // caller rather than an empty error box.
    await waitFor(() => expect(result.current.error).toBe("pledge_not_enabled_for_podcast"));
  });

  it("surfaces the sentence from the kill-switch refusal too", async () => {
    respondWith({
      success: false,
      error: "pledge_saving_disabled",
      message: "Pledging is paused right now. Nothing was saved and nothing was charged.",
    });

    const { result } = renderHook(() => usePodcastPledge(PODCAST_ID));
    await prepareRefused(result);

    await waitFor(() =>
      expect(result.current.error).toBe(
        "Pledging is paused right now. Nothing was saved and nothing was charged."
      )
    );
  });

  /**
   * The v2 consent wire. The hook posts the server's OWN sentence back, and nothing else:
   * the numbers stopped being inputs, and a locally composed sentence could only ever
   * disagree with the hashed one (which, before the UTC fix, is exactly how every confirm
   * for a pledge drafted 00:00-08:00 UTC would have failed).
   */
  describe("recordConsent", () => {
    function captureBody() {
      const fetchMock = jest
        .fn()
        .mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, data: { recorded: true } }) });
      global.fetch = fetchMock as unknown as typeof fetch;
      return fetchMock;
    }

    it("echoes the prepared intent's consent text and posts nothing else", async () => {
      const fetchMock = captureBody();
      const { result } = renderHook(() => usePodcastPledge(PODCAST_ID));

      const ok = await result.current.recordConsent({
        pledge_id: "pledge_123",
        consent_text: "You pledge $25.00 toward this episode.",
      });

      expect(ok).toBe(true);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("/api/v2/pledges/pledge_123/consent");
      expect(JSON.parse(init.body)).toEqual({
        consentText: "You pledge $25.00 toward this episode.",
      });
    });

    // The v1 fields are gone from the wire, not merely ignored by the server.
    it.each([
      "sendNowAmountCents",
      "sendLaterAmountCents",
      "feeCents",
      "recipientOrganizationName",
      "expiresAt",
      "splitNowPercent",
      "splitLaterPercent",
    ])("no longer sends %s", async (field) => {
      const fetchMock = captureBody();
      const { result } = renderHook(() => usePodcastPledge(PODCAST_ID));

      await result.current.recordConsent({ pledge_id: "pledge_123", consent_text: "text" });

      expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty(field);
    });

    // A server that supplied no text still gets a valid affirmation: it records its own.
    it("omits consentText entirely when the intent carries none", async () => {
      const fetchMock = captureBody();
      const { result } = renderHook(() => usePodcastPledge(PODCAST_ID));

      await result.current.recordConsent({ pledge_id: "pledge_123", consent_text: undefined });

      expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({});
    });

    it("surfaces the server's sentence when the affirmation is refused", async () => {
      respondWith({
        success: false,
        error: "consent_payload_mismatch",
        message: "Those terms do not match your pledge any more. Please review it and confirm again.",
      });
      const { result } = renderHook(() => usePodcastPledge(PODCAST_ID));

      // Wrapped: recordConsent's failure path calls setError, and an unwrapped state
      // update makes this assertion race the re-render (it flaked once in a contended
      // parallel run before this).
      let ok: boolean | undefined;
      await act(async () => {
        ok = await result.current.recordConsent({ pledge_id: "pledge_123", consent_text: "stale" });
      });

      expect(ok).toBe(false);
      await waitFor(() =>
        expect(result.current.error).toBe(
          "Those terms do not match your pledge any more. Please review it and confirm again."
        )
      );
      expect(result.current.error).not.toContain("consent_payload_mismatch");
    });

    it("surfaces the not-a-draft refusal too", async () => {
      respondWith({
        success: false,
        error: "consent_not_open",
        message: "This pledge is already confirmed, so there is nothing left to sign.",
      });
      const { result } = renderHook(() => usePodcastPledge(PODCAST_ID));

      await act(async () => {
        await result.current.recordConsent({ pledge_id: "pledge_123", consent_text: "text" });
      });

      await waitFor(() =>
        expect(result.current.error).toBe("This pledge is already confirmed, so there is nothing left to sign.")
      );
    });
  });

  // NOTE: the `code` this hook attaches to the thrown Error is not observable
  // through its public surface — every exported helper catches and reduces the
  // failure to the `error` string. It is asserted in usePledges.envelope, whose
  // verifyRelease rethrows. Kept here so a caller that catches internally, or a
  // future helper that rethrows, has the code rather than only the sentence.
});
