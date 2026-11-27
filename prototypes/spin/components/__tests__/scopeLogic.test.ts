import { buildScopedPool, makeScopedPicker, realCard, restLandings, type SpinScopeData } from "../scopeLogic";
import { seededRng } from "../spinLogic";
import type { SpinCard, SpinShow, SpinSpeaker } from "../types";

const show: SpinShow = { key: "jre", name: "The Joe Rogan Experience", host: "Joe Rogan", imageUrl: "https://x/jre.jpg", dlogosId: "p1", dlogosSlug: "jre" };
const sp = (key: string): SpinSpeaker => ({ key, name: key, tagline: "", imageUrl: `https://x/${key}.jpg`, dlogosSlug: key });
const real = (key: string, votes: number): SpinCard => ({
  speakerKey: key,
  showKey: "jre",
  verdict: "wanted",
  headline: "h",
  line: "l",
  sources: [],
  existing: { votes, href: `/podcasts/jre/guests/${key}` },
  origin: "real",
});
const researched = (key: string): SpinCard => ({ speakerKey: key, showKey: "jre", verdict: "timely", headline: "h", line: "l", sources: [], existing: null });

function podcastScope(): SpinScopeData {
  return {
    lock: "show",
    pinnedKey: "jre",
    speakers: [sp("saylor"), sp("musk"), sp("heart"), sp("greta"), sp("mrbeast")],
    shows: [show],
    cards: [real("saylor", 1049), real("musk", 40), researched("heart")],
    // "musk" is already a real nomination: offering it as new would be a lie about the pairing.
    candidates: ["greta", "musk", "mrbeast"],
    asOf: "2026-09-28T00:00:00Z",
  };
}

describe("buildScopedPool", () => {
  it("orders the tiers real, researched, uncharted, and never offers a real nomination as new", () => {
    const pool = buildScopedPool(podcastScope());
    expect(pool).not.toBeNull();
    const tiers = pool!.landings.map((l) => [l.speaker.key, pool!.tier.get(l.id)]);
    expect(tiers).toEqual([
      ["saylor", "real"],
      ["musk", "real"],
      ["heart", "researched"],
      ["greta", "uncharted"],
      ["mrbeast", "uncharted"],
    ]);
    expect(pool!.landings.every((l) => l.show.key === "jre")).toBe(true);
  });

  it("is null when the page's own side is missing from the answer", () => {
    expect(buildScopedPool({ ...podcastScope(), pinnedKey: "nope" })).toBeNull();
  });
});

describe("makeScopedPicker", () => {
  it("lands on every real nomination before anything researched, and on researched before new", () => {
    const pool = buildScopedPool(podcastScope())!;
    const pick = makeScopedPicker(pool);
    const rng = seededRng(7);
    const history: string[] = [];
    for (let i = 0; i < 5; i++) {
      const l = pick(history, rng, new Set());
      history.push(l!.id);
    }
    const tierOrder = history.map((id) => pool.tier.get(id));
    expect(tierOrder).toEqual(["real", "real", "researched", "uncharted", "uncharted"]);
  });

  it("never lands on a pairing the fan passed on while anything else is left", () => {
    const pool = buildScopedPool(podcastScope())!;
    const pick = makeScopedPicker(pool);
    const saylor = pool.landings[0].id;
    for (let seed = 1; seed < 30; seed++) {
      expect(pick([], seededRng(seed), new Set([saylor]))?.id).not.toBe(saylor);
    }
  });

  it("goes round again once everything has been seen", () => {
    const pool = buildScopedPool(podcastScope())!;
    const pick = makeScopedPicker(pool);
    const all = pool.landings.map((l) => l.id);
    expect(pick(all, seededRng(3), new Set())).not.toBeNull();
  });
});

describe("restLandings", () => {
  it("opens on the biggest real nominations", () => {
    const pool = buildScopedPool(podcastScope())!;
    expect(restLandings(pool).map((l) => l.speaker.key)).toEqual(["saylor", "musk"]);
  });
});

describe("realCard", () => {
  it("says only what the numbers say: the rank, the week, the vote the fan would cast", () => {
    const top = realCard({ speakerKey: "a", showKey: "jre", votes: 1049, votes7d: 12, href: "/x", rank: 1, lock: "show" });
    expect(top).toMatchObject({ verdict: "jackpot", headline: "The most-wanted guest on this show.", line: "12 votes this week. You'd be vote #1,050." });
    const small = realCard({ speakerKey: "a", showKey: "jre", votes: 1, votes7d: 0, href: "/x", rank: 4, lock: "show" });
    expect(small).toMatchObject({ verdict: "wanted", headline: "#4 on this show's leaderboard.", line: "You'd be vote #2." });
    const speaker = realCard({ speakerKey: "saylor", showKey: "daily", votes: 2, votes7d: 1, href: "/x", rank: 2, lock: "speaker", firstName: "Michael" });
    expect(speaker).toMatchObject({ headline: "Fans' #2 show for Michael.", line: "1 vote this week. You'd be vote #3." });
    expect(speaker.existing).toEqual({ votes: 2, href: "/x" });
  });

  it("keeps the house register: no exclamation marks, no em dashes, seven words at most", () => {
    const cards = [1, 2].flatMap((rank) =>
      (["show", "speaker"] as const).map((lock) => realCard({ speakerKey: "a", showKey: "b", votes: 60, votes7d: 3, href: "/x", rank, lock, firstName: "Michael" }))
    );
    for (const c of cards) {
      expect(`${c.headline} ${c.line}`).not.toMatch(/[!—]/);
      expect(c.headline.split(/\s+/).length).toBeLessThanOrEqual(7);
    }
  });
});
