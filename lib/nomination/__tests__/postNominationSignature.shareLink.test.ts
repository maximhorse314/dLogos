// A first vote mints the nomination's /d/ link inside the insert, and the vote
// response carries it. The chokepoint seeds the share-link cache under every ref
// a share button can build for this pair, so the share step right after the vote
// sends the short link without waiting on another request.
jest.mock("@/utils/auth", () => ({
  __esModule: true,
  getFEAccessToken: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/utils/metaPixel", () => ({ trackMetaPixelEvent: jest.fn() }));

import { postNominationSignature } from "@/lib/nomination/postNominationSignature";
import { __resetShareLinkClient, readShareLink } from "@/lib/urlAliases/shareLinkClient";
import type { Podcast } from "@/interfaces/podcast";

const TARGET = {
  speaker: { id: "prof-1", slug: "michael-saylor-62a357", x_handle: "@saylor" },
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

beforeEach(() => __resetShareLinkClient());

it("seeds the link under the id, slug and handle refs, by podcast id and slug", async () => {
  mockPost(201, { data: { share_alias: "michael-on-joe-rogan-experience", signature: { id: "sig-1", invite_code: "abc" } } });

  await postNominationSignature(TARGET, USER);

  const expected = expect.objectContaining({ alias: "michael-on-joe-rogan-experience", label: "dlogos.xyz/d/michael-on-joe-rogan-experience" });
  for (const podcast of ["pod-jre", "the-joe-rogan-experience"]) {
    for (const profile of ["prof-1", "michael-saylor-62a357", "@saylor"]) {
      expect(readShareLink(`nomination~${podcast}~${profile}`)).toEqual(expected);
    }
  }
});

it("seeds nothing when the response carries no link", async () => {
  mockPost(201, { data: { signature: { id: "sig-1", invite_code: "abc" } } });

  await postNominationSignature(TARGET, USER);

  expect(readShareLink("nomination~pod-jre~prof-1")).toBeUndefined();
});
