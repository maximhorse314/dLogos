// Every vote goes through postNominationSignature, so it is where a page's boards learn a vote was counted: the
// board steps the row's count up and lights it at once instead of waiting for its next refetch.
jest.mock("@/utils/auth", () => ({
  __esModule: true,
  getFEAccessToken: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/utils/metaPixel", () => ({ trackMetaPixelEvent: jest.fn() }));

import { postNominationSignature } from "@/lib/nomination/postNominationSignature";
import { NOMINATION_VOTE_CAST_EVENT, type NominationVoteCast } from "@/lib/nomination/voteCastEvent";
import type { Podcast } from "@/interfaces/podcast";

const TARGET = {
  speaker: { slug: "joe-biden-3e1c2a", x_handle: "@JoeBiden", first_name: "Joe", last_name: "Biden", image_url: "https://pbs.twimg.com/biden.jpg" },
  podcast: { id: "pod-lex", name: "Lex Fridman Podcast", slug: "lex-fridman-podcast", image_url: "https://img/lex.jpg" } as unknown as Podcast,
};
const USER = { email: "fan@example.com", first_name: "Fan" };

function mockPost(status: number, body: unknown) {
  global.fetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

let casts: NominationVoteCast[];

beforeEach(() => {
  casts = [];
  jest.spyOn(window, "dispatchEvent").mockImplementation((event: Event) => {
    if (event.type === NOMINATION_VOTE_CAST_EVENT) casts.push((event as CustomEvent<NominationVoteCast>).detail);
    return true;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

it("announces a new vote with what a board needs to show it", async () => {
  mockPost(200, { data: { signature: { id: "sig-1", invite_code: "abc", signature_number: 1 } } });

  await postNominationSignature(TARGET, USER);

  expect(casts).toEqual([
    {
      podcastId: "pod-lex",
      podcastName: "Lex Fridman Podcast",
      podcastSlug: "lex-fridman-podcast",
      podcastImageUrl: "https://img/lex.jpg",
      nomineeSlug: "joe-biden-3e1c2a",
      nomineeXHandle: "@joebiden",
      nomineeName: "Joe Biden",
      nomineeImageUrl: "https://pbs.twimg.com/biden.jpg",
    },
  ]);
});

it("announces nothing when the fan had already voted, since no count changed", async () => {
  mockPost(409, { data: { already_signed: true } });

  const result = await postNominationSignature(TARGET, USER);

  expect(result.alreadySigned).toBe(true);
  expect(casts).toEqual([]);
});
