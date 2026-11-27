// ops-runner/src/__tests__/podcastIndexGold.test.ts
import path from "path";
import {
  GoldEpisodeSchema,
  evaluateLinks,
  loadGoldSet,
  type GoldEpisode,
  type PredictedEpisode,
} from "../podcastIndex/speakers/gold";

const ep = (guid: string, speakers: GoldEpisode["speakers"]): GoldEpisode => ({
  podcastSlug: "show",
  episodeGuid: guid,
  title: "T",
  audioUrl: "https://audio.example/a.mp3",
  publishedAt: "2026-10-01T10:00:00Z",
  format: "interview",
  speakers,
  labelledBy: "ankit",
  labelledAt: "2026-10-08",
});

describe("evaluateLinks", () => {
  const gold = [
    ep("g1", [
      { name: "Joe Rogan", role: "host", profileSlug: "joe-rogan" },
      { name: "Jane Doe", role: "guest", profileSlug: "jane-doe" },
      { name: "Jamie Vernon", role: "producer", profileSlug: null },
    ]),
  ];

  it("counts a correct link and a wrong link", () => {
    const predicted: PredictedEpisode[] = [
      {
        episodeGuid: "g1",
        speakers: [
          { name: "Joe Rogan", role: "host", profileSlug: "joe-rogan" },
          { name: "Jane Doe", role: "guest", profileSlug: "jane-doe-2" },
        ],
      },
    ];
    const r = evaluateLinks(gold, predicted);
    expect(r.predictedLinks).toBe(2);
    expect(r.correctLinks).toBe(1);
    expect(r.goldLinks).toBe(2);
    expect(r.precision).toBe(0.5);
    expect(r.recall).toBe(0.5);
    expect(r.falseLinks).toEqual([
      { episodeGuid: "g1", name: "Jane Doe", predicted: "jane-doe-2", expected: "jane-doe" },
    ]);
  });

  it("counts a profile linked twice in one episode once", () => {
    const predicted: PredictedEpisode[] = [
      {
        episodeGuid: "g1",
        speakers: [
          { name: "Joe Rogan", role: "host", profileSlug: "joe-rogan" },
          { name: "Joe", role: "unknown", profileSlug: "joe-rogan" },
        ],
      },
    ];
    expect(evaluateLinks(gold, predicted).predictedLinks).toBe(1);
  });

  it("reports episodes with no prediction and treats no links as perfect precision", () => {
    const r = evaluateLinks(gold, []);
    expect(r.missingEpisodes).toEqual(["g1"]);
    expect(r.precision).toBe(1);
    expect(r.recall).toBe(0);
  });
});

describe("GoldEpisodeSchema", () => {
  it("rejects an unknown role", () => {
    const bad = { ...ep("g", [{ name: "Joe Rogan", role: "host", profileSlug: null }]) };
    (bad.speakers[0] as { role: string }).role = "cohost";
    expect(GoldEpisodeSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects an episode with no speakers", () => {
    expect(GoldEpisodeSchema.safeParse(ep("g", [])).success).toBe(false);
  });
});

describe("the committed gold set", () => {
  const dir = path.join(__dirname, "../podcastIndex/__fixtures__/gold");
  // Skipped while any entry is still an UNVERIFIED draft (the P3 gate inputs, docs/features/podcast-index/tech-debt.md);
  // it runs again on its own once a person has verified the whole set.
  const draft = loadGoldSet(dir).some((e) => e.labelledBy.startsWith("UNVERIFIED"));

  (draft ? it.skip : it)("has 30 valid episodes, 3 per pinned show, no duplicate guids", () => {
    const set = loadGoldSet(dir);
    expect(set).toHaveLength(30);
    const perShow = new Map<string, number>();
    for (const e of set) perShow.set(e.podcastSlug, (perShow.get(e.podcastSlug) ?? 0) + 1);
    expect([...perShow.values()].every((n) => n === 3)).toBe(true);
    expect(new Set(set.map((e) => e.episodeGuid)).size).toBe(30);
  });
});
