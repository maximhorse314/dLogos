/**
 * The hub gallery's override seam: persisted `share_overrides` applied onto a
 * CandidateData item (any family), through the SAME substitution rule the
 * `ensure*` chokepoints use (`resolveEffectiveShareImages`) and the same image
 * resolvers — so the hub's preview and the stored card cannot disagree about
 * what an override means.
 */
import { applyOverridesToCandidate } from "../../shared/fromGenerateOpts";
import { candidateAvailability } from "../../shared/availability";
import type { CandidateData, NominationVoicesData, PodcastCardData, SpeakerCardData } from "../../shared/types";

const PAIR = {
  guest: { name: "Michael Saylor", imageUrl: "/api/proxy?u=saylor" },
  podcast: { name: "The Joe Rogan Experience", imageUrl: "/api/proxy?u=jre" },
};

const NOMINATION: CandidateData = {
  kind: "nomination-default",
  data: { ...PAIR, votes: 333 },
};

describe("applyOverridesToCandidate", () => {
  it("returns the item untouched when there is nothing to apply", () => {
    for (const overrides of [null, undefined, {}]) {
      const { item, renderOptions } = applyOverridesToCandidate(NOMINATION, overrides ?? undefined);
      expect(item).toBe(NOMINATION);
      expect(renderOptions.backgroundUrl ?? null).toBeNull();
    }
  });

  it("substitutes the person and show images on a nomination family, resolved as stored", () => {
    const { item } = applyOverridesToCandidate(NOMINATION, {
      speakerImageUrl: "https://example.com/face.jpg",
      podcastImageUrl: "https://example.com/art.jpg",
    });
    if (item.kind !== "nomination-default") throw new Error("kind changed");
    // Resolved through the candidates resolvers; loadImageCORS makes an external host
    // same-origin through the optimizer when the canvas draws it.
    expect(item.data.guest.imageUrl).toBe("https://example.com/face.jpg");
    expect(item.data.podcast.imageUrl).toBe("https://example.com/art.jpg");
    // Names and counts untouched.
    expect(item.data.guest.name).toBe("Michael Saylor");
    expect(item.data.votes).toBe(333);
    // The input object was not mutated.
    expect(NOMINATION.data.guest.imageUrl).toBe("/api/proxy?u=saylor");
  });

  it("puts the CTA on the data and the background into renderOptions", () => {
    const { item, renderOptions } = applyOverridesToCandidate(NOMINATION, {
      ctaLabel: "Back this conversation",
      ctaStyle: "gold",
      backgroundUrl: "https://example.com/bg.jpg",
    });
    if (item.kind !== "nomination-default") throw new Error("kind changed");
    expect(item.data.cta).toEqual({ label: "Back this conversation", style: "gold" });
    expect(renderOptions.backgroundUrl).toBe("https://example.com/bg.jpg");
  });

  it("a speaker override reaches the speaker mark, a podcast override the show plate — never each other", () => {
    const podcast: CandidateData = {
      kind: "podcast-default",
      data: { podcast: PAIR.podcast, nominationsCount: null, votesTotal: null, topGuests: [] } as PodcastCardData,
    };
    const applied = applyOverridesToCandidate(podcast, { speakerImageUrl: "https://example.com/face.jpg" });
    if (applied.item.kind !== "podcast-default") throw new Error("kind changed");
    // A podcast card has no person slot: the speaker override lands nowhere.
    expect(applied.item.data.podcast.imageUrl).toBe(PAIR.podcast.imageUrl);

    const speaker: CandidateData = {
      kind: "speaker-default",
      data: { speaker: PAIR.guest, showsCount: null, votesTotal: null, topShows: [] } as SpeakerCardData,
    };
    const spk = applyOverridesToCandidate(speaker, {
      speakerImageUrl: "https://example.com/face.jpg",
      podcastImageUrl: "https://example.com/art.jpg",
    });
    if (spk.item.kind !== "speaker-default") throw new Error("kind changed");
    expect(spk.item.data.speaker.imageUrl).toBe("https://example.com/face.jpg");
  });

  it("never rewrites the OTHER people on a card (quotes, boards keep their own images)", () => {
    const voices: CandidateData = {
      kind: "nomination-voices",
      data: {
        ...PAIR,
        quotes: [{ text: "Do it", name: "A Fan", imageUrl: "/api/proxy?u=fan", role: "fan" }],
      } as NominationVoicesData,
    };
    const { item } = applyOverridesToCandidate(voices, { speakerImageUrl: "https://example.com/face.jpg" });
    if (item.kind !== "nomination-voices") throw new Error("kind changed");
    expect(item.data.quotes[0].imageUrl).toBe("/api/proxy?u=fan");
    expect(item.data.guest.imageUrl).toBe("https://example.com/face.jpg");
  });

  it("a blank override key means no override, and '' ctaStyle never becomes a style", () => {
    const { item } = applyOverridesToCandidate(NOMINATION, { speakerImageUrl: "   ", ctaStyle: "" });
    expect(item).toBe(NOMINATION);
  });

  it("puts the share link on the card even when there are no overrides", () => {
    const { item } = applyOverridesToCandidate(NOMINATION, null, { siteLabel: "dlogos.xyz/d/michael-on-joe-rogan-experience" });
    expect(item).not.toBe(NOMINATION);
    expect((item.data as { cta?: unknown }).cta).toEqual({ label: "", siteLabel: "dlogos.xyz/d/michael-on-joe-rogan-experience" });
  });

  it("returns the item untouched when the link is absent too", () => {
    const { item } = applyOverridesToCandidate(NOMINATION, {}, { siteLabel: null });
    expect(item).toBe(NOMINATION);
  });
});

describe("candidateAvailability", () => {
  it("answers over the tagged union exactly as availability() does per kind", () => {
    expect(candidateAvailability(NOMINATION).available).toBe(true);
    const milestone: CandidateData = { kind: "nomination-milestone", data: { ...PAIR, votes: null } };
    const a = candidateAvailability(milestone);
    expect(a.available).toBe(false);
    expect(a.reason).toBe("Vote count unknown");
  });
});
