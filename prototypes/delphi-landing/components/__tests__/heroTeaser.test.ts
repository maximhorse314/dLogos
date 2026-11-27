/**
 * A landing nomination as the engage quick-vote target (the featured cards'
 * Vote). The hero's rotating pairs no longer come from these rows: they are
 * well-known people from services/nominateTeaser.
 */
import { nomineeVoteTarget } from "../logic";
import type { Nominee } from "../data";

const row = (over: Partial<Nominee>): Nominee => ({
  handle: "person",
  slug: "person-1a2b3c",
  name: "Some Person",
  shortName: "Some",
  imageUrl: "https://pbs.twimg.com/person.jpg",
  votes: 10,
  showName: "Some Show",
  showSlug: "some-show",
  showImageUrl: "https://megaphone.imgix.net/show.jpg",
  showId: "11111111-1111-1111-1111-111111111111",
  href: "/podcasts/some-show/guests/person-1a2b3c",
  ...over,
});

describe("nomineeVoteTarget", () => {
  it("is null without a live show id: nothing to vote on", () => {
    expect(nomineeVoteTarget(row({ showId: undefined }))).toBeNull();
  });

  it("maps the row to the quick-vote target, slug-first, images raw, the show image kept", () => {
    expect(nomineeVoteTarget(row({ name: "Mary Ann Smith" }))).toEqual({
      speaker: {
        x_handle: "person",
        slug: "person-1a2b3c",
        first_name: "Mary",
        last_name: "Ann Smith",
        image_url: "https://pbs.twimg.com/person.jpg",
      },
      podcast: {
        id: "11111111-1111-1111-1111-111111111111",
        slug: "some-show",
        name: "Some Show",
        // Dropping this mints a share card with an initials plate (BLD-2494).
        image_url: "https://megaphone.imgix.net/show.jpg",
      },
    });
  });
});
