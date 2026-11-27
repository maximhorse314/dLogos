// ops-runner/src/__tests__/podcastIndexSpeakerIdentify.test.ts
import type { CachedWebPerson } from "@/services/webPeopleSearch";
import { pickPerson, renderPeople, sameNamePeople, verifyPick } from "../podcastIndex/speakers/identify";
import type { IdentifyGroupRow, IdentifyItem, IdentifyRepo, IdentifyRowUpdate } from "../podcastIndex/speakers/identifyRepo";
import { runIdentifyItem, startIdentifyLoop, type IdentifyDeps } from "../podcastIndex/speakers/identifyLoop";
import type { Generate } from "../podcastIndex/speakers/llm";
import { indexSettings, speakerSettings } from "./helpers/indexSettings";
import { prof } from "./helpers/speakerProfiles";

const person = (key: string, name: string, headline: string): CachedWebPerson => ({ name, headline, profiles: [], person_key: key });
const ACTOR = person("k-actor", "John Smith", "Actor in the film Example");
const SPY = person("k-spy", "John Smith", "Former CIA officer and author of a book on Iran");
const JOHNNY = person("k-johnny", "Johnny Smith", "Musician");
const NOW = new Date("2026-10-15T10:00:00Z");
const usage = { provider: "claude", model: "m", tokensIn: 100, tokensOut: 10 };
const ITEM: IdentifyItem = { podcast_id: "pod", name_norm: "john smith", name: "John Smith", descriptor: "former CIA officer", episode_id: "e1", lane: "realtime", attempts: 1 };
const ROWS: IdentifyGroupRow[] = [{ id: "r1", episode_id: "e1", name: "John Smith", name_source: "title", descriptor: "former CIA officer" }];

describe("picking a person", () => {
  it("keeps only results with the exact folded name", () => {
    expect(sameNamePeople([ACTOR, SPY, JOHNNY], "john smith")).toEqual([ACTOR, SPY]);
  });

  it("renders people with keys the pick refers to", () => {
    expect(renderPeople([ACTOR, SPY])).toBe("p1: John Smith: Actor in the film Example\np2: John Smith: Former CIA officer and author of a book on Iran");
  });

  it("accepts a pick only when its phrase is in that person's headline", () => {
    expect(verifyPick({ key: "p2", phrase: "former CIA officer" }, [ACTOR, SPY])).toBe(SPY);
    expect(verifyPick({ key: "p2", phrase: "Actor in the film" }, [ACTOR, SPY])).toBeNull();
    expect(verifyPick({ key: "p9", phrase: "former CIA officer" }, [ACTOR, SPY])).toBeNull();
    expect(verifyPick({ key: null, phrase: "" }, [ACTOR, SPY])).toBeNull();
    expect(verifyPick({ key: "p2", phrase: "CIA" }, [ACTOR, SPY])).toBeNull();
  });

  it("makes no LLM call when nobody has the name", async () => {
    const generate = jest.fn();
    expect(await pickPerson(generate as unknown as Generate, { name: "John Smith", descriptor: "", showName: "S", episodeTitle: "E", people: [] })).toEqual({ person: null, usage: null });
    expect(generate).not.toHaveBeenCalled();
  });
});

function repo(over: Partial<IdentifyRepo> = {}): IdentifyRepo & { updates: IdentifyRowUpdate[] } {
  const updates: IdentifyRowUpdate[] = [];
  return {
    updates,
    claim: jest.fn(async () => null),
    finish: jest.fn(async () => undefined),
    retry: jest.fn(async () => undefined),
    postpone: jest.fn(async () => undefined),
    fail: jest.fn(async () => undefined),
    reapStuck: jest.fn(async () => 0),
    context: jest.fn(async () => ({ showName: "The Show", episodeTitle: "#12 - John Smith" })),
    groupRows: jest.fn(async () => ROWS),
    updateRow: jest.fn(async (u: IdentifyRowUpdate) => {
      updates.push(u);
      return "ok" as const;
    }),
    ...over,
  };
}
const pickReply = (key: string | null, phrase: string) => jest.fn(async () => ({ data: { key, phrase }, usage })) as unknown as Generate;
function deps(over: Partial<IdentifyDeps> = {}, creation = { enabled: true }): IdentifyDeps {
  return {
    repo: repo(),
    getSettings: async () => ({ ...indexSettings(), speakers: speakerSettings({ creation: { ...speakerSettings().creation, ...creation } }) }),
    search: jest.fn(async () => ({ people: [ACTOR, SPY, JOHNNY], query: "john smith", provider: "anthropic", searchId: "s1" })),
    generate: pickReply("p2", "Former CIA officer"),
    create: jest.fn(async () => ({ created: true, profile: prof("p-new", "John", "Smith") })),
    spend: { record: jest.fn(async () => undefined), countToday: jest.fn(async () => 0) },
    now: () => NOW,
    ...over,
  };
}

describe("runIdentifyItem", () => {
  it("picks the namesake the episode describes, creates the profile and links the waiting rows", async () => {
    const d = deps();
    await runIdentifyItem(d, ITEM);
    const gen = d.generate as unknown as jest.Mock;
    expect((gen.mock.calls[0] as unknown as [{ variables: Record<string, string> }])[0].variables.people).not.toContain("Johnny");
    expect(d.create).toHaveBeenCalledWith(SPY, { searchId: "s1", query: "john smith", provider: "anthropic" });
    const r = d.repo as ReturnType<typeof repo>;
    expect(r.updates).toEqual([expect.objectContaining({ id: "r1", profile_id: "p-new", resolution: "resolved", resolution_method: "web_search" })]);
    expect(r.finish).toHaveBeenCalledWith(ITEM, expect.objectContaining({ outcome: "linked", profileId: "p-new" }));
    expect(d.spend.record).toHaveBeenCalledWith(expect.objectContaining({ vendor: "web_search", operation: "identify", unit: "searches", cost_usd: 0.03, lane: "realtime" }));
  });

  it("a phrase that is not in the headline means not_found, and nothing is created", async () => {
    const d = deps({ generate: pickReply("p2", "Actor in the film") });
    await runIdentifyItem(d, ITEM);
    expect(d.create).not.toHaveBeenCalled();
    expect((d.repo as ReturnType<typeof repo>).updates).toEqual([expect.objectContaining({ id: "r1", resolution: "not_found", profile_id: null })]);
    expect(d.repo.finish).toHaveBeenCalledWith(ITEM, { outcome: "not_found", profileId: null, identity: null });
  });

  it("existing profiles with the exact name send the rows to review, never a blind link", async () => {
    const d = deps({ create: jest.fn(async () => ({ created: false, profile: null, existing_candidates: [prof("p-a", "John", "Smith"), prof("p-b", "John", "Smith")] })) });
    await runIdentifyItem(d, ITEM);
    const [u] = (d.repo as ReturnType<typeof repo>).updates;
    expect(u).toMatchObject({ resolution: "needs_review", profile_id: null });
    expect((u.identity as { existing_profile_ids: string[] }).existing_profile_ids).toEqual(["p-a", "p-b"]);
  });

  it("a found profile under another name does not clear the bar: review, not a link", async () => {
    const d = deps({ create: jest.fn(async () => ({ created: false, profile: prof("p-w", "William", "Smith") })) });
    await runIdentifyItem(d, ITEM);
    expect((d.repo as ReturnType<typeof repo>).updates[0]).toMatchObject({ resolution: "needs_review", profile_id: null });
  });

  it("a row whose episode already links that profile to another voice goes to review", async () => {
    const updateRow = jest.fn(async (u: IdentifyRowUpdate) => (u.resolution === "resolved" ? ("conflict" as const) : ("ok" as const)));
    const d = deps({ repo: repo({ updateRow }) });
    await runIdentifyItem(d, ITEM);
    expect(updateRow).toHaveBeenLastCalledWith(expect.objectContaining({ id: "r1", resolution: "needs_review" }));
  });

  it("waits while creation is off, and until midnight once the lane's cap is reached", async () => {
    const off = deps({}, { enabled: false });
    await runIdentifyItem(off, ITEM);
    expect(off.repo.postpone).toHaveBeenCalledWith(ITEM, new Date(NOW.getTime() + 3_600_000), "creation_disabled");
    const capped = deps({ spend: { record: jest.fn(), countToday: jest.fn(async () => 60) } });
    await runIdentifyItem(capped, ITEM);
    expect(capped.repo.postpone).toHaveBeenCalledWith(ITEM, new Date("2026-10-16T00:00:00Z"), "cap_reached");
    // One identification records a search row and a token row; the cap counts searches only.
    expect(capped.spend.countToday).toHaveBeenCalledWith(ITEM.lane, "identify", "searches");
    expect(capped.search).not.toHaveBeenCalled();
  });

  it("retries a failed search with backoff and gives up after the last attempt", async () => {
    const failing = jest.fn(async () => {
      throw new Error("web search cap");
    });
    const d1 = deps({ search: failing });
    await runIdentifyItem(d1, ITEM);
    expect(d1.repo.retry).toHaveBeenCalledWith(ITEM, "web search cap", new Date("2026-10-15T10:02:00Z"));
    const d3 = deps({ search: failing });
    await runIdentifyItem(d3, { ...ITEM, attempts: 3 });
    expect(d3.repo.fail).toHaveBeenCalledWith({ ...ITEM, attempts: 3 }, "web search cap");
  });
});

describe("startIdentifyLoop", () => {
  const until = async (cond: () => boolean, ms = 3000) => {
    const end = Date.now() + ms;
    while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 5));
  };

  it("claims and works items while creation is on, and reaps at start", async () => {
    const items = [ITEM, { ...ITEM, name_norm: "jane roe", name: "Jane Roe" }];
    const r = repo({ claim: jest.fn(async () => items.shift() ?? null) });
    const d = deps({ repo: r });
    const loop = startIdentifyLoop({ ...d, tickMs: 5 });
    await until(() => (r.finish as jest.Mock).mock.calls.length === 2);
    await loop.stop(100);
    expect(r.reapStuck).toHaveBeenCalledWith(30);
    expect((r.finish as jest.Mock).mock.calls.length).toBe(2);
  });

  it("does not claim while creation is off", async () => {
    const r = repo();
    const loop = startIdentifyLoop({ ...deps({ repo: r }, { enabled: false }), tickMs: 5 });
    await new Promise((res) => setTimeout(res, 30));
    await loop.stop(100);
    expect(r.claim).not.toHaveBeenCalled();
  });
});
