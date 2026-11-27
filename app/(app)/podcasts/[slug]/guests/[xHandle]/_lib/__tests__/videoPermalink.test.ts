import { requestedVideoId, videoPermalink } from "../videoPermalink";

describe("videoPermalink", () => {
  it("adds the video param to the page URL", () => {
    expect(videoPermalink("https://dlogos.xyz/podcasts/jre/guests/saylor", "abc")).toBe(
      "https://dlogos.xyz/podcasts/jre/guests/saylor?video=abc",
    );
  });

  it("keeps existing params and replaces an old video param", () => {
    expect(videoPermalink("https://dlogos.xyz/p/g?ref=x&video=old", "new")).toBe("https://dlogos.xyz/p/g?ref=x&video=new");
  });
});

describe("requestedVideoId", () => {
  it("reads the id from a search string", () => {
    expect(requestedVideoId("?ref=x&video=abc")).toBe("abc");
  });

  it("is null when absent or blank", () => {
    expect(requestedVideoId("?ref=x")).toBeNull();
    expect(requestedVideoId("?video=")).toBeNull();
  });
});
