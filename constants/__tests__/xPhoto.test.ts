import { parseXPhotoUrl, xPhotoSourceUrls, xPhotoStoragePath } from "../xPhoto";

describe("parseXPhotoUrl", () => {
  it("reads X's photo id and name from a saved link", () => {
    expect(parseXPhotoUrl("https://pbs.twimg.com/profile_images/1710036756731510784/FyfFgM-B.jpg")).toEqual({
      id: "1710036756731510784",
      name: "FyfFgM-B",
      ext: "jpg",
    });
  });

  it("drops X's size suffix so every rendition of a photo is one photo", () => {
    for (const suffix of ["_normal", "_bigger", "_mini", "_400x400", "_200x200", "_reasonably_small"]) {
      expect(parseXPhotoUrl(`https://pbs.twimg.com/profile_images/123/AbC_d-9${suffix}.png`)).toEqual({
        id: "123",
        name: "AbC_d-9",
        ext: "png",
      });
    }
  });

  it("keeps an underscore that is part of the name", () => {
    expect(parseXPhotoUrl("https://pbs.twimg.com/profile_images/1144926590/IMG_1234.jpeg")?.name).toBe("IMG_1234");
  });

  it("is not fooled by other hosts, other X paths, or empty values", () => {
    for (const url of [
      null,
      undefined,
      "",
      "https://x/a_normal.jpg",
      "https://abs.twimg.com/sticky/default_profile_images/default_profile_400x400.png",
      "https://pbs.twimg.com/media/Gx1.jpg",
      "https://pbs.twimg.com/profile_banners/123/1600000000",
      "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/speaker-profile-images/x/1-a.jpg",
      "https://evil.test/pbs.twimg.com/profile_images/1/a.jpg",
    ]) {
      expect(parseXPhotoUrl(url)).toBeNull();
    }
  });
});

describe("xPhotoSourceUrls", () => {
  it("tries the 400px rendition first, then the saved link", () => {
    const saved = "https://pbs.twimg.com/profile_images/1/abc.jpg";
    expect(xPhotoSourceUrls(saved)).toEqual(["https://pbs.twimg.com/profile_images/1/abc_400x400.jpg", saved]);
  });

  it("does not list the same link twice", () => {
    const saved = "https://pbs.twimg.com/profile_images/1/abc_400x400.jpg";
    expect(xPhotoSourceUrls(saved)).toEqual([saved]);
  });

  it("offers nothing for a link that is not an X photo", () => {
    expect(xPhotoSourceUrls("https://example.com/a.jpg")).toEqual([]);
  });
});

describe("xPhotoStoragePath", () => {
  it("names the copy after X's photo id, so one photo is one object", () => {
    const photo = parseXPhotoUrl("https://pbs.twimg.com/profile_images/1710036756731510784/FyfFgM-B_normal.jpg")!;
    expect(xPhotoStoragePath(photo, "jpg")).toBe("x/1710036756731510784-FyfFgM-B.jpg");
  });
});
