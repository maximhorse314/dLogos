/**
 * THE DESIGNER ROUNDS, pinned where they can be pinned without a canvas.
 *
 * These rules are the kind that decay quietly: a card is drawn once, reviewed
 * once, and nothing afterwards notices when a later change puts a tilt back,
 * lets a chip state a rank nobody read, or reseats the podium's figures. Each
 * is guarded at the level of the RULE rather than the pixels — the source is
 * read for the one call that can reintroduce a lean, the chip's copy builder is
 * exercised across the states its withhold clause names, and the podium's
 * geometry is asserted as arithmetic on the constants the draw itself uses
 * (a canvas in jsdom measures nothing, so the thing a reviewer checks by eye
 * has to be checked as numbers instead).
 */

import fs from "fs";
import path from "path";
import { templateFile, templateFileNames } from "./templateFiles";
import { plinthRankChip } from "../../shared/copy";
import { PODIUM_PLINTH_W, PODIUM_STANDS } from "../../podcast/draw-podcast-print";
import { markOuterPad, personRadiusForOuter } from "../../shared/draw-shared";

// LF-normalized: a Windows checkout (core.autocrlf) has CRLF on disk, and the
// function-body slice below ends at "\n}\n".
const readDraw = (file: string) =>
  fs.readFileSync(templateFile(file), "utf8").replace(/\r\n/g, "\n");

/** Every module that draws one of the print families. */
const PRINT_DRAWS = ["draw-print.ts", "draw-speaker-print.ts", "draw-podcast-print.ts", "draw-nomination-print.ts", "draw-pledge.ts"];

describe("nothing in the print set tilts (v5)", () => {
  /**
   * THE THEME OF THE ROUND, in the designer's own words: "everything is
   * structured straight, not tilted". Sixteen rotations came out of the
   * artwork; this is what stops the seventeenth going back in. A guard on the
   * CALL rather than on a rendered angle, because a rotation reintroduced at
   * 1 degree is invisible in a screenshot and obvious here.
   */
  it.each(PRINT_DRAWS)("%s calls no canvas rotation", (file) => {
    expect(readDraw(file)).not.toMatch(/\bctx\.rotate\s*\(/);
  });

  it("the framed-photo primitive has no angle to pass", () => {
    const src = readDraw("draw-print.ts");
    const start = src.indexOf("export function drawFramedPhoto");
    // The function body only: everything to its closing brace at column 0.
    const fn = src.slice(start, src.indexOf("\n}\n", start));
    expect(fn).not.toMatch(/rotate/);
  });
});

describe("the plinth card's rank chip states two facts or none", () => {
  /**
   * The withhold clause the v5 caption added: "the rank chip needs the speaker
   * at the top of the board and a known board count; otherwise it is dropped".
   * A chip is a CLAIM about a position in a field, so half of it is not a
   * smaller claim — it is an unverifiable one.
   */
  it("names the rank and the field when both were read", () => {
    expect(plinthRankChip({ isTopGuest: true, guestCount: 312 })).toBe("#1 of 312 guests");
  });

  it("says 'guest' rather than 'guests' on a board of one", () => {
    expect(plinthRankChip({ isTopGuest: true, guestCount: 1 })).toBe("#1 of 1 guest");
  });

  it("drops when the speaker does not lead the board", () => {
    expect(plinthRankChip({ isTopGuest: false, guestCount: 312 })).toBeNull();
  });

  it("drops when the board size was not read, even for the leader", () => {
    expect(plinthRankChip({ isTopGuest: true, guestCount: null })).toBeNull();
  });

  it("drops on a board of zero rather than claiming '#1 of 0'", () => {
    expect(plinthRankChip({ isTopGuest: true, guestCount: 0 })).toBeNull();
  });

  it("drops when the standing was never read at all", () => {
    expect(plinthRankChip(null)).toBeNull();
    expect(plinthRankChip(undefined)).toBeNull();
  });
});

describe("the podium's figures stand ON their plinths (v6)", () => {
  /**
   * THE NOTE THAT CAME BACK TWICE, and the reason this block is long.
   *
   * v5 put the figures BEHIND the plinths so the top edge occluded their bases,
   * because rings painted in front of the blocks with a soft displaced shadow
   * had read as levitating. v6 came back on the same card: the occlusion now
   * read as the figures being CUT OFF. The two notes point in opposite
   * directions, so flipping the paint order just trades one complaint for the
   * other and the next round reopens it.
   *
   * The settled grammar is neither: the figure is in front of the plinth BODY,
   * a thin front RIM is painted over the very base of its ring, and each ring
   * dips by exactly the rim's height so the arc terminates at the rim's lower
   * edge. That covers 5-6% of the circle — enough for the podium's own edge line
   * to cross the figure, far too little to read as a crop.
   *
   * Every clause of that is pinned below, because the failure mode is a later
   * "tidy-up" that keeps one half of it and drops the other.
   */
  const src = readDraw("draw-podcast-print.ts");
  const podium = src.slice(src.indexOf("export function drawPodcastPodium"));

  /** The outer radius a stand's ring actually paints at, the way the draw derives it. */
  const outerRadius = (outer: number) => {
    const r = personRadiusForOuter(outer);
    return r + markOuterPad(r);
  };

  it("carries all three stands, left to right as 2 / 1 / 3", () => {
    expect(PODIUM_STANDS.map((s) => s.rank)).toEqual([2, 1, 3]);
    expect(PODIUM_STANDS.map((s) => s.x)).toEqual([194, 470, 746]);
  });

  it("seats every ring on its rim rather than at a second hand-set number", () => {
    // THE LAW IS STRUCTURAL, and this is the line that makes it so. The centre
    // is derived from the plinth's top, the rim's height and the ring's own
    // radius, so the base lands at `top + rim` by construction: there is no
    // separate dip anyone can nudge out of step with the lip that covers it.
    expect(podium).toContain("const cy = s.top + s.rim - (r + markOuterPad(r));");
    expect(PODIUM_STANDS.every((s) => s.rim > 0)).toBe(true);
  });

  it.each(PODIUM_STANDS.map((s) => [s.rank, s] as const))(
    "rank %i: the rim hides 4-6%% of the figure, which is neither cut off nor floating",
    (_rank, s) => {
      const occluded = (s.rim / (outerRadius(s.outer) * 2)) * 100;
      expect(occluded).toBeGreaterThanOrEqual(4);
      expect(occluded).toBeLessThanOrEqual(6);
    },
  );

  it.each(PODIUM_STANDS.map((s) => [s.rank, s] as const))(
    "rank %i: the whole figure is inside the card, so nothing is clipped by an edge",
    (_rank, s) => {
      const R = outerRadius(s.outer);
      const cx = s.x + PODIUM_PLINTH_W / 2;
      const cy = s.top + s.rim - R;
      expect(cy - R).toBeGreaterThanOrEqual(0);
      expect(cx - R).toBeGreaterThanOrEqual(0);
      expect(cx + R).toBeLessThanOrEqual(1200);
    },
  );

  it.each(PODIUM_STANDS.map((s) => [s.rank, s] as const))(
    "rank %i: the rank numeral clears the dipped arc",
    (_rank, s) => {
      // Both are measured from the plinth's own top, so the numeral's box has to
      // start below where the ring's base stops.
      expect(s.numTop).toBeGreaterThan(s.rim + 2);
    },
  );

  it.each(PODIUM_STANDS.map((s) => [s.rank, s] as const))(
    "rank %i: the contact pool is narrower than the plinth and rises to meet the ring",
    (_rank, s) => {
      expect(s.contact.w).toBeLessThan(PODIUM_PLINTH_W);
      expect(s.contact.w).toBeLessThan(outerRadius(s.outer) * 2);
      // Clipped to the plinth, so a pool no taller than the rise would be
      // entirely above the top edge and never appear on the face at all.
      expect(s.contact.h).toBeGreaterThan(s.rim);
    },
  );

  it("paints body, then figure, then rim", () => {
    const body = podium.indexOf("drawPlinth(");
    const figure = podium.indexOf("drawPersonCircle");
    const rim = podium.indexOf("drawPlinthRim");
    expect(body).toBeGreaterThan(-1);
    expect(figure).toBeGreaterThan(body);
    expect(rim).toBeGreaterThan(figure);
  });

  it("centres every ring on its plinth's own axis rather than on a second number", () => {
    expect(podium).toContain("const cx = s.x + PODIUM_PLINTH_W / 2;");
  });

  it("stands the figures on a grounded shadow, not the card's floating-object one", () => {
    expect(podium).toContain("withGroundedShadow");
    expect(podium).not.toContain("withObjectShadow");
  });

  it("gives every plinth a contact pool", () => {
    expect(podium).toContain("contact: { ...s.contact, rise: s.rim }");
  });
});

describe("the pair arrow is the design system's own", () => {
  /**
   * v4 replaced every hand-drawn ">>" with `DoubleRightArrow`. The print layer
   * carries its own copy because `drawBlinker` is the PRODUCTION register's
   * chevron and eight shipped families draw it; the guard is that the print
   * families reach for the system arrow and leave the production one alone.
   */
  const src = readDraw("draw-print.ts");

  it("plots the atom's path, both ways round", () => {
    const fn = src.slice(src.indexOf("export function drawSystemArrow"));
    // `m6 17 5-5-5-5 m7 10 5-5-5-5` in the 24-box: two chevrons, x 6..18.
    expect(fn).toContain("left + 6 * s, top + 17 * s");
    expect(fn).toContain("left + 11 * s, top + 12 * s");
    expect(fn).toContain("left + 18 * s, top + 12 * s");
    // The pre-rotated down path `m7 6 5 5 5-5 m-10 7 5 5 5-5`: y 6..18.
    expect(fn).toContain("left + 7 * s, top + 6 * s");
    expect(fn).toContain("left + 12 * s, top + 11 * s");
    expect(fn).toContain("left + 12 * s, top + 18 * s");
  });

  it("keeps the atom's 1.5 stroke with round caps and joins", () => {
    const fn = src.slice(src.indexOf("export function drawSystemArrow"));
    expect(fn).toContain("ctx.lineWidth = 1.5 * s");
    expect(fn).toContain("ctx.lineCap = \"round\"");
    expect(fn).toContain("ctx.lineJoin = \"round\"");
  });

  it("uses the atom's four-stop gold ramp, ending in white", () => {
    const stops = src.slice(src.indexOf("SYSTEM_ARROW_STOPS"), src.indexOf("export function drawSystemArrow"));
    expect(stops).toContain("#947845");
    expect(stops).toContain("#ffcc5f");
    expect(stops).toContain("#e0c995");
    expect(stops).toContain("#ffffff");
  });

  it.each(["draw-nomination-print.ts", "draw-pledge.ts"])("%s reaches for it rather than the production chevron", (file) => {
    const draw = readDraw(file);
    expect(draw).toContain("drawSystemArrow");
    expect(draw).not.toMatch(/\bdrawBlinker\s*\(/);
  });
});

describe("the personal backer card is the shipped one, restacked", () => {
  /**
   * Card 20 moved to a vertical axis. It is delegated to `drawBackerCard`,
   * which the rally deck also renders, so the arrangement is an OPTION with the
   * shipped layout as its default: production keeps the horizontal pair, and
   * the candidate family opts in. Two things are pinned — that the default is
   * untouched, and that this family is the one asking for the change.
   */
  const backer = fs.readFileSync(templateFile("draw-backer-card.ts"), "utf8");
  // The boost card (the rally deck's own) is the shipped layout: it passes no options.
  const shipped = backer.slice(backer.indexOf("export function drawNominationBoost"));

  it("defaults to the shipped horizontal pair", () => {
    // The boost family passes no options at all, so it cannot drift.
    expect(shipped).not.toMatch(/pairAxis/);
    expect(backer).toContain("if (options?.pairAxis === \"vertical\")");
  });

  it("still draws one card, not two: the reviewed copy is not duplicated", () => {
    expect(backer.match(/export function drawBackerCard/g)).toHaveLength(1);
    expect(readDraw("draw-pledge.ts")).toContain("pairAxis: \"vertical\"");
  });
});

describe("no card in the set wears a gold fan hex (2026-08-26 ruling)", () => {
  /**
   * v4 gave the backer hexes the component's gold pledge variant so a card
   * could tell money from a vote by colour. The ruling reversed it: a backer is
   * a fan, the hexagon is what says so, and gold stays where money is stated in
   * type. This guards the reversal by looking for the ring override at any
   * `drawFanHex` call site in the set.
   */
  it.each(["draw-speaker-print.ts", "draw-podcast-print.ts", "draw-nomination-print.ts", "draw-pledge.ts"])(
    "%s draws fan hexes in the default teal",
    (file) => {
      expect(readDraw(file)).not.toMatch(/ringStops/);
    },
  );
});
