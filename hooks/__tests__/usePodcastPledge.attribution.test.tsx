/**
 * `recordConsent` is the one client call every pledge surface makes when the fan agrees
 * (the nominate flow's pledge step and the legacy pledge flow both go through it), so it
 * is where the pledge picks up where the fan came from.
 */
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: jest.fn().mockResolvedValue("test-token"),
}));

import { renderHook } from "@testing-library/react";
import { usePodcastPledge } from "@/hooks/usePodcastPledge";
import { rememberAttribution } from "@/lib/attribution";

const PODCAST_ID = "22222222-2222-4222-8222-222222222222";
const INTENT = { pledge_id: "pledge_123", consent_text: "I authorize this pledge." };

let fetchMock: jest.Mock;

function postedBody(): Record<string, unknown> {
  const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return JSON.parse(init.body as string);
}

beforeEach(() => {
  window.sessionStorage.clear();
  fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ success: true, data: { recorded: true } }),
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

it("sends where the fan came from with the affirmation", async () => {
  window.history.replaceState(null, "", "/podcasts/jre/guests/saylor?ref=AB12CD&utm_source=newsletter");
  rememberAttribution();
  window.history.replaceState(null, "", "/nominate?step=pledge");

  const { result } = renderHook(() => usePodcastPledge(PODCAST_ID));
  await result.current.recordConsent(INTENT);

  expect(postedBody()).toEqual(
    expect.objectContaining({
      consentText: INTENT.consent_text,
      attribution: expect.objectContaining({
        ref: "AB12CD",
        utm_source: "newsletter",
        landing_path: "/podcasts/jre/guests/saylor",
      }),
    })
  );
});

it("sends no attribution when the fan arrived without any", async () => {
  window.history.replaceState(null, "", "/nominate?step=pledge");

  const { result } = renderHook(() => usePodcastPledge(PODCAST_ID));
  await result.current.recordConsent(INTENT);

  expect(postedBody()).not.toHaveProperty("attribution");
});
