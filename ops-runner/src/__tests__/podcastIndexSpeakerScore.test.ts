// ops-runner/src/__tests__/podcastIndexSpeakerScore.test.ts
import { decide, scoreProfile, topCandidates, type ScoreContext, type ScoredProfile } from "../podcastIndex/speakers/score";
import { prof } from "./helpers/speakerProfiles";

const ctx = (over: Partial<ScoreContext> = {}): ScoreContext => ({
  nameNorm: "dan mcclellan",
  spokenNorm: "dan mcclellan",
  fullName: true,
  descriptor: "",
  credited: false,
  showCategories: [],
  hostIds: new Set(),
  nomineeIds: new Set(),
  priorIds: new Set(),
  identifiedIds: new Set(),
  noteHandleIds: new Set(),
  noteLinkIds: new Set(),
  showAliasIds: new Set(),
  globalAliasIds: new Set(),
  publicExactCount: 1,
  ...over,
});
const dan = prof("p-dan", "Dan", "McClellan");
const fanDan = prof("p-fan", "Dan", "McClellan", { profile_type: "user", node_type: "fan" });
const dimon = prof("p-dimon", "Jamie", "Dimon");
const vernon = prof("p-vernon", "Jamie", "Vernon", { profile_type: "user", node_type: "fan" });

describe("scoreProfile", () => {
  it("a credited, unique public figure clears the bar by exact name", () => {
    const s = scoreProfile(dan, ctx({ credited: true }));
    expect(s.score).toBe(0.85);
    expect(s.method).toBe("exact_name");
    expect([...s.features].sort()).toEqual(["credited", "exactName", "publicFigure", "uniqueName"]);
  });

  it("HARD RULE single-token: a first name never resolves without a show alias, even to a nominee", () => {
    // The show notes even carry his handle and link; only "Jamie" was said, so nothing links.
    const s = scoreProfile(
      dimon,
      ctx({ nameNorm: "jamie dimon", spokenNorm: "jamie", fullName: false, nomineeIds: new Set(["p-dimon"]), noteHandleIds: new Set(["p-dimon"]), noteLinkIds: new Set(["p-dimon"]) }),
    );
    expect(s.score).toBe(0);
  });

  it("a first name resolves through a show-scoped alias", () => {
    const s = scoreProfile(vernon, ctx({ nameNorm: "jamie", spokenNorm: "jamie", fullName: false, showAliasIds: new Set(["p-vernon"]), priorIds: new Set(["p-vernon"]) }));
    expect(s.score).toBe(0.85);
    expect(s.method).toBe("show_alias");
  });

  it("HARD RULE fan: a signed-up fan is never matched on name alone", () => {
    expect(scoreProfile(fanDan, ctx({ credited: true, publicExactCount: 0 })).score).toBe(0);
  });

  it("a fan named by a show-note handle can link", () => {
    const s = scoreProfile(fanDan, ctx({ noteHandleIds: new Set(["p-fan"]) }));
    expect(s.score).toBe(0.95);
    expect(s.method).toBe("x_handle");
  });

  it("a show-note handle counts only for a profile with that surname", () => {
    expect(scoreProfile(prof("p-bob", "Bob", "Roe"), ctx({ noteHandleIds: new Set(["p-bob"]) })).score).toBe(0);
  });

  it("a host on their own show is a strong name match", () => {
    const s = scoreProfile(prof("p-joe", "Joe", "Rogan"), ctx({ nameNorm: "joe rogan", spokenNorm: "joe rogan", hostIds: new Set(["p-joe"]) }));
    expect(s.method).toBe("host_registry");
    expect(s.score).toBe(0.95);
  });

  it("two public figures with one name lose the unique-name weight", () => {
    expect(scoreProfile(dan, ctx({ credited: true, publicExactCount: 2 })).score).toBe(0.7);
  });

  it("a profile the web search identified for this show links as web_search", () => {
    const s = scoreProfile(dan, ctx({ identifiedIds: new Set(["p-dan"]), publicExactCount: 0 }));
    expect(s.score).toBe(0.85);
    expect(s.method).toBe("web_search");
  });

  it("never exceeds 1", () => {
    const all = new Set(["p-dan"]);
    expect(scoreProfile(dan, ctx({ credited: true, noteHandleIds: all, hostIds: all, nomineeIds: all })).score).toBe(1);
  });
});

const sp = (id: string, score: number): ScoredProfile => ({ profile: prof(id, "A", "B"), score, method: "exact_name", features: ["exactName"] });

describe("decide", () => {
  it("links the leader when it clears the bar by the margin", () => {
    expect(decide([sp("b", 0.7), sp("a", 0.9)], 0.85, 0.15)).toMatchObject({ kind: "link", top: { profile: { id: "a" } } });
  });
  it("HARD RULE threshold: below the threshold nothing links", () => {
    expect(decide([sp("a", 0.84)], 0.85, 0.15).kind).toBe("none");
  });
  it("HARD RULE margin: too close to the runner-up goes to a tiebreak", () => {
    expect(decide([sp("a", 0.95), sp("b", 0.81)], 0.85, 0.15).kind).toBe("tiebreak");
  });
  it("a lead of exactly the margin links (no floating-point drift)", () => {
    expect(decide([sp("a", 0.95), sp("b", 0.8)], 0.85, 0.15).kind).toBe("link");
  });
  it("a zero score is not a runner-up", () => {
    expect(decide([sp("a", 0.85), sp("b", 0)], 0.85, 0.15).kind).toBe("link");
  });
});

describe("topCandidates", () => {
  it("keeps the three best non-zero scores for review", () => {
    expect(topCandidates([sp("a", 0.5), sp("b", 0), sp("c", 0.9), sp("d", 0.7), sp("e", 0.6)]).map((c) => c.profile_id)).toEqual(["c", "d", "e"]);
  });
});
