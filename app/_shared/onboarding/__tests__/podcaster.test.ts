import { bookCallHref, PODCAST_PARTNER_CALL_URL } from "../podcaster";

describe("bookCallHref", () => {
  it("puts the picked show in the booking notes", () => {
    expect(bookCallHref("The Joe Rogan Experience")).toBe(`${PODCAST_PARTNER_CALL_URL}?notes=Podcast%3A%20The%20Joe%20Rogan%20Experience`);
  });

  it("encodes characters that would break the query", () => {
    const url = new URL(bookCallHref("Pod & Co #1?"));
    expect(url.searchParams.get("notes")).toBe("Podcast: Pod & Co #1?");
  });

  it("is the bare link when no show was picked", () => {
    expect(bookCallHref(null)).toBe(PODCAST_PARTNER_CALL_URL);
    expect(bookCallHref("   ")).toBe(PODCAST_PARTNER_CALL_URL);
  });
});
