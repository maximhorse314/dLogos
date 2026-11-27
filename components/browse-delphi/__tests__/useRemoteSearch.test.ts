import {
  nominationFromSearch,
  podcastFromSearch,
  speakerFromSearch,
} from "../useRemoteSearch";

jest.mock("@/utils/utils", () => ({
  getAvatarImageUrl: (raw: string) =>
    raw.startsWith("http") ? raw : `https://avatars.example/${raw}`,
}));

/**
 * The governing rule, the same one the nominate rails follow: a count we were
 * NOT given is unknown, never 0. The podcast and profile search endpoints
 * return identity only, so a result that printed "0 votes" would be a claim
 * about a show or a person that nobody made.
 */
describe("search result mappers", () => {
  describe("podcasts", () => {
    const row = {
      id: "pod-1",
      name: "The Joe Rogan Experience",
      slug: "jre-123",
      image_url: "resolved-by-the-endpoint.jpg",
      categories: ["crypto", "News", "utter-nonsense"],
    };

    it("marks counts unknown rather than reporting zero", () => {
      const out = podcastFromSearch(row)!;
      expect(out.countsKnown).toBe(false);
      expect(out.nominations).toBe(0);
      expect(out.votes).toBe(0);
    });

    it("keeps artwork the endpoint already resolved", () => {
      expect(podcastFromSearch(row)!.image).toBe("resolved-by-the-endpoint.jpg");
      expect(podcastFromSearch({ ...row, image_url: null })!.image).toBeNull();
    });

    it("rescues a stored LABEL and drops off-registry junk", () => {
      const out = podcastFromSearch(row)!;
      expect(out.categories).toContain("crypto");
      expect(out.categories).not.toContain("utter-nonsense");
      expect(out.domains).toContain("Technology");
    });

    it("drops a row with no identity rather than rendering a blank card", () => {
      expect(podcastFromSearch({ name: "No id" })).toBeNull();
      expect(podcastFromSearch({ id: "x", name: "No slug" })).toBeNull();
    });
  });

  describe("speakers", () => {
    it("composes the name, since profiles has no name column", () => {
      const out = speakerFromSearch({
        id: "p1",
        first_name: "Michael",
        last_name: "Saylor",
        slug: "michael-saylor",
      })!;
      expect(out.name).toBe("Michael Saylor");
      expect(out.countsKnown).toBe(false);
      expect(out.href).toBe("/profiles/michael-saylor");
    });

    it("resolves a BARE FILENAME avatar before imageUrlOr", () => {
      // imageUrlOr on a bare filename renders PODCAST placeholder artwork on a
      // human face (g66/g67), which reads as the wrong person.
      const out = speakerFromSearch({ id: "p1", first_name: "Cher", image_url: "abc.jpg" })!;
      expect(out.image).toBe("https://avatars.example/abc.jpg");
    });

    it("links an X-less speaker by slug, and keeps followers, which IS returned", () => {
      const out = speakerFromSearch({
        id: "p2",
        first_name: "No",
        last_name: "Handle",
        slug: "no-handle",
        x_follower_count: 1200,
      })!;
      expect(out.xHandle).toBe("");
      expect(out.href).toBe("/profiles/no-handle");
      expect(out.followers).toBe(1200);
    });

    it("drops a row with no usable name", () => {
      expect(speakerFromSearch({ id: "p3" })).toBeNull();
    });
  });

  describe("nominations", () => {
    const row = {
      podcast_id: "pod-1",
      podcast_name: "JRE",
      podcast_slug: "jre-123",
      podcast_image_url: "art.jpg",
      speaker_name: "Michael Saylor",
      speaker_slug: "michael-saylor",
      x_handle: "@Saylor",
      signatures_count: 1033,
      href: "/podcasts/jre-123/guests/michael-saylor",
    };

    it("keeps the real count, because THIS endpoint returns one", () => {
      expect(nominationFromSearch(row)!.votes).toBe(1033);
    });

    it("canonicalises the handle and keys on slug so X-less rows cannot collide", () => {
      const out = nominationFromSearch(row)!;
      expect(out.xHandle).toBe("saylor");
      expect(out.id).toBe("pod-1:michael-saylor");

      const xless = nominationFromSearch({ ...row, x_handle: null, speaker_slug: null })!;
      const otherXless = nominationFromSearch({
        ...row,
        x_handle: null,
        speaker_slug: null,
        speaker_name: "Someone Else",
      })!;
      expect(xless.id).not.toBe(otherXless.id);
    });

    it("drops a row it could not link", () => {
      expect(nominationFromSearch({ ...row, href: undefined })).toBeNull();
    });
  });
});
