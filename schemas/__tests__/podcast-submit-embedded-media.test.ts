import { SubmitPodcastEmbeddedMediaSchema } from "@/schemas/podcast";

describe("SubmitPodcastEmbeddedMediaSchema", () => {
  const baseInput = {
    podcast_id: "00000000-0000-4000-8000-000000000001",
    asset_url: "https://x.com/example/status/1",
  };

  it("accepts the minimal Community Highlights payload and applies defaults", () => {
    const result = SubmitPodcastEmbeddedMediaSchema.safeParse(baseInput);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.show_on_podcast).toBe(true);
    expect(result.data.show_on_speaker).toBe(false);
    expect(result.data.show_on_nomination).toBe(false);
    expect(result.data.speaker).toBeUndefined();
    expect(result.data.asset_type).toBe("media");
  });

  it("accepts a nomination submission with the speaker's slug and all show_on flags", () => {
    const result = SubmitPodcastEmbeddedMediaSchema.safeParse({
      ...baseInput,
      speaker: "example-guest-1a2b3c",
      show_on_podcast: true,
      show_on_speaker: true,
      show_on_nomination: true,
      description: "Why this matters",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.speaker).toBe("example-guest-1a2b3c");
    expect(result.data.show_on_speaker).toBe(true);
    expect(result.data.show_on_nomination).toBe(true);
  });

  it("accepts speaker as null", () => {
    const result = SubmitPodcastEmbeddedMediaSchema.safeParse({
      ...baseInput,
      speaker: null,
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty string speaker", () => {
    const result = SubmitPodcastEmbeddedMediaSchema.safeParse({
      ...baseInput,
      speaker: "",
    });
    expect(result.success).toBe(false);
  });

  it("rejects non-uuid podcast_id", () => {
    const result = SubmitPodcastEmbeddedMediaSchema.safeParse({
      ...baseInput,
      podcast_id: "not-a-uuid",
    });
    expect(result.success).toBe(false);
  });
});
