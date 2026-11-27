import { SECTIONS } from "../sections";
import { BASE_DELAY_MS, SLOW_FACTOR, parseStreamProfile, sectionDelayMs } from "../stream";
import {
  capitalize,
  formatClock,
  formatDate,
  formatDuration,
  formatInt,
  formatUsd,
  formatUsdCompact,
  isoDuration,
  numberWord,
  plural,
  relativeMinutes,
  youtubeThumbUrl,
  youtubeWatchUrl,
} from "../format";
import { ORBIT_RINGS, orbitRiders } from "../orbit";

describe("sections", () => {
  it("lists the seven sections in page order", () => {
    expect(SECTIONS.map((s) => s.id)).toEqual(["conversations", "intelligence", "requested", "topics", "causes", "fans", "live"]);
  });
});

describe("stream profile", () => {
  it("parses ?stream= and defaults to normal", () => {
    expect(parseStreamProfile(undefined)).toBe("normal");
    expect(parseStreamProfile("slow")).toBe("slow");
    expect(parseStreamProfile(["off", "slow"])).toBe("off");
    expect(parseStreamProfile("fast")).toBe("normal");
  });

  it("lands the briefing last, scales for slow, waits for nothing when off", () => {
    const normal = SECTIONS.map((s) => sectionDelayMs(s.id, "normal"));
    expect(Math.max(...normal)).toBe(sectionDelayMs("intelligence", "normal"));
    expect(sectionDelayMs("fans", "slow")).toBe(Math.round(BASE_DELAY_MS.fans * SLOW_FACTOR));
    expect(SECTIONS.every((s) => sectionDelayMs(s.id, "off") === 0)).toBe(true);
  });
});

describe("format", () => {
  it("formats dates in UTC", () => {
    expect(formatDate("2026-09-12")).toBe("Sep 12, 2026");
    expect(formatDate("2026-01-01")).toBe("Jan 1, 2026");
  });

  it("formats durations", () => {
    expect(formatDuration(20)).toBe("1 min");
    expect(formatDuration(3000)).toBe("50 min");
    expect(formatDuration(7200)).toBe("2 h");
    expect(formatDuration(7170)).toBe("2 h");
    expect(formatDuration(8040)).toBe("2 h 14 min");
  });

  it("formats clock positions", () => {
    expect(formatClock(42)).toBe("0:42");
    expect(formatClock(845)).toBe("14:05");
    expect(formatClock(3735)).toBe("1:02:15");
  });

  it("formats money", () => {
    expect(formatUsd(999)).toBe("$999");
    expect(formatUsd(48250)).toBe("$48,250");
    expect(formatUsd(1_240_000)).toBe("$1.2M");
    expect(formatUsd(2_000_000)).toBe("$2M");
    expect(formatUsd(100_000_000)).toBe("$100M");
    expect(formatUsd(7_400_000_000)).toBe("$7.4B");
    expect(formatUsdCompact(9_999)).toBe("$9,999");
    expect(formatUsdCompact(96_300)).toBe("$96K");
    expect(formatUsdCompact(412_600)).toBe("$413K");
    expect(formatUsdCompact(1_500_000)).toBe("$1.5M");
  });

  it("formats counts, number words and relative minutes", () => {
    expect(formatInt(30560)).toBe("30,560");
    expect(numberWord(7)).toBe("seven");
    expect(numberWord(12)).toBe("12");
    expect(plural(1, "show", "shows")).toBe("1 show");
    expect(plural(1200, "show", "shows")).toBe("1,200 shows");
    expect(capitalize("ten")).toBe("Ten");
    expect(relativeMinutes(0)).toBe("just now");
    expect(relativeMinutes(4)).toBe("4 min ago");
    expect(relativeMinutes(150)).toBe("2 h ago");
    expect(relativeMinutes(4000)).toBe("2 d ago");
  });

  it("builds YouTube URLs and ISO durations", () => {
    expect(youtubeWatchUrl("abcdefghijk")).toBe("https://www.youtube.com/watch?v=abcdefghijk");
    expect(youtubeWatchUrl("abcdefghijk", 95)).toBe("https://www.youtube.com/watch?v=abcdefghijk&t=95s");
    expect(youtubeThumbUrl("abcdefghijk")).toBe("https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg");
    expect(isoDuration(4335)).toBe("PT1H12M15S");
    expect(isoDuration(60)).toBe("PT1M");
    expect(isoDuration(0)).toBe("PT0S");
  });
});

describe("orbit", () => {
  // Ten entries, nine distinct names.
  const shows = Array.from({ length: 10 }, (_, i) => ({ name: `Show ${i % 9}`, artworkUrl: `https://example.com/${i}.jpg` }));

  it("places at most eight distinct shows", () => {
    const riders = orbitRiders(shows);
    expect(riders).toHaveLength(8);
    expect(new Set(riders.map((r) => r.show.name)).size).toBe(8);
  });

  it("keeps every plate inside the plane and staggers their arrival", () => {
    const riders = orbitRiders(shows);
    for (const r of riders) {
      for (const v of [parseFloat(r.left), parseFloat(r.top)]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
      }
      expect(r.ring).toBeLessThan(ORBIT_RINGS.length);
    }
    expect(riders.every((r, i) => i === 0 || r.delayMs > riders[i - 1].delayMs)).toBe(true);
  });

  it("rides only the outer ring, evenly spaced, so no two plates ever meet as the plane turns", () => {
    for (const n of [3, 4, 8]) {
      const riders = orbitRiders(shows.slice(0, n));
      expect(riders.every((r) => r.ring === 0)).toBe(true);
      const angles = riders
        .map((r) => Math.atan2(parseFloat(r.top) - 50, parseFloat(r.left) - 50))
        .map((a) => (a + 2 * Math.PI) % (2 * Math.PI))
        .sort((a, b) => a - b);
      const gaps = angles.map((a, i) => ((i === angles.length - 1 ? angles[0] + 2 * Math.PI : angles[i + 1]) - a));
      for (const gap of gaps) expect(gap).toBeCloseTo((2 * Math.PI) / n, 2);
      for (const r of riders) expect(Math.hypot(parseFloat(r.left) - 50, parseFloat(r.top) - 50)).toBeCloseTo(ORBIT_RINGS[0] * 100, 1);
    }
  });
});
