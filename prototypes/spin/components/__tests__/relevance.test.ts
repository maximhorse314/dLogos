import { SPIN_LANES, type SpinLane } from "../../research/lanes";
import { EMPTY_TASTE, EXPLORE, affinity, learn, moreLikeThis, tasteWeigher, type Taste } from "../relevance";
import { choose, resolveLandings, seededRng, type Rng } from "../spinLogic";
import type { SpinCard, SpinLanding, SpinShow, SpinSpeaker } from "../types";

/* Six people and one show per lane, every person carded on their lane's show: 42 pairings, even odds per lane. */
const speakers: SpinSpeaker[] = [];
const shows: SpinShow[] = [];
const cards: SpinCard[] = [];
SPIN_LANES.forEach((lane) => {
  shows.push({ key: `${lane}-show`, name: `${lane} show`, host: "", imageUrl: "https://img.test/s.jpg", dlogosId: null, dlogosSlug: null, lanes: [lane], categories: [`${lane}-cat`] });
  for (let i = 0; i < 6; i++) {
    const key = `${lane}-${i}`;
    speakers.push({ key, name: key, tagline: "", imageUrl: "https://img.test/p.jpg", dlogosSlug: key, lanes: [lane], categories: [`${lane}-cat`] });
    cards.push({ speakerKey: key, showKey: `${lane}-show`, verdict: "great_pick", headline: "h.", line: "l.", sources: [], existing: null, lane });
  }
});
const landings = resolveLandings(speakers, shows, cards);
const inLane = (lane: SpinLane) => landings.filter((l) => l.card.lane === lane);

/** Share of `n` weighted picks that land in `lane`, the way the machine picks. */
function shareOf(taste: Taste, lane: SpinLane, n: number, rng: Rng): number {
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const pick = choose(landings, rng, tasteWeigher(taste, rng)) as SpinLanding;
    if (pick.card.lane === lane) hits++;
  }
  return hits / n;
}

/** A fan who backs every sports pairing and passes on everything else. */
function play(spins: number): Taste {
  let taste = EMPTY_TASTE;
  for (let i = 0; i < spins; i++) {
    const l = landings[(i * 13) % landings.length];
    taste = learn(taste, l, l.card.lane === "sports" ? "yes" : "no");
    if (l.card.lane === "sports") taste = learn(taste, l, "why");
  }
  // Make sure the session actually contained sports yeses.
  if ((taste.lanes.sports ?? 0) <= 0) throw new Error("fixture never landed on sports");
  return taste;
}

describe("learn", () => {
  it("raises a lane on a yes and lowers it on a pass, and counts every signal", () => {
    const l = inLane("comedy")[0];
    const yes = learn(EMPTY_TASTE, l, "yes");
    expect(yes.lanes.comedy).toBeGreaterThan(0);
    expect(yes.cats["comedy-cat"]).toBeGreaterThan(0);
    const no = learn(EMPTY_TASTE, l, "no");
    expect(no.lanes.comedy).toBeLessThan(0);
    expect(learn(yes, l, "why").signals).toBe(2);
  });

  it("lets old taste fade as new signals arrive", () => {
    const once = learn(EMPTY_TASTE, inLane("tech")[0], "yes");
    const later = learn(once, inLane("science")[0], "yes");
    expect(later.lanes.tech).toBeLessThan(once.lanes.tech ?? 0);
  });

  it("learns only about the side a fan holds with a lock", () => {
    const pair: SpinLanding = { ...inLane("sports")[0], show: shows.find((s) => s.key === "politics-show") as SpinShow };
    const held = learn(EMPTY_TASTE, { ...pair, card: { ...pair.card, lane: undefined } }, "lock", "show");
    expect(held.lanes.politics).toBeGreaterThan(0);
    expect(held.lanes.sports).toBeUndefined();
  });
});

describe("the taste weigher", () => {
  it("does nothing for a fan who has done nothing", () => {
    expect(affinity(EMPTY_TASTE, landings[0])).toBe(0);
    expect(tasteWeigher(EMPTY_TASTE, seededRng(1))).toBeUndefined();
  });

  it("keeps a slice of spins fully random, however strong the taste", () => {
    const taste = play(40);
    let random = 0;
    const rng = seededRng(5);
    for (let i = 0; i < 2000; i++) if (!tasteWeigher(taste, rng)) random++;
    expect(random / 2000).toBeGreaterThan(EXPLORE - 0.04);
    expect(random / 2000).toBeLessThan(EXPLORE + 0.04);
  });

  it("gets more relevant the more the fan plays, and never locks out the other lanes", () => {
    const baseline = 1 / SPIN_LANES.length;
    const early = shareOf(play(2), "sports", 1500, seededRng(11));
    const later = shareOf(play(30), "sports", 1500, seededRng(11));
    expect(early).toBeGreaterThan(baseline);
    expect(later).toBeGreaterThan(early);
    expect(later).toBeGreaterThan(0.6);
    // The explore slice alone keeps every other lane possible.
    expect(later).toBeLessThan(0.97);
  });

  it("keeps a card squarely in the lane well ahead of one merely near it, however long the fan plays", () => {
    // A politician on a sports show: near the fan's lane, not in it.
    const near: SpinLanding = { ...inLane("politics")[0], show: shows.find((s) => s.key === "sports-show") as SpinShow };
    for (const spins of [10, 60, 200]) {
      const weigh = tasteWeigher(play(spins), () => 0.99);
      if (!weigh) throw new Error("expected a weigher");
      expect(weigh(inLane("sports")[0])).toBeGreaterThan(5 * weigh(near));
    }
  });

  it("weighs every pairing with a finite, positive number", () => {
    const weigh = tasteWeigher(play(60), () => 0.99);
    if (!weigh) throw new Error("expected a weigher");
    for (const l of landings) {
      const w = weigh(l);
      expect(Number.isFinite(w)).toBe(true);
      expect(w).toBeGreaterThan(0);
    }
  });
});

describe("moreLikeThis", () => {
  const target = inLane("tech")[0];
  const second: SpinCard = { ...target.card, showKey: "business-show", lane: "business" };
  const pool = resolveLandings(speakers, shows, [...cards, second]);

  it("offers the same person on another show first, then the same lane, one pairing per person", () => {
    const out = moreLikeThis(target, pool, EMPTY_TASTE, 3);
    expect(out[0]).toMatchObject({ speaker: { key: target.speaker.key }, show: { key: "business-show" } });
    expect(out.slice(1).every((l) => l.card.lane === "tech")).toBe(true);
    expect(new Set(out.map((l) => l.speaker.key)).size).toBe(out.length);
    expect(out.map((l) => l.id)).not.toContain(target.id);
  });

  it("never suggests what the fan already voted for", () => {
    const voted = new Set(inLane("tech").map((l) => l.id));
    const out = moreLikeThis(target, pool, EMPTY_TASTE, 3, voted);
    for (const l of out) expect(voted.has(l.id)).toBe(false);
  });
});
