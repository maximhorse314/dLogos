import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import { fitMatches } from "@/app/_shared/lib/__tests__/fitInPlace";
import { BOARD_FIT_ID, BOARD_FIT_ROOT, BOARD_REFERENCE, boardFitVars, cardParts, cardShape, type CardParts } from "../boardFit";

const card = (questionChars: number, options = 3, more: Partial<CardParts> = {}): CardParts => ({
  questionChars,
  options,
  subject: true,
  outcomeChars: 0,
  ...more,
});
/** The reference board's cards (staging, 2026-10-15). */
const REFERENCE = [card(56), card(50), card(66, 4), card(48), card(56), card(39), card(62), card(56)];
const SLOTS = 48;

describe("cardShape (cards measured on staging, 2026-10-15)", () => {
  it("is the card's height without its question, and the width its question wraps under", () => {
    // 362 px with two question lines, 336 with one; four options are 52 px taller.
    expect(cardShape(card(56))).toEqual({ w: 502, a: 310 });
    expect(cardShape(card(66, 4)).a).toBe(362);
    // 39 characters: two lines in a 359 px card, one in a 371 px card.
    expect(cardShape(card(39)).w).toBe(362);
    // 48 characters: two lines at 424 px, one at 438.
    expect(cardShape(card(48)).w).toBe(436);
  });

  it("drops the subject row and adds a decided poll's outcome", () => {
    expect(cardShape(card(56, 3, { subject: false })).a).toBe(268);
    expect(cardShape(card(56, 2, { outcomeChars: 60 })).a).toBeCloseTo(310 - 52 + 14 + 2 * 19.575, 2);
  });

  it("reads a poll's parts", () => {
    const poll = { question: "Who next?", options: [{}, {}] as never, subject: null, status: "decided" as const, outcome: "Lex" };
    expect(cardParts(poll)).toEqual({ questionChars: 9, options: 2, subject: false, outcomeChars: 3 });
    expect(cardParts({ ...poll, status: "open" }).outcomeChars).toBe(0);
  });
});

describe("boardFitVars", () => {
  it("writes nothing for the reference board", () => {
    expect(REFERENCE.map(cardShape)).toEqual(BOARD_REFERENCE);
    expect(boardFitVars(REFERENCE, SLOTS)).toEqual({});
  });

  it("sets the count and the shapes that differ from each slot's default", () => {
    expect(boardFitVars([card(56), card(30), card(66, 4)], SLOTS)).toEqual({ "--sk-n": 3, "--sk-w1": 288 });
    expect(boardFitVars([...REFERENCE, card(56), card(40, 2)], SLOTS)).toEqual({ "--sk-n": 10, "--sk-w9": 370, "--sk-a9": 258 });
  });

  it("shows the empty state for a board with no polls", () => {
    expect(boardFitVars([], SLOTS)).toEqual({ "--sk-n": 0, "--sk-d-empty": "block" });
  });

  it("stays under React's 500 B outlining threshold for the busiest board, fitting the top cards first", () => {
    const busiest = Array.from({ length: SLOTS }, (_, i) => card(20 + (i % 50), 2 + (i % 4), { subject: i % 3 > 0, outcomeChars: i % 5 === 0 ? 90 : 0 }));
    const vars = boardFitVars(busiest, SLOTS);
    expect(fitStyleBytes(BOARD_FIT_ROOT, BOARD_FIT_ID, vars)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
    expect(vars["--sk-n"]).toBe(SLOTS);
    for (let i = 0; i < 12; i++) expect(vars[`--sk-w${i}`]).toBe(cardShape(busiest[i]).w);
  });
});

describe("BOARD_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  it.each([BOARD_FIT_ID])("hole %s: never while its <style> waits in React's hidden block, and once revealed", (id) => {
    expect(fitMatches(BOARD_FIT_ROOT, id, "before")).toEqual({ waiting: false, inPlace: true });
  });
});
