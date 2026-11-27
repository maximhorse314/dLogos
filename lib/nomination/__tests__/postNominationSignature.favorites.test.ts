// A new vote auto-favorites its nomination server-side (best-effort, off the
// response path), so nothing on the client knows the favorites list changed —
// the sidebar and profile shelf kept serving their cached copy. Announce it
// from the vote chokepoint so every mounted list revalidates.
jest.mock("@/utils/auth", () => ({
  __esModule: true,
  getFEAccessToken: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/utils/metaPixel", () => ({ trackMetaPixelEvent: jest.fn() }));

import { postNominationSignature } from "@/lib/nomination/postNominationSignature";
import { NOMINATION_FAVORITES_UPDATED_EVENT } from "@/constants/favoritesEvents";
import type { Podcast } from "@/interfaces/podcast";

const TARGET = {
  speaker: { slug: "jamie-lee-curtis-d23bfd", x_handle: "" },
  podcast: { id: "pod-jre", name: "JRE", slug: "the-joe-rogan-experience" } as unknown as Podcast,
};
const USER = { email: "fan@example.com", first_name: "Fan" };

function mockPost(status: number, body: unknown) {
  global.fetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

let dispatched: string[];

beforeEach(() => {
  dispatched = [];
  jest.spyOn(window, "dispatchEvent").mockImplementation((event: Event) => {
    dispatched.push(event.type);
    return true;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

it("announces the favorites change after a genuinely new vote", async () => {
  mockPost(200, { data: { signature: { id: "sig-1", invite_code: "abc" } } });

  await postNominationSignature(TARGET, USER);

  expect(dispatched).toContain(NOMINATION_FAVORITES_UPDATED_EVENT);
});

it("stays quiet when the server reports the user already signed", async () => {
  mockPost(409, { data: { already_signed: true } });

  const result = await postNominationSignature(TARGET, USER);

  expect(result.alreadySigned).toBe(true);
  expect(dispatched).not.toContain(NOMINATION_FAVORITES_UPDATED_EVENT);
});
