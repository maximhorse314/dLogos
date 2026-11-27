import { showFromSearch, speakerFromSearch } from "../dlogosSearch";

// Both build a Supabase client when imported; neither is what these tests are about.
jest.mock("@/lib/nomination/postNominationSignature", () => ({ postNominationSignature: jest.fn() }));
jest.mock("@/utils/utils", () => ({
  getAvatarImageUrl: (u?: string | null) => (!u ? null : u.includes("https") ? u : `https://storage.example/avatars/${u}`),
}));
import { voteTarget } from "../spinVote";
import { unchartedLanding } from "../spinLogic";

// Rows exactly as production's search routes returned them (2026-09-21).
const naval = {
  id: "fbaa3050-246e-4a1a-95d9-7f06675f3e6e",
  slug: "naval-a0e668",
  first_name: "Naval",
  last_name: "",
  x_handle: "@naval",
  image_url: "https://pbs.twimg.com/profile_images/1256841238298292232/ycqwaMI2.jpg",
  bio: "Incompressible",
  x_follower_count: 2900000,
};
const allIn = {
  id: "507448ed-df4a-4ab5-a921-a58f90bb53c9",
  slug: "all-in-f54ec8f4",
  name: "All-in",
  host: null,
  image_url: "/api/v2/image-proxy?url=https%3A%2F%2Fmedia.rss.com%2Ftalkaboutjesus%2F20220119_050107_2a10ef43ebd87d210aec2a97d39ce9e9.jpg",
  categories: ["business"],
};

describe("people and shows found on dLogos", () => {
  it("a person keeps their page, handle and photo, and carries no lanes (people have no categories yet)", () => {
    const p = speakerFromSearch(naval);
    expect(p).toMatchObject({ key: "naval-a0e668", name: "Naval", dlogosSlug: "naval-a0e668", xHandle: "naval", imageUrl: naval.image_url, lanes: [] });
  });

  it("a bare filename photo is a file in the avatars bucket", () => {
    expect(speakerFromSearch({ ...naval, image_url: "naval.jpg" })?.imageUrl).toBe("https://storage.example/avatars/naval.jpg");
  });

  it("drops a row it could not vote on or name", () => {
    expect(speakerFromSearch({ ...naval, slug: null })).toBeNull();
    expect(speakerFromSearch({ ...naval, first_name: " ", last_name: null })).toBeNull();
    expect(showFromSearch({ ...allIn, id: null })).toBeNull();
    expect(showFromSearch({ ...allIn, name: "" })).toBeNull();
  });

  it("a show keeps its page, unwraps artwork already inside our proxy, and lands in lanes by its categories", () => {
    const s = showFromSearch(allIn);
    // "business" is the feed's own name, not a registry slug: no registry category, but it names a lane.
    expect(s).toMatchObject({ key: "all-in-f54ec8f4", dlogosId: allIn.id, dlogosSlug: "all-in-f54ec8f4", host: "", categories: [], lanes: ["business"] });
    expect(showFromSearch({ ...allIn, categories: ["Comedy", "true crime", "Society & Culture"] })?.lanes).toEqual(["comedy", "culture"]);
    expect(s?.imageUrl).toBe("https://media.rss.com/talkaboutjesus/20220119_050107_2a10ef43ebd87d210aec2a97d39ce9e9.jpg");
    expect(showFromSearch({ ...allIn, image_url: "https://cdn.example/a.jpg" })?.imageUrl).toBe("https://cdn.example/a.jpg");
  });

  it("pairing the two makes a pairing a vote can land on", () => {
    const t = voteTarget(unchartedLanding(speakerFromSearch(naval)!, showFromSearch(allIn)!));
    expect(t?.speaker.slug).toBe("naval-a0e668");
    expect(t?.podcast).toMatchObject({ id: allIn.id, slug: "all-in-f54ec8f4" });
  });
});
