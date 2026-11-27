/**
 * Wave 3, item 2 — PERSON NAMES ARE GOLD in both themes (Ankit's ruling,
 * reversing phase 2's light-ink call). Two halves:
 *
 *  1. the palette: the "person" tone resolves to --gold-ink per theme;
 *  2. the copy: every headline/line builder marks a person's name with the
 *     `person` tone, across every fixture and stress shape, so no card can
 *     render a person in plain ink (the image-#10 "Alexandria Ocasio-Cortez in
 *     ink" class). Show names stay violet (`show` -> accentStrong).
 */

import { paletteFor } from "../../shared/palette";
import { toneColor } from "../../shared/draw-shared";
import {
  invitationHeadline,
  journeyHeadline,
  milestoneLine,
  momentumFor,
  nominationHeadline,
  pairLine,
  questionSubject,
  speakerHeadline,
  videoLine,
  voicesAttribution,
  type CopySegment,
} from "../../shared/copy";
import { PROD_SNAPSHOT } from "../../fixtures/prodSnapshot";
import { STRESS_VARIANTS } from "../../fixtures/stressFixtures";

describe("the person tone is gold ink per theme; show stays violet", () => {
  it("light: #947845 (gold-ink, 3.88:1 on paper, AA-large at headline sizes)", () => {
    const p = paletteFor("light");
    expect(toneColor(p, "person")).toBe("#947845");
    expect(toneColor(p, "person")).toBe(p.goldInk);
    expect(toneColor(p, "show")).toBe(p.accentStrong);
  });
  it("dark: #e3bd6a (gold-ink, 10.9:1)", () => {
    const p = paletteFor("dark");
    expect(toneColor(p, "person")).toBe("#e3bd6a");
    expect(toneColor(p, "person")).toBe(p.goldInk);
    expect(toneColor(p, "show")).toBe(p.accentStrong);
  });
});

/** Every segment that carries the person's name must wear the person tone. */
export function expectPersonGold(segments: CopySegment[], personName: string): void {
  const named = segments.filter((s) => s.text.includes(personName));
  expect(named.length).toBeGreaterThan(0);
  for (const seg of named) {
    expect({ text: seg.text, tone: seg.tone }).toEqual({ text: seg.text, tone: "person" });
  }
}

describe("every builder marks the person segment, across fixtures and stress shapes", () => {
  const nominations = [PROD_SNAPSHOT.nomination, ...STRESS_VARIANTS.nomination.map((v) => v.data)];
  const speakers = [PROD_SNAPSHOT.speaker, ...STRESS_VARIANTS.speaker.map((v) => v.data)];
  const momentums = [PROD_SNAPSHOT.speakerMomentum, PROD_SNAPSHOT.saylorMomentum, ...STRESS_VARIANTS.speakerMomentum.map((v) => v.data)];

  it("nomination headline + milestone line", () => {
    for (const d of nominations) {
      expectPersonGold(nominationHeadline(d), d.guest.name);
      expectPersonGold(milestoneLine(d), d.guest.name);
    }
  });

  it("speaker headline + momentum for-line", () => {
    for (const d of speakers) expectPersonGold(speakerHeadline(d), d.speaker.name);
    for (const d of momentums) expectPersonGold(momentumFor(d), d.speaker.name);
  });

  it("the inventory families' lines (wave 3)", () => {
    const pairs = [
      PROD_SNAPSHOT.voices,
      PROD_SNAPSHOT.question,
      PROD_SNAPSHOT.catalyst,
      PROD_SNAPSHOT.invitation,
      ...STRESS_VARIANTS.invitation.map((v) => v.data),
      ...STRESS_VARIANTS.journey.map((v) => v.data),
      ...STRESS_VARIANTS.confirmed.map((v) => v.data),
      ...STRESS_VARIANTS.video.map((v) => v.data),
    ];
    for (const d of pairs) {
      expectPersonGold(voicesAttribution(d), d.guest.name);
      expectPersonGold(questionSubject(d), d.guest.name);
      expectPersonGold(pairLine(d), d.guest.name);
      expectPersonGold(invitationHeadline(d), d.guest.name);
      expectPersonGold(videoLine(d), d.guest.name);
      expectPersonGold(journeyHeadline(d), d.guest.name);
    }
  });
});
