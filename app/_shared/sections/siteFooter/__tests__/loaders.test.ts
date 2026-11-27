const cacheLife = jest.fn();
const discoveryBundle = jest.fn();

jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
jest.mock("next/server", () => ({ connection: jest.fn(async () => {}) }));
jest.mock("next/image", () => ({ getImageProps: ({ src }: { src: string }) => ({ props: { src, srcSet: "" } }) }));
jest.mock("@/app/_shared/lib/imageLoads", () => ({ photoLoads: async () => true, artworkLoads: async () => true }));
jest.mock("@/app/_shared/lib/discovery", () => ({ discoveryBundle: (q: unknown) => discoveryBundle(q) }));

import { FEATURED_NOMINATIONS } from "@/lib/landing/data";
import { loadFooterNominations, loadSkyPool } from "../loaders";
import { SHELL_PICKS } from "@/app/_shared/lib/shellReads";

const show = { id: "p1", slug: "show", name: "Show", imageUrl: "https://img.test/show.png", categories: [], nominations: 1, votes: 9, votesWindow: 3 };
const person = { id: "s1", slug: "ada", xHandle: "ada", name: "Ada", imageUrl: "https://img.test/ada.png", followers: 0, categories: [], votes: 9, podcasts: 1, votes7d: 1, votes30d: 3 };
const BUNDLE = {
  nominations: { savedPick: [{ podcast: show, nominee: person, votes: 9, recentVotes: 0, firstVoteAt: null, lastVoteAt: null }] },
  podcasts: { savedPick: [show], sky: [show] },
  speakers: { savedPick: [person], sky: [person] },
  featured: [{ position: 1, xHandle: "ada", podcast: show, nominee: { slug: "ada", name: "Ada", imageUrl: person.imageUrl }, votes: 9 }],
  topShowEpisode: { podcastSlug: "show", slug: "ep-1" },
};

/**
 * A deploy-tier read (the App Shell's footer): a failed read is held for seconds inside the cache,
 * which at build is a per-request hole, never a failed page; at request time it is the empty shape.
 * Both parts and the root prefetch's picks come from ONE bundle read per request (`shellReads.ts`).
 */
describe("the footer's deploy-tier reads", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(console, "log").mockImplementation(() => {});
  });

  it("holds a failed bundle read for seconds: the hand-authored strip, no riders", async () => {
    discoveryBundle.mockRejectedValue(new Error("57014 canceling statement due to statement timeout"));
    const items = await loadFooterNominations();
    expect(items.map((n) => n.href)).toEqual(FEATURED_NOMINATIONS.map((n) => n.href));
    await expect(loadSkyPool()).resolves.toEqual({ faces: [], shows: [] });
    expect(cacheLife).toHaveBeenCalledWith("deploy");
    expect(cacheLife).toHaveBeenCalledWith("seconds");
  });

  it("reads the strip, the constellation and the saved-page picks from one bundle", async () => {
    discoveryBundle.mockResolvedValue(BUNDLE);
    const [items, sky, nomination, podcast, profile, episode] = await Promise.all([
      loadFooterNominations(),
      loadSkyPool(),
      SHELL_PICKS.nomination(),
      SHELL_PICKS.podcast(),
      SHELL_PICKS.profile(),
      SHELL_PICKS.episode(),
    ]);
    expect(items.map((n) => n.href)).toEqual(["/podcasts/show/guests/ada"]);
    expect(sky.faces.length + sky.shows.length).toBeGreaterThan(0);
    expect({ nomination, podcast, profile, episode }).toEqual({
      nomination: { slug: "show", xHandle: "ada" },
      podcast: { slug: "show" },
      profile: { slug: "ada" },
      episode: { slug: "show", episodeSlug: "ep-1" },
    });
    expect(discoveryBundle.mock.calls[0][0]).toMatchObject({
      featured: true,
      podcasts: { sky: { sort: "window", windowDays: 30, limit: 24 } },
      speakers: { sky: { sort: "month", limit: 24 } },
    });
  });
});
