import { pickUploadForEpisode } from "../services/youtube/matchUpload";

const EP = { date_published: "2026-08-26T17:00:00Z", duration_seconds: 9198 }; // 153m18s

function upload(videoId: string, published: string, title = "t") {
  return { videoId, title, published };
}

function durations(map: Record<string, number | null>) {
  const calls: string[] = [];
  const fn = async (id: string) => { calls.push(id); return map[id] ?? null; };
  return { fn, calls };
}

describe("pickUploadForEpisode", () => {
  it("picks the one upload whose length matches the episode", async () => {
    const { fn } = durations({ full: 9109, clip: 480, short: 55 });
    const picked = await pickUploadForEpisode(EP, [
      upload("full", "2026-08-26T17:00:18Z"),
      upload("clip", "2026-08-26T18:00:00Z"),
      upload("short", "2026-08-26T19:00:00Z"),
    ], fn);
    expect(picked).toBe("full");
  });

  it("accepts the nearest of several full-length candidates when it DOMINATES in time", async () => {
    // The daily-show case: episodes are near-identical lengths, so the duration
    // band catches the neighbours too — but the true video posts within minutes
    // of the episode while the neighbour's is a day away.
    const { fn } = durations({ own: 9109, nextday: 9200 });
    const picked = await pickUploadForEpisode(EP, [
      upload("own", "2026-08-26T17:00:18Z"),      // 18 seconds after air
      upload("nextday", "2026-08-27T17:00:00Z"),  // the next episode's video
    ], fn);
    expect(picked).toBe("own");
  });

  it("REFUSES two full-length candidates at comparable distances", async () => {
    const { fn } = durations({ a: 9100, b: 9200 });
    const picked = await pickUploadForEpisode(EP, [
      upload("a", "2026-08-26T18:00:00Z"),  // 1h away
      upload("b", "2026-08-26T20:00:00Z"),  // 3h away — not 4x the (floored) best
    ], fn);
    expect(picked).toBeNull();
  });

  it("ignores uploads outside the air-time window", async () => {
    const { fn, calls } = durations({ old: 9198 });
    const picked = await pickUploadForEpisode(EP, [
      upload("old", "2026-08-10T17:00:00Z"), // 16 days away
    ], fn);
    expect(picked).toBeNull();
    expect(calls).toHaveLength(0); // never even measured
  });

  it("skips an episode with no RSS duration — nothing to prove uniqueness with", async () => {
    const { fn, calls } = durations({ v: 9000 });
    const picked = await pickUploadForEpisode(
      { date_published: "2026-08-26T17:00:00Z", duration_seconds: null },
      [upload("v", "2026-08-26T17:00:00Z")], fn,
    );
    expect(picked).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("a candidate whose length cannot be measured does not survive", async () => {
    // Opposite polarity to the vendor-mapping guard, on purpose: here length IS
    // the claim, so unmeasurable proves nothing.
    const { fn } = durations({ mystery: null });
    const picked = await pickUploadForEpisode(EP, [
      upload("mystery", "2026-08-26T17:00:00Z"),
    ], fn);
    expect(picked).toBeNull();
  });

  it("measures nearest-published first and caps the fetches", async () => {
    const { fn, calls } = durations({});
    const uploads = Array.from({ length: 10 }, (_, i) =>
      upload(`v${i}`, new Date(Date.parse(EP.date_published) + i * 3_600_000).toISOString()));
    await pickUploadForEpisode(EP, uploads, fn);
    expect(calls).toHaveLength(6);
    expect(calls[0]).toBe("v0");
  });
});
