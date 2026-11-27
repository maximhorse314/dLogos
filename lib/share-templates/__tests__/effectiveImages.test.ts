import {
  resolveEffectiveShareImages,
  stripBlankOverrides,
  type ShareOverrides,
  SHARE_OVERRIDE_KEYS,
  type RawShareImages,
} from "@/lib/share-templates/effectiveImages";

/**
 * THE one place `override ?? raw` is decided (spec §5). It exists because every
 * generation caller hands `ensureShareImages` RAW image URLs, so without a
 * single resolver inside that chokepoint the next voter's regeneration would
 * silently undo a persisted override.
 */
describe("resolveEffectiveShareImages", () => {
  const raw = { guestImageUrl: "g.jpg", podcastImageUrl: "p.jpg" };

  it("override wins, blank ignored, raw kept otherwise", () => {
    expect(resolveEffectiveShareImages(raw, { speakerImageUrl: "o.jpg" })).toEqual({
      guestImageUrl: "o.jpg",
      podcastImageUrl: "p.jpg",
    });
    expect(resolveEffectiveShareImages(raw, { speakerImageUrl: " " })).toEqual(raw);
    expect(resolveEffectiveShareImages(raw, null)).toBe(raw);
    expect(resolveEffectiveShareImages(raw, { podcastImageUrl: "q.jpg" }).podcastImageUrl).toBe("q.jpg");
  });

  it("names exactly the persisted keys", () => {
    expect(SHARE_OVERRIDE_KEYS).toEqual([
      "speakerImageUrl",
      "podcastImageUrl",
      "backgroundUrl",
      "sponsorLogoUrl",
      "ctaLabel",
      "ctaStyle",
      // RESTATED: alignment is a persisted CTA override now, same shape as the
      // other two (blank clears, absent means the family decides).
      "ctaAlign",
      // RESTATED: which stored variant is this page's actual og:image (a tone
      // or custom-slot code). Not an image field — resolveEffectiveShareImages
      // deliberately never forwards it (see the test below).
      "seoDefaultVariant",
    ]);
  });

  /**
   * RESTATED for the admin-hub sweep (Task 1): the CTA keys now REACH generation
   * through the resolved opts — the mappers in `candidates/fromGenerateOpts.ts`
   * turn them into the card's `cta`. So a CTA-only bag applies (a new object
   * carrying the CTA fields), but it must never SUBSTITUTE into an image slot:
   * the images come back untouched, the CTA rides as its own fields.
   */
  it("carries a CTA-only override as its own fields and leaves every image slot alone", () => {
    const out = resolveEffectiveShareImages(raw, { ctaLabel: "Vote now", ctaStyle: "gold" });
    expect(out.ctaLabel).toBe("Vote now");
    expect(out.ctaStyle).toBe("gold");
    expect(out.guestImageUrl).toBe(raw.guestImageUrl);
    expect(out.podcastImageUrl).toBe(raw.podcastImageUrl);
    // No image slot appears out of nowhere either (the raw set had neither).
    expect("backgroundUrl" in out ? (out as RawShareImages).backgroundUrl : undefined).toBeUndefined();
    expect("sponsorLogoUrl" in out ? (out as RawShareImages).sponsorLogoUrl : undefined).toBeUndefined();
    // A cleared style ("") and a blank label are NO override: identity preserved.
    expect(resolveEffectiveShareImages(raw, { ctaLabel: "  ", ctaStyle: "" })).toBe(raw);
  });

  /**
   * A COMPILE-TIME guard, not a runtime one. `@ts-expect-error` fails `tsc` if the
   * line ever starts compiling, so widening `ctaStyle` back to `string` breaks the
   * build rather than shipping a style the canvas would draw as nothing. The zod
   * schema stays the authority at the boundary; this is the same rule one layer up.
   */
  it("refuses a style outside the five at the type level", () => {
    // @ts-expect-error -- "outline" is not one of the five styles the renderer draws
    const bad: ShareOverrides = { ctaStyle: "outline" };
    expect(bad.ctaStyle).toBe("outline"); // it is still a plain string at runtime
    const ok: ShareOverrides = { ctaStyle: "goldOutline" };
    expect(ok.ctaStyle).toBe("goldOutline");
  });

  it("strips a blank CTA label and a cleared style, and keeps a real pair", () => {
    expect(stripBlankOverrides({ ctaLabel: "   ", ctaStyle: "" })).toEqual({});
    expect(stripBlankOverrides({ ctaLabel: " Vote now ", ctaStyle: "gold" })).toEqual({
      ctaLabel: "Vote now",
      ctaStyle: "gold",
    });
  });

  it("returns the same object (no churn) when the override object carries nothing usable", () => {
    expect(resolveEffectiveShareImages(raw, {})).toBe(raw);
    expect(resolveEffectiveShareImages(raw, { speakerImageUrl: "", podcastImageUrl: "   " })).toBe(raw);
    expect(resolveEffectiveShareImages(raw, undefined)).toBe(raw);
  });

  it("carries background and sponsor overrides through and trims them", () => {
    const out = resolveEffectiveShareImages(
      { ...raw, backgroundUrl: "b.jpg", sponsorLogoUrl: "s.jpg" },
      { backgroundUrl: " nb.jpg ", sponsorLogoUrl: "ns.jpg" }
    );
    expect(out.backgroundUrl).toBe("nb.jpg");
    expect(out.sponsorLogoUrl).toBe("ns.jpg");
    // Keys the override did not name are untouched.
    expect(out.guestImageUrl).toBe("g.jpg");
  });

  it("preserves fields the resolver knows nothing about", () => {
    const withExtra = { ...raw, podcastSlug: "the-show", voteCount: 12 };
    const out = resolveEffectiveShareImages(withExtra, { speakerImageUrl: "o.jpg" });
    expect(out.podcastSlug).toBe("the-show");
    expect(out.voteCount).toBe(12);
  });
});

/**
 * ONE blank-stripper, shared by the admin route and the hub's Apply button. Two
 * copies of "what counts as blank" is a preview that shows something the save did
 * not store.
 */
describe("stripBlankOverrides", () => {
  it("drops blank and whitespace-only values and trims the survivors", () => {
    expect(stripBlankOverrides({ speakerImageUrl: " https://a/b.jpg ", podcastImageUrl: "  ", backgroundUrl: "" })).toEqual({
      speakerImageUrl: "https://a/b.jpg",
    });
  });

  it("returns an empty object when nothing survives — the caller deletes the key", () => {
    expect(stripBlankOverrides({ speakerImageUrl: "", podcastImageUrl: "   " })).toEqual({});
  });
});
