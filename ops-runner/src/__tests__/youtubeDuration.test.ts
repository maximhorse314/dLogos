import { fetchVideoDurationSeconds, durationMatches, __testing } from "../services/youtube/duration";

function page(body: string) {
  return { ok: true, status: 200, text: async () => body } as unknown as Response;
}

describe("youtube duration", () => {
  it("reads lengthSeconds out of the watch page without an API key", async () => {
    const fetchImpl = (async () =>
      page('var x = {"videoId":"abc","lengthSeconds":"5432","keywords":[]};')) as unknown as typeof fetch;
    await expect(fetchVideoDurationSeconds({ fetch: fetchImpl }, "abc")).resolves.toBe(5432);
  });

  it("returns null rather than throwing when the page shape changes", async () => {
    const fetchImpl = (async () => page("<html>no player payload here</html>")) as unknown as typeof fetch;
    await expect(fetchVideoDurationSeconds({ fetch: fetchImpl }, "abc")).resolves.toBeNull();
  });

  it("returns null rather than throwing when the fetch itself fails", async () => {
    const fetchImpl = (async () => { throw new Error("network down"); }) as unknown as typeof fetch;
    await expect(fetchVideoDurationSeconds({ fetch: fetchImpl }, "abc")).resolves.toBeNull();
  });
});

describe("durationMatches", () => {
  it("accepts a video the same length as the episode", () => {
    // Real numbers: JRE #2546 is 153m18s of audio against 151m49s of video.
    expect(durationMatches(9198, 9109)).toBe(true);
  });

  it("accepts the ad/intro drift between an audio cut and a video cut", () => {
    // Pod Save America: 92m20s audio, 89m45s video.
    expect(durationMatches(5540, 5385)).toBe(true);
  });

  it("REJECTS a clip standing in for a full episode", () => {
    expect(durationMatches(5540, 480)).toBe(false);
  });

  it("rejects a video far longer than the episode", () => {
    expect(durationMatches(3600, 14400)).toBe(false);
  });

  it("ACCEPTS when either length is unknown — never drop a good video over our own blindness", () => {
    // Fail open on purpose. Rejecting because we could not measure would lose
    // real videos to a page-shape change or a missing RSS duration, which is a
    // worse outcome than occasionally trusting the mapping we were given.
    expect(durationMatches(null, 5000)).toBe(true);
    expect(durationMatches(5000, null)).toBe(true);
    expect(durationMatches(null, null)).toBe(true);
    expect(durationMatches(0, 5000)).toBe(true);
  });

  it("keeps the tolerance band explicit", () => {
    expect(__testing.MIN_RATIO).toBe(0.8);
    expect(__testing.MAX_RATIO).toBe(1.25);
  });
});
