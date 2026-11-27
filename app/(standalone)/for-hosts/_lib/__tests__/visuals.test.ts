import { barsToday, barsWithDlogos, formatWhole, letterInitials, shortName, wallTiles } from "../visuals";
import { WALL_SIZE, WALL_YOU_INDEX } from "../content";
import type { WallShow } from "../types";

const show = (n: number): WallShow => ({
  id: `id-${n}`,
  name: `Show ${n}`,
  image: `/podcasters/wall/${n}-192.webp`,
  imageSmall: `/podcasters/wall/${n}-96.webp`,
});

describe("wallTiles", () => {
  it("lays out the full wall with exactly one tile for your show, in the design's seat", () => {
    const tiles = wallTiles(Array.from({ length: 200 }, (_, n) => show(n)));
    expect(tiles).toHaveLength(WALL_SIZE);
    expect(tiles.filter((t) => t.kind === "you")).toHaveLength(1);
    expect(tiles[WALL_YOU_INDEX].kind).toBe("you");
  });

  it("uses each real show once, in order, and fills a short directory with blank tiles rather than repeats", () => {
    const shows = Array.from({ length: 10 }, (_, n) => show(n));
    const tiles = wallTiles(shows);
    const used = tiles.flatMap((t) => (t.kind === "show" ? [t.show.id] : []));
    expect(used).toEqual(shows.map((s) => s.id));
    expect(tiles.filter((t) => t.kind === "blank")).toHaveLength(WALL_SIZE - 1 - shows.length);
  });

  it("passes every custom property as a string (a number is dropped on hydration)", () => {
    for (const tile of wallTiles([show(1)])) {
      if (tile.kind === "you") continue;
      expect(typeof tile.duration).toBe("string");
      expect(typeof tile.delay).toBe("string");
      expect(typeof tile.rest).toBe("string");
      expect(tile.duration).toMatch(/^\d+(\.\d+)?s$/);
      expect(tile.delay).toMatch(/^-?\d+(\.\d+)?s$/);
    }
  });

  it("is deterministic, so the server render and the client hydrate agree", () => {
    const shows = Array.from({ length: 50 }, (_, n) => show(n));
    expect(wallTiles(shows)).toEqual(wallTiles(shows));
  });

  it("keeps a minority of tiles lit for reduced motion, enough to read as a crowd", () => {
    const hot = wallTiles([]).filter((t) => t.kind !== "you" && t.hot).length;
    expect(hot).toBeGreaterThan(3);
    expect(hot).toBeLessThan(WALL_SIZE / 5);
  });
});

describe("attention bars", () => {
  it("spikes on the two release days in both charts", () => {
    for (const bars of [barsToday(), barsWithDlogos()]) {
      expect(bars).toHaveLength(28);
      expect(bars[3]).toEqual({ h: 100, tone: "release" });
      expect(bars[17]).toEqual({ h: 100, tone: "release" });
    }
  });

  it("shows more attention every day with dLogos than without", () => {
    const today = barsToday();
    barsWithDlogos().forEach((bar, i) => expect(bar.h).toBeGreaterThanOrEqual(today[i].h));
  });

  it("keeps every bar inside the chart", () => {
    for (const bar of [...barsToday(), ...barsWithDlogos()]) {
      expect(bar.h).toBeGreaterThan(0);
      expect(bar.h).toBeLessThanOrEqual(100);
    }
  });
});

describe("formatWhole", () => {
  it("prints whole numbers with en-US separators", () => {
    expect(formatWhole(2831376)).toBe("2,831,376");
    expect(formatWhole(1284.4)).toBe("1,284");
  });
});

describe("letterInitials", () => {
  it("takes the first and last words' first letters", () => {
    expect(letterInitials("Ana Reyes")).toBe("AR");
    expect(letterInitials("The Joe Rogan Experience")).toBe("TE");
    expect(letterInitials("lex")).toBe("L");
  });

  it("skips words with no letters, so emoji never become initials", () => {
    expect(letterInitials("Olivia 🌐")).toBe("O");
    expect(letterInitials("🪬 Sam Lee")).toBe("SL");
    expect(letterInitials("🪬")).toBe("?");
  });

  it("reads letters in any script", () => {
    expect(letterInitials("Émile Zola")).toBe("ÉZ");
    expect(letterInitials("不成气候 Climate")).toBe("不C");
  });
});

describe("shortName", () => {
  it("keeps the first name and the last initial, never a full surname", () => {
    expect(shortName("Mira Kaplan")).toBe("Mira K.");
    expect(shortName("María José García")).toBe("María G.");
  });

  it("leaves a single name as it is", () => {
    expect(shortName("Mira")).toBe("Mira");
  });

  it("skips words with no letters", () => {
    expect(shortName("Olivia 🌐")).toBe("Olivia");
    expect(shortName("🪬 Sam Lee")).toBe("Sam L.");
  });

  it("gives nothing for a name with no letters, so the page never prints an emoji as a name", () => {
    expect(shortName("🪬🏴‍☠️")).toBe("");
    expect(shortName("  ")).toBe("");
  });
});
