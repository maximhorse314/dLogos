import { spinShows, spinSpeakers } from "@/lib/spin/data";
import { EMPTY_FILTER, type SpinPool } from "@/lib/spin/spinLogic";
import { MAX_KEYS_PER_SIDE, filterFromQuery, isSpinKey, resolveFilterKeys, searchWithFilter } from "@/lib/spin/spinUrl";
import type { SpinShow, SpinSpeaker } from "@/lib/spin/types";

const q = (search: string) => new URLSearchParams(search);

describe("filterFromQuery", () => {
  it("reads lanes, people and shows", () => {
    expect(filterFromQuery(q("?cat=tech,science&speaker=michael-saylor&show=jre,lex-fridman"))).toEqual({
      categories: ["tech", "science"],
      speakers: ["michael-saylor"],
      shows: ["jre", "lex-fridman"],
    });
  });

  it("is null when the link carries no Spin state, so the fan's saved picks stand", () => {
    expect(filterFromQuery(q(""))).toBeNull();
    expect(filterFromQuery(q("?ref=abc&utm_source=x"))).toBeNull();
  });

  it("is null when every value is junk, rather than wiping the fan's picks with nothing", () => {
    expect(filterFromQuery(q("?cat=astrology&speaker=<script>&show="))).toBeNull();
  });

  it("drops what is not a lane or a key, and keeps the rest", () => {
    expect(filterFromQuery(q("?cat=tech,astrology&speaker=Michael-Saylor,bad_key,../x&show=jre"))).toEqual({
      categories: ["tech"],
      speakers: ["michael-saylor"],
      shows: ["jre"],
    });
  });

  it("accepts repeated params as well as commas, without repeats", () => {
    expect(filterFromQuery(q("?speaker=a&speaker=b,a"))!.speakers).toEqual(["a", "b"]);
  });

  it("caps each side", () => {
    const many = Array.from({ length: MAX_KEYS_PER_SIDE + 5 }, (_, i) => `p-${i}`).join(",");
    expect(filterFromQuery(q(`?speaker=${many}`))!.speakers).toHaveLength(MAX_KEYS_PER_SIDE);
  });
});

describe("searchWithFilter", () => {
  it("writes readable params in a fixed order", () => {
    expect(searchWithFilter("", { categories: ["science", "tech"], speakers: ["michael-saylor"], shows: ["jre"] })).toBe(
      "?cat=tech,science&speaker=michael-saylor&show=jre"
    );
  });

  it("keeps the link's other params and replaces only Spin's", () => {
    expect(searchWithFilter("?ref=abc&speaker=old", { ...EMPTY_FILTER, shows: ["jre"] })).toBe("?ref=abc&show=jre");
  });

  it("is empty for no picks", () => {
    expect(searchWithFilter("?cat=tech", EMPTY_FILTER)).toBe("");
  });

  it("round-trips", () => {
    const filter = { categories: ["comedy"], speakers: ["a", "b-2"], shows: ["this-past-weekend-w-theo-von-a03c56f0"] };
    expect(filterFromQuery(q(searchWithFilter("", filter)))).toEqual(filter);
  });

  it("every key in the committed pool can ride a link", () => {
    for (const x of [...spinSpeakers, ...spinShows]) expect(isSpinKey(x.key)).toBe(true);
  });
});

describe("resolveFilterKeys", () => {
  const speaker = (key: string, dlogosSlug: string): SpinSpeaker => ({ key, name: key, tagline: "", imageUrl: "", dlogosSlug, lanes: [] });
  const show = (key: string, dlogosSlug: string): SpinShow => ({ key, name: key, host: "", imageUrl: "", dlogosId: "id", dlogosSlug, lanes: [] });
  const pool: SpinPool = { speakers: [speaker("michael-saylor", "michael-saylor-cedb7d")], shows: [show("jre", "the-joe-rogan-experience-684639a4")] };

  it("leaves pool keys alone and lists nothing missing", () => {
    const out = resolveFilterKeys({ categories: [], speakers: ["michael-saylor"], shows: ["jre"] }, pool);
    expect(out.filter.speakers).toEqual(["michael-saylor"]);
    expect(out.missing).toEqual({ speakers: [], shows: [] });
  });

  it("turns a dLogos slug into the pool's key, so authored cards still land", () => {
    const out = resolveFilterKeys({ categories: [], speakers: ["michael-saylor-cedb7d"], shows: ["the-joe-rogan-experience-684639a4"] }, pool);
    expect(out.filter).toEqual({ categories: [], speakers: ["michael-saylor"], shows: ["jre"] });
    expect(out.changed).toBe(true);
  });

  it("lists keys nobody here knows, to be looked up on dLogos", () => {
    const out = resolveFilterKeys({ categories: [], speakers: ["someone-new-1a2b3c"], shows: ["jre"] }, pool);
    expect(out.missing).toEqual({ speakers: ["someone-new-1a2b3c"], shows: [] });
    expect(out.changed).toBe(false);
  });
});
