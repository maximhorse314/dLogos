import { canonicalHandle, isSourceDatabase, poolForDatabase, TEST_POOL_JACKPOTS, TEST_POOL_SIZE, type PoolLookup, type SpinPool } from "../poolForDatabase";
import type { SpinCard, SpinShow, SpinSpeaker, Verdict } from "../types";

// Production-shaped pool: 16 shows (s0..s15) and 16 people (p0..p15), one card per pair i.
const shows: SpinShow[] = Array.from({ length: 16 }, (_, i) => ({
  key: `s${i}`,
  name: `Show ${i}`,
  host: "",
  imageUrl: "",
  dlogosId: `prod-show-${i}`,
  dlogosSlug: `show-${i}-prod`,
  itunesId: 1000 + i,
}));
const speakers: SpinSpeaker[] = Array.from({ length: 16 }, (_, i) => ({
  key: `p${i}`,
  name: `Person ${i}`,
  tagline: "",
  imageUrl: "",
  dlogosSlug: `person-${i}-prod`,
  xHandle: `Person${i}`,
}));
const verdictFor = (i: number): Verdict => (i % 3 === 0 ? "jackpot" : "hilarious");
const cards: SpinCard[] = Array.from({ length: 16 }, (_, i) => ({
  speakerKey: `p${i}`,
  showKey: `s${i}`,
  verdict: verdictFor(i),
  headline: "H.",
  line: "One sentence.",
  sources: [],
  existing: verdictFor(i) === "jackpot" ? { votes: 100 + i, href: `/podcasts/show-${i}-prod/guests/person-${i}-prod` } : null,
}));
const pool: SpinPool = { speakers, shows, cards };

const production: PoolLookup = {
  presentShowIds: new Set(shows.map((s) => s.dlogosId as string)),
  showsByItunes: new Map(),
  presentSpeakerSlugs: new Set(speakers.map((s) => s.dlogosSlug as string)),
  speakersByHandle: new Map(),
  profileIds: new Map(),
};

// Staging-shaped database: none of production's ids or slugs, the same shows under the same iTunes
// ids and the same people under the same X handles, except show 11 and person 10, which it never imported.
const staging: PoolLookup = {
  presentShowIds: new Set(),
  showsByItunes: new Map(
    shows.filter((s) => s.key !== "s11").map((s) => [s.itunesId as number, { id: (s.dlogosId as string).replace("prod", "stg"), slug: (s.dlogosSlug as string).replace("prod", "stg") }])
  ),
  presentSpeakerSlugs: new Set(),
  speakersByHandle: new Map(
    speakers.filter((s) => s.key !== "p10").map((s) => [canonicalHandle(s.xHandle as string), { slug: (s.dlogosSlug as string).replace("prod", "stg") }])
  ),
  profileIds: new Map(),
};

describe("poolForDatabase", () => {
  it("passes the pool through untouched on the database it was built from", () => {
    const out = poolForDatabase(pool, production);
    expect(out.testPool).toBe(false);
    expect(out.cards).toBe(cards);
    expect(out.shows).toBe(shows);
  });

  it("still treats production as the source when a few shows have gone missing there", () => {
    const mostly = new Set(shows.slice(0, 9).map((s) => s.dlogosId as string));
    expect(isSourceDatabase(pool, mostly)).toBe(true);
    expect(isSourceDatabase(pool, new Set(shows.slice(0, 7).map((s) => s.dlogosId as string)))).toBe(false);
  });

  it("on another database, re-points shows by iTunes id and people by X handle", () => {
    const out = poolForDatabase(pool, staging);
    expect(out.testPool).toBe(true);
    const show0 = out.shows.find((s) => s.key === "s0");
    expect(show0).toMatchObject({ dlogosId: "stg-show-0", dlogosSlug: "show-0-stg", name: "Show 0" });
    expect(out.speakers.find((s) => s.key === "p0")?.dlogosSlug).toBe("person-0-stg");
  });

  it("keeps only pairings whose person AND show both exist there", () => {
    const out = poolForDatabase(pool, staging);
    const keys = out.cards.map((c) => c.speakerKey);
    expect(keys).not.toContain("p10"); // person missing
    expect(keys).not.toContain("p11"); // show missing
  });

  it(`keeps a small test set: ${TEST_POOL_SIZE} pairings, ${TEST_POOL_JACKPOTS} of them real nominations`, () => {
    const out = poolForDatabase(pool, staging);
    expect(out.cards).toHaveLength(TEST_POOL_SIZE);
    expect(out.cards.filter((c) => c.verdict === "jackpot")).toHaveLength(TEST_POOL_JACKPOTS);
    // Only the people and shows those pairings use, so a lock can never land on a side that doesn't exist.
    expect(new Set(out.speakers.map((s) => s.key))).toEqual(new Set(out.cards.map((c) => c.speakerKey)));
    expect(new Set(out.shows.map((s) => s.key))).toEqual(new Set(out.cards.map((c) => c.showKey)));
  });

  it("re-links a real nomination to this database's nomination page", () => {
    const out = poolForDatabase(pool, staging);
    const jackpot = out.cards.find((c) => c.verdict === "jackpot" && c.speakerKey === "p3");
    expect(jackpot?.existing?.href).toBe("/podcasts/show-3-stg/guests/person-3-stg");
  });

  it("keeps the pool's own order, so every build serves the same set", () => {
    const a = poolForDatabase(pool, staging).cards.map((c) => c.speakerKey);
    const b = poolForDatabase(pool, staging).cards.map((c) => c.speakerKey);
    expect(a).toEqual(b);
    const order = a.map((k) => Number(k.slice(1)));
    expect([...order].sort((x, y) => x - y)).toEqual(order);
  });
});
