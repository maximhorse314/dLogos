/**
 * The vote chokepoint mints the nomination's share cards from the target it is
 * handed, and the show plate is drawn from `podcast.image_url`. A target built
 * without it renders initials and uploads them to a deterministic storage path
 * that every later render skips (BLD-2494: 33 of the 40 hottest prod nominations
 * were pinned that way). These pin the field at the builder, where the `as
 * Podcast` cast would otherwise let it go missing silently.
 */
import { commitVote } from "../commit";
import type { Show, Speaker } from "../data";

const postNominationSignature = jest.fn();
jest.mock("@/lib/nomination/postNominationSignature", () => ({
  postNominationSignature: (...args: unknown[]) => postNominationSignature(...args),
}));

const speaker: Speaker = {
  key: "jacob-coxon-7905ba",
  slug: "jacob-coxon-7905ba",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: "hilbertspaess",
  name: "Jacob Coxon",
  shortName: "Jacob",
  imageUrl: "https://pbs.twimg.com/profile_images/1/face.jpg",
  openCount: 4,
  totalVotes: 4,
};

const show: Show = {
  key: "lex-fridman-podcast-680cae3c",
  slug: "lex-fridman-podcast-680cae3c",
  id: "04b431d8-07d7-4490-a4ad-12dd37299e5e",
  name: "Lex Fridman Podcast",
  imageUrl: "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
  totals: { nominations: 12, votes: 300 },
  domains: [],
};

const user = { email: "fan@example.com", first_name: "Fan", last_name: "One" };

describe("commitVote hands the vote chokepoint the show's artwork (BLD-2494)", () => {
  beforeEach(() => {
    postNominationSignature.mockReset();
    postNominationSignature.mockResolvedValue({ alreadySigned: false, signature: null });
  });

  it("carries show.imageUrl as podcast.image_url alongside id, slug and name", async () => {
    const outcome = await commitVote({ speaker, show, comment: "", user });
    expect(outcome.ok).toBe(true);
    expect(postNominationSignature).toHaveBeenCalledTimes(1);
    const [target] = postNominationSignature.mock.calls[0] as [{ podcast: Record<string, unknown> }];
    expect(target.podcast).toMatchObject({
      id: show.id,
      slug: show.slug,
      name: show.name,
      image_url: show.imageUrl,
    });
  });

  it("sends no image_url at all, never an empty string, when the show has no artwork", async () => {
    await commitVote({ speaker, show: { ...show, imageUrl: "" }, comment: "", user });
    const [target] = postNominationSignature.mock.calls[0] as [{ podcast: Record<string, unknown> }];
    expect("image_url" in target.podcast ? target.podcast.image_url : undefined).toBeUndefined();
  });
});

describe("commitVote reports who the vote was cast for (BLD-2544)", () => {
  beforeEach(() => {
    postNominationSignature.mockReset();
    postNominationSignature.mockResolvedValue({ alreadySigned: false, signature: { id: "sig-1" } });
  });

  it("returns a web-search pick as the profile it was minted into", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { created: false, profile: { id: "p-1", slug: "siqi-chen-1a2b3c", x_handle: null } },
      }),
    }) as unknown as typeof fetch;
    const webPick: Speaker = {
      ...speaker,
      key: "web:siqi-chen",
      slug: null,
      profileId: null,
      handle: null,
      name: "Siqi Chen",
      web: { searchId: "search-commit-1", personKey: "siqi-chen" },
    };

    const outcome = await commitVote({ speaker: webPick, show, comment: "", user });
    if (!outcome.ok) throw new Error("expected the vote to land");
    expect(outcome.speaker).toMatchObject({ slug: "siqi-chen-1a2b3c", profileId: "p-1", web: undefined });
    const [target] = postNominationSignature.mock.calls[0] as [{ speaker: { slug?: string } }];
    expect(target.speaker.slug).toBe("siqi-chen-1a2b3c");
  });

  it("returns someone already on dLogos unchanged", async () => {
    const outcome = await commitVote({ speaker, show, comment: "", user });
    if (!outcome.ok) throw new Error("expected the vote to land");
    expect(outcome.speaker).toBe(speaker);
  });
});
