/**
 * A vote credits the sharer whose link brought the fan in (`referrer_code`).
 *
 * The chokepoint used to read `?ref=` off the CURRENT URL at commit time. Since the
 * vote moved to the `/nominate` page, that URL is the flow's own, which never carries
 * `ref`, so every vote cast through the flow lost its referrer. And a `ref` longer than
 * the API's 10-character cap made the server refuse the whole vote.
 */
jest.mock("@/utils/auth", () => ({
  __esModule: true,
  getFEAccessToken: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/utils/metaPixel", () => ({ trackMetaPixelEvent: jest.fn() }));

import { postNominationSignature } from "@/lib/nomination/postNominationSignature";
import { rememberAttribution } from "@/lib/attribution";
import type { Podcast } from "@/interfaces/podcast";

const TARGET = {
  speaker: { slug: "michael-saylor-62a357", x_handle: "@saylor" },
  podcast: { id: "pod-jre", name: "JRE", slug: "the-joe-rogan-experience" } as unknown as Podcast,
};
const USER = { email: "fan@example.com", first_name: "Fan" };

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
    json: async () => ({ data: { signature: { id: "sig-1", invite_code: "ZZ99ZZ" } } }),
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  jest.spyOn(window, "dispatchEvent").mockImplementation(() => true);
});

afterEach(() => {
  jest.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

it("credits the referrer a fan landed with, even though the vote is cast on /nominate", async () => {
  window.history.replaceState(null, "", "/podcasts/the-joe-rogan-experience/guests/michael-saylor-62a357?ref=AB12CD");
  rememberAttribution();
  window.history.replaceState(null, "", "/nominate?entry=quick&podcast=the-joe-rogan-experience");

  await postNominationSignature(TARGET, USER);

  expect(postedBody().referrer_code).toBe("AB12CD");
});

it("does not send a ref the API would refuse, so the vote still goes through", async () => {
  window.history.replaceState(null, "", "/podcasts/the-joe-rogan-experience/guests/michael-saylor-62a357?ref=newsletter-october");
  rememberAttribution();

  await postNominationSignature(TARGET, USER);

  expect(postedBody()).not.toHaveProperty("referrer_code");
});

it("sends no referrer for a fan who arrived without one", async () => {
  window.history.replaceState(null, "", "/nominate");

  await postNominationSignature(TARGET, USER);

  expect(postedBody()).not.toHaveProperty("referrer_code");
});
