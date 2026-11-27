import { SPIN_LANES } from "../../research/lanes";
import { spinCards, spinShows, spinSpeakers } from "../data";
import { EMPTY_FILTER, attractLandings, isFilterActive, pickFiltered, poolForFilter, resolveLandings, seededRng, type SpinPool } from "../spinLogic";
import { laneMaps, laneTiles } from "../spinTaxonomy";
import type { SpinCard, SpinLane, SpinShow, SpinSpeaker } from "../types";

/*
 * The filter rules run on a small pool built here, so they hold whatever the
 * generated pool happens to contain. The committed pool gets its own checks
 * at the end: that everything in it can be reached by a lane.
 */
const person = (key: string, lanes: SpinLane[], followers = 1000): SpinSpeaker => ({
  key,
  name: key,
  tagline: "",
  imageUrl: `https://img.test/${key}.jpg`,
  dlogosSlug: key,
  lanes,
  followers,
});
const room = (key: string, lanes: SpinLane[]): SpinShow => ({ key, name: key, host: "", imageUrl: `https://img.test/${key}.jpg`, dlogosId: null, dlogosSlug: null, lanes });
const card = (speakerKey: string, showKey: string): SpinCard => ({ speakerKey, showKey, verdict: "great_pick", headline: "h.", line: "l.", sources: [], existing: null });

const speakers = [person("athlete-a", ["sports"], 500), person("athlete-b", ["sports"], 900), person("founder", ["tech", "business"], 2000), person("senator", ["politics"])];
const shows = [room("sports-show", ["sports"]), room("sports-comedy-show", ["sports", "comedy"]), room("tech-show", ["tech"]), room("politics-show", ["politics"])];
const everyone: SpinPool = { speakers, shows };
const lanes = laneMaps(speakers, shows);
const landings = resolveLandings(speakers, shows, [card("athlete-a", "sports-show"), card("athlete-b", "sports-comedy-show"), card("founder", "tech-show"), card("senator", "politics-show")]);
const keys = (list: Array<{ key: string }> | undefined) => (list ?? []).map((x) => x.key).sort();

describe("laneTiles", () => {
  it("offers only lanes somebody is in, in the canonical order, wearing the lane's best-known face", () => {
    const tiles = laneTiles(speakers, shows);
    expect(tiles.map((t) => t.lane)).toEqual(["sports", "comedy", "tech", "business", "politics"]);
    const sports = tiles.find((t) => t.lane === "sports");
    expect(sports).toMatchObject({ label: "Sports", people: 2, rooms: 2, coverUrl: "https://img.test/athlete-b.jpg" });
    // Nobody in the pool does comedy, so the tile wears a comedy show.
    expect(tiles.find((t) => t.lane === "comedy")).toMatchObject({ people: 0, rooms: 1, coverUrl: "https://img.test/sports-comedy-show.jpg" });
  });
});

describe("poolForFilter", () => {
  it("is nothing at all when nothing is picked", () => {
    expect(isFilterActive(EMPTY_FILTER)).toBe(false);
    expect(poolForFilter(EMPTY_FILTER, everyone, lanes)).toBeNull();
  });

  it("narrows both sides to a lane", () => {
    const pool = poolForFilter({ ...EMPTY_FILTER, categories: ["sports"] }, everyone, lanes);
    expect(keys(pool?.speakers)).toEqual(["athlete-a", "athlete-b"]);
    expect(keys(pool?.shows)).toEqual(["sports-comedy-show", "sports-show"]);
  });

  it("lets a named pick beat the lane on its own side only", () => {
    const pool = poolForFilter({ categories: ["sports"], speakers: ["founder"], shows: [] }, everyone, lanes);
    expect(keys(pool?.speakers)).toEqual(["founder"]);
    expect(keys(pool?.shows)).toEqual(["sports-comedy-show", "sports-show"]);
  });

  it("leaves a side open to everyone rather than empty", () => {
    // Nobody hosts a business show in this pool.
    const pool = poolForFilter({ ...EMPTY_FILTER, categories: ["business"] }, everyone, lanes);
    expect(keys(pool?.speakers)).toEqual(["founder"]);
    expect(pool?.shows).toHaveLength(shows.length);
  });
});

describe("pickFiltered", () => {
  it("never lands outside the fan's pool, across a long session", () => {
    const pool = poolForFilter({ ...EMPTY_FILTER, categories: ["sports", "politics"] }, everyone, lanes);
    if (!pool) throw new Error("expected a pool");
    const sp = new Set(pool.speakers.map((s) => s.key));
    const sh = new Set(pool.shows.map((s) => s.key));
    const rng = seededRng(7);
    const history: string[] = [];
    for (let i = 0; i < 60; i++) {
      const l = pickFiltered(landings, pool, history, rng);
      if (!l) throw new Error("expected a landing");
      expect(sp.has(l.speaker.key)).toBe(true);
      expect(sh.has(l.show.key)).toBe(true);
      history.push(l.id);
    }
  });

  it("plays the written cards first, then says plainly it has no card", () => {
    const pool = poolForFilter({ ...EMPTY_FILTER, categories: ["sports"] }, everyone, lanes);
    if (!pool) throw new Error("expected a pool");
    const rng = seededRng(3);
    const history: string[] = [];
    const verdicts: string[] = [];
    for (let i = 0; i < 4; i++) {
      const l = pickFiltered(landings, pool, history, rng);
      if (!l) throw new Error("expected a landing");
      history.push(l.id);
      verdicts.push(l.card.verdict);
    }
    // Two written sports cards, then the other two of the four (2 x 2) pairings, none repeated.
    expect(verdicts.slice(0, 2).every((v) => v !== "uncharted")).toBe(true);
    expect(verdicts.slice(2).every((v) => v === "uncharted")).toBe(true);
    expect(new Set(history).size).toBe(4);
  });

  it("still pulls when the pool is one person and one show", () => {
    const pool: SpinPool = { speakers: [speakers[0]], shows: [shows[2]] };
    const first = pickFiltered(landings, pool, [], seededRng(1));
    const again = pickFiltered(landings, pool, [first?.id ?? ""], seededRng(1));
    expect(first?.id).toBe(again?.id);
  });
});

describe("attractLandings", () => {
  const all = resolveLandings(spinSpeakers, spinShows, spinCards);

  it("walks the home screen through real written pairs, in an order the server and the browser agree on", () => {
    const a = attractLandings(all, null, seededRng(20260918));
    const b = attractLandings(all, null, seededRng(20260918));
    expect(a.map((l) => l.id)).toEqual(b.map((l) => l.id));
    expect(a.length).toBe(Math.min(40, all.length));
    expect(new Set(a.map((l) => l.id)).size).toBe(a.length);
    expect(a.every((l) => l.card.verdict !== "uncharted")).toBe(true);
    // Shuffled, not the build order.
    expect(a.map((l) => l.id)).not.toEqual(all.slice(0, a.length).map((l) => l.id));
  });

  it("stays inside the fan's pool, and falls back to the pool's own pairings when no card lives there", () => {
    const sports = poolForFilter({ ...EMPTY_FILTER, categories: ["sports"] }, everyone, lanes);
    if (!sports) throw new Error("expected a pool");
    for (const l of attractLandings(landings, sports, seededRng(1))) {
      expect(sports.speakers).toContain(l.speaker);
      expect(sports.shows).toContain(l.show);
    }
    const lonely: SpinPool = { speakers: [speakers[3]], shows: [shows[0]] };
    const only = attractLandings(landings, lonely, seededRng(1));
    expect(only).toHaveLength(1);
    expect(only[0].card.verdict).toBe("uncharted");
  });
});

describe("the committed pool, by lane", () => {
  it("puts every person, every show and every card in at least one real lane", () => {
    for (const s of [...spinSpeakers, ...spinShows]) expect(s.lanes?.length ?? 0).toBeGreaterThan(0);
    for (const c of spinCards) expect(SPIN_LANES).toContain(c.lane);
  });

  it("has people in each of the seven lanes the pool is built around", () => {
    const tiles = laneTiles(spinSpeakers, spinShows);
    for (const lane of SPIN_LANES) expect(tiles.find((t) => t.lane === lane)?.people ?? 0).toBeGreaterThan(0);
  });
});
