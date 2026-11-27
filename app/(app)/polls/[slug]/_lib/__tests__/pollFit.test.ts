import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import { fitMatches } from "@/app/_shared/lib/__tests__/fitInPlace";
import { CARD_DEFAULT, POLL_FIT_IDS, POLL_FIT_ROOT, cardFitVars, measuredShape, relatedDefault, relatedFitVars } from "../pollFit";

type CardPoll = Parameters<typeof measuredShape>[0];
const option = (i: number) => ({ id: `o${i}`, position: i, label: `Option ${i}`, votesCount: 0, isWinner: false, entity: null });
const poll = (question: string, options = 3, decided = false): CardPoll => ({
  question,
  options: Array.from({ length: options }, (_, i) => option(i)),
  subject: { type: "podcast", id: "p", name: "Show", image: null, href: "/podcasts/show", shape: "show" },
  status: decided ? "decided" : "open",
  outcome: decided ? "The fans chose the first option by a wide margin." : null,
});

describe("the poll page's skeleton fit", () => {
  it("measures the question's width with the card's face, and takes the fixed part from the board's shape", () => {
    const short = measuredShape(poll("Who next?"));
    const long = measuredShape(poll("Which of these past guests should the show bring back for a second long conversation?"));
    expect(long.w).toBeGreaterThan(short.w + 400);
    expect(measuredShape(poll("Who next?", 4)).a - short.a).toBe(52); // one option: 44 + an 8 px gap
  });

  it("writes only what differs from the defaults", () => {
    const four = cardFitVars(poll("Who should Joe Rogan book next?", 4));
    expect(four["--sk-pa"]).toBe(CARD_DEFAULT.a + 52);
    expect(Object.keys(four).every((k) => k === "--sk-pw" || k === "--sk-pa")).toBe(true);
  });

  it("sizes the related section: the count, each card, hidden with none", () => {
    expect(relatedFitVars([])).toEqual({ "--sk-rn": 0, "--sk-d-related": "none" });
    const two = relatedFitVars([poll("A?"), poll("B?", 2, true)]);
    expect(two["--sk-rn"]).toBe(2);
    expect(two["--sk-ra1"]).toBe(measuredShape(poll("B?", 2, true)).a);
    expect(relatedDefault(0)).not.toEqual(undefined);
  });

  it("each fit's busiest <style> stays under React's inline limit", () => {
    const busiest = poll("Q".repeat(120), 4, true);
    for (const vars of [cardFitVars(busiest), relatedFitVars([busiest, busiest, busiest])]) {
      expect(fitStyleBytes(POLL_FIT_ROOT, POLL_FIT_IDS.related, vars)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
    }
  });
});

describe("POLL_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  it.each(Object.values(POLL_FIT_IDS))("hole %s: never while its <style> waits in React's hidden block, and once revealed", (id) => {
    expect(fitMatches(POLL_FIT_ROOT, id, "inside")).toEqual({ waiting: false, inPlace: true });
  });
});
