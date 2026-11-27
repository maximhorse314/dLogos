/**
 * The hero field's rotation is a pure function of one tick counter, so the
 * properties the field depends on are assertable without rendering or timers.
 *
 * The load-bearing one is the LAST test: the field may never show the same
 * nomination in two slots at once. That is invisible on screen for a while (you
 * have to catch two identical faces in a 16-card field) and it is exactly what a
 * naive "pick the next queued item" rotation gets wrong once the pool is only
 * slightly larger than the field.
 */
import {
  CARD_NOUNS,
  cardNoun,
  heroSlotFading,
  heroSlotIndex,
  heroSlotPrevIndex,
} from "../logic";
import { NOMINEES } from "../data";

const SLOTS = 16;

describe("cardNoun", () => {
  it("is stable for a handle, so a card keeps its wording as it rotates", () => {
    expect(cardNoun("saylor")).toBe(cardNoun("saylor"));
  });

  it("spreads the vocabulary across the real roster rather than picking one word", () => {
    // The point of the variation is that a sweep of the field reads as range.
    // Asserted against the actual nominee handles, not invented ones: a hash
    // that happened to collapse THIS roster onto one noun would satisfy a
    // synthetic test and still render sixteen identical lines.
    const used = new Set(NOMINEES.map((nominee) => cardNoun(nominee.handle)));
    expect(used.size).toBe(CARD_NOUNS.length);
  });

  it("only ever yields a noun from the list", () => {
    for (const nominee of NOMINEES) {
      expect(CARD_NOUNS).toContain(cardNoun(nominee.handle) as (typeof CARD_NOUNS)[number]);
    }
  });
});

describe("hero field rotation", () => {
  it("opens with the pool in slot order", () => {
    for (let slot = 0; slot < SLOTS; slot += 1) {
      expect(heroSlotIndex(slot, 0, 40, SLOTS)).toBe(slot);
    }
  });

  it("swaps slots in order, one per tick", () => {
    // Tick 1 has swapped slot 0 only; every later slot still holds its opener.
    expect(heroSlotIndex(0, 1, 40, SLOTS)).toBe(16);
    expect(heroSlotIndex(1, 1, 40, SLOTS)).toBe(1);
    // Tick 2 has swapped slot 1 too, and slot 0 keeps what it received.
    expect(heroSlotIndex(0, 2, 40, SLOTS)).toBe(16);
    expect(heroSlotIndex(1, 2, 40, SLOTS)).toBe(17);
  });

  it("turns the whole field over within one lap", () => {
    const opening = Array.from({ length: SLOTS }, (_, slot) =>
      heroSlotIndex(slot, 0, 40, SLOTS),
    );
    const afterLap = Array.from({ length: SLOTS }, (_, slot) =>
      heroSlotIndex(slot, SLOTS, 40, SLOTS),
    );
    afterLap.forEach((index, slot) => expect(index).not.toBe(opening[slot]));
  });

  it("recycles a card that left the field rather than stalling", () => {
    // Pool of 20 over 16 slots: only 4 fresh arrivals exist, so the 5th swap
    // must bring back the card slot 0 gave up — and it must land in a
    // DIFFERENT slot, never beside itself.
    expect(heroSlotIndex(4, 5, 20, SLOTS)).toBe(0);
    expect(heroSlotIndex(0, 5, 20, SLOTS)).toBe(16);
  });

  it("fades out the occupant it is replacing, then settles", () => {
    // Slot 0 swaps on tick 1: it is mid-fade at ticks 1 and 2, done at 3.
    expect(heroSlotFading(0, 1, SLOTS, 2)).toBe(true);
    expect(heroSlotFading(0, 2, SLOTS, 2)).toBe(true);
    expect(heroSlotFading(0, 3, SLOTS, 2)).toBe(false);
    // What it is fading FROM is its opener, not some unrelated card.
    expect(heroSlotPrevIndex(0, 1, 40, SLOTS)).toBe(0);
    expect(heroSlotPrevIndex(0, 17, 40, SLOTS)).toBe(16);
  });

  it("never leaves a slot without a card while another is arriving", () => {
    for (let ticks = 0; ticks < 60; ticks += 1) {
      for (let slot = 0; slot < SLOTS; slot += 1) {
        expect(heroSlotIndex(slot, ticks, 40, SLOTS)).toBeGreaterThanOrEqual(0);
        expect(heroSlotIndex(slot, ticks, 40, SLOTS)).toBeLessThan(40);
      }
    }
  });

  it("never shows one nomination in two slots at once, at any tick or pool size", () => {
    for (const poolLength of [17, 20, 24, 33, 40]) {
      for (let ticks = 0; ticks < 120; ticks += 1) {
        const onStage = Array.from({ length: SLOTS }, (_, slot) =>
          heroSlotIndex(slot, ticks, poolLength, SLOTS),
        );
        expect(new Set(onStage).size).toBe(SLOTS);
      }
    }
  });

  it("holds still when the pool cannot fill the field", () => {
    // Nothing off-stage to rotate in, so every slot keeps its opener forever
    // rather than swapping a card for itself.
    for (let ticks = 0; ticks < 20; ticks += 1) {
      expect(heroSlotIndex(3, ticks, SLOTS, SLOTS)).toBe(3);
    }
  });
});
