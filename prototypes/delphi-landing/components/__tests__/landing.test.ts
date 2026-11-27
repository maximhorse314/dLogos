import { EPISODES, NOMINEES, SAYLOR_COMMENTS, SAYLOR_TOPICS, WALL_SHOWS } from "../data";
import {
  diverseByShow,
  GRAIN_SPREAD_MS,
  featuredEpisodes,
  formatDuration,
  grainsFor,
  hostBoard,
  initialsOf,
  uniqueWallNominees,
} from "../logic";

describe("grainsFor", () => {
  it("is deterministic, so SSR and the client render the same delays", () => {
    expect(grainsFor("important", "out")).toEqual(grainsFor("important", "out"));
  });

  it("emits one grain per code point, in order", () => {
    const grains = grainsFor("fun", "out");
    expect(grains.map((g) => g.char).join("")).toBe("fun");
    // An astral glyph is one grain, not two lone surrogates.
    const astral = grainsFor("\u{1D400}", "out");
    expect(astral).toHaveLength(1);
    expect(astral[0].char).toBe("\u{1D400}");
  });

  it("scatters the grains instead of sweeping them evenly", () => {
    const delays = grainsFor("transformative", "out").map((g) => g.delayMs);
    // A pure left-to-right sweep reads as a curtain wipe, not sand: the gaps
    // between neighbours must vary.
    const gaps = delays.slice(1).map((d, i) => d - delays[i]);
    expect(new Set(gaps).size).toBeGreaterThan(1);
  });

  it("takes the same time however long the word is", () => {
    for (const word of ["fun", "timely", "important", "transformative"]) {
      for (const dir of ["out", "in"] as const) {
        const delays = grainsFor(word, dir).map((g) => g.delayMs);
        expect(Math.min(...delays)).toBeGreaterThanOrEqual(0);
        // The component's phase timers assume this ceiling holds for every word.
        expect(Math.max(...delays)).toBeLessThanOrEqual(GRAIN_SPREAD_MS);
      }
    }
  });

  it("does not let a word mirror its own exit", () => {
    const out = grainsFor("important", "out").map((g) => g.delayMs);
    const back = grainsFor("important", "in").map((g) => g.delayMs);
    expect(back).not.toEqual(out);
  });

  it("blows grains both ways, within the -1..1 the keyframes multiply", () => {
    const drifts = grainsFor("transformative", "out").map((g) => g.drift);
    expect(Math.min(...drifts)).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...drifts)).toBeLessThanOrEqual(1);
    expect(drifts.some((d) => d < 0)).toBe(true);
    expect(drifts.some((d) => d > 0)).toBe(true);
  });
});

describe("initialsOf", () => {
  it("takes the first two word initials", () => {
    expect(initialsOf("Michael Saylor")).toBe("MS");
    expect(initialsOf("Nicki Minaj")).toBe("NM");
  });

  it("handles single-word names", () => {
    expect(initialsOf("Zuby")).toBe("Z");
  });

  it("is code-point safe for astral glyphs", () => {
    // charAt(0) on an astral character yields a lone surrogate; Array.from must not.
    expect(initialsOf("\u{1F1EA}\u{1F1F9}test Name")).not.toContain("�");
    expect(initialsOf("Abiy Ahmed")).toBe("AA");
  });
});

describe("formatDuration", () => {
  it("formats hours and minutes", () => {
    expect(formatDuration(9836)).toBe("2 h 43 min");
  });

  it("formats sub-hour durations without an hour part", () => {
    expect(formatDuration(1140)).toBe("19 min");
  });

  it("keeps a zero-minute hour honest", () => {
    expect(formatDuration(3600)).toBe("1 h 0 min");
  });
});

describe("uniqueWallNominees", () => {
  it("dedupes by handle, first entry wins, capped at the limit", () => {
    const wall = uniqueWallNominees(NOMINEES, 99);
    const handles = wall.map((n) => n.handle);
    expect(new Set(handles).size).toBe(handles.length);
    // 22 entries -> 21 unique people -> 19 after the wall exclusions
    // (low-res Vaclav, dead-avatar Nicki).
    expect(wall.length).toBe(19);
    // The wide wall needs 16 unique faces (8 columns x 2); the pool must
    // always cover it with shuffle headroom.
    expect(wall.length).toBeGreaterThanOrEqual(16);
    // AOC is nominated for two shows; the wall carries her once, first show wins.
    const aoc = wall.filter((n) => n.handle === "aoc");
    expect(aoc).toHaveLength(1);
    expect(aoc[0].showName).toBe("This Past Weekend w/ Theo Von");
  });

  it("enforces the cap even when more unique nominees exist", () => {
    expect(uniqueWallNominees(NOMINEES, 4)).toHaveLength(4);
  });

  it("keeps unusable faces off the wall but available elsewhere", () => {
    const wall = uniqueWallNominees(NOMINEES, 99);
    expect(wall.some((n) => n.handle === "vaclavsmil")).toBe(false);
    expect(wall.some((n) => n.handle === "nickiminaj")).toBe(false);
    // Still present in the data for small-format contexts.
    expect(NOMINEES.some((n) => n.handle === "vaclavsmil")).toBe(true);
  });
});

describe("featuredEpisodes", () => {
  it("selects by title prefix in the given order", () => {
    const picks = featuredEpisodes(EPISODES, ["#2533", "Adam Brown"]);
    expect(picks.map((e) => e.show)).toEqual(["The Joe Rogan Experience", "Dwarkesh Podcast"]);
  });

  it("drops prefixes that no longer match instead of crashing", () => {
    expect(featuredEpisodes(EPISODES, ["#9999"])).toEqual([]);
  });
});

describe("real-data invariants", () => {
  it("carries the 16 featured + 6 hottest nominations with usable fields", () => {
    expect(NOMINEES).toHaveLength(22);
    for (const n of NOMINEES) {
      expect(n.name.trim()).not.toBe("");
      expect(n.href.startsWith("/podcasts/")).toBe(true);
      expect(n.votes).toBeGreaterThanOrEqual(0);
      expect(n.showName.trim()).not.toBe("");
    }
  });

  it("marks exactly one avatar as dead upstream (Nicki Minaj at pull time)", () => {
    const empty = NOMINEES.filter((n) => n.imageUrl === "");
    expect(empty.map((n) => n.handle)).toEqual(["nickiminaj"]);
  });

  it("episode stamps are en-US pinned and durations positive", () => {
    expect(EPISODES).toHaveLength(8);
    for (const e of EPISODES) {
      expect(e.dateLabel).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
      expect(e.durationSec).toBeGreaterThan(0);
      expect(e.imageUrl).toMatch(/^https:\/\//);
    }
  });

  it("keeps the real Saylor questions and comments", () => {
    expect(SAYLOR_TOPICS.filter((t) => t.kind === "question").length).toBeGreaterThanOrEqual(5);
    expect(
      SAYLOR_TOPICS.some((t) => t.title === "What data would change your mind about Bitcoin?")
    ).toBe(true);
    expect(SAYLOR_COMMENTS.length).toBeGreaterThanOrEqual(3);
  });

  it("carries no em dashes into user-facing data strings", () => {
    const all = [
      ...NOMINEES.flatMap((n) => [n.name, n.showName]),
      ...SAYLOR_TOPICS.map((t) => t.title),
      ...SAYLOR_COMMENTS.map((c) => c.comment),
    ];
    // Episode titles are the shows' own copy and stay verbatim; everything
    // dLogos-authored follows the register (d7).
    for (const s of all) {
      expect(s.includes("—")).toBe(false);
    }
  });
});

describe("hostBoard", () => {
  const show = { name: "Show", slug: "show", imageUrl: "", nominations: 218, votes: 3100 };
  const rows = [
    { handle: "b", name: "B", votes: 10, showName: "Show" },
    { handle: "a", name: "A", votes: 10, showName: "Show" },
    { handle: "c", name: "C", votes: 99, showName: "Other" },
    { handle: "d", name: "D", votes: 40, showName: "Show" },
  ] as unknown as Parameters<typeof hostBoard>[0];

  it("ranks a show's requests by votes, ties broken by handle", () => {
    expect(hostBoard(rows, show, 3).rows.map((n) => n.handle)).toEqual(["d", "a", "b"]);
  });

  it("quotes the show's prod totals, never the slice it renders", () => {
    const board = hostBoard(rows, show, 1);
    expect(board.rows).toHaveLength(1);
    // Counting the rows would have the teaser say "3 open requests" for a show
    // whose plate in the hero wall says 218.
    expect(board.openNominations).toBe(218);
    expect(board.totalVotes).toBe(3100);
  });

  it("ignores other shows' nominees", () => {
    expect(hostBoard(rows, show, 3).rows.some((n) => n.handle === "c")).toBe(false);
    expect(hostBoard(rows, { ...show, name: "Nobody's show" }, 3).rows).toEqual([]);
  });

  it("agrees with the wall plate for a real show", () => {
    const jre = WALL_SHOWS.find((w) => w.name === "The Joe Rogan Experience");
    expect(jre).toBeDefined();
    const board = hostBoard(NOMINEES, jre!, 3);
    expect(board.openNominations).toBe(jre!.nominations);
    expect(board.totalVotes).toBe(jre!.votes);
    // A row can never out-vote the whole show it belongs to.
    expect(board.rows[0].votes).toBeLessThanOrEqual(board.totalVotes);
    expect(board.rows.length).toBeLessThanOrEqual(board.openNominations);
  });
});

describe("diverseByShow", () => {
  it("no show repeats before every show has appeared once", () => {
    const picks = diverseByShow(uniqueWallNominees(NOMINEES, NOMINEES.length), 16);
    const shows = picks.map((n) => n.showName);
    const distinct = new Set(shows).size;
    // The first `distinct` picks must all be different shows.
    expect(new Set(shows.slice(0, distinct)).size).toBe(distinct);
  });

  it("votes still rank within the spread: the top pick is the overall leader", () => {
    const picks = diverseByShow(uniqueWallNominees(NOMINEES, NOMINEES.length), 16);
    const leader = [...uniqueWallNominees(NOMINEES, NOMINEES.length)].sort((a, b) => b.votes - a.votes)[0];
    expect(picks[0].handle).toBe(leader.handle);
  });
});
