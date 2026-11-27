// ops-runner/src/__tests__/podcastIndexSpeakerRepo.test.ts
// The speaker repos are thin doors to services/podcastIndex (its SQL is tested on
// PGlite: services/__tests__/pglite/podcastIndexSpeakers*.pglite.ts); here only
// the mapping, the writer's retryable failure, and the identify wiring's use of
// the app's web search and mint.
jest.mock("@/services/podcastIndex", () => ({
  claimSpeakerIdentification: jest.fn(),
  failIdentification: jest.fn(),
  findSpeakerProfilesByHandles: jest.fn(),
  findSpeakerProfilesByName: jest.fn(),
  findSpeakerProfilesBySlugs: jest.fn(),
  finishIdentification: jest.fn(),
  getIdentifyContext: jest.fn(),
  getSpeakerEpisode: jest.fn(),
  listEpisodeSpeakerRows: jest.fn(),
  listGlobalAliases: jest.fn(),
  listIdentifyGroupRows: jest.fn(),
  listIdentifyStates: jest.fn(),
  listNomineeProfiles: jest.fn(),
  listPriorSpeakerProfiles: jest.fn(),
  listShowAliases: jest.fn(),
  listShowHostProfiles: jest.fn(),
  listSpeakerProfiles: jest.fn(),
  listSpeakerSegments: jest.fn(),
  postponeIdentification: jest.fn(),
  queueIdentifications: jest.fn(),
  reapStuckIdentifications: jest.fn(),
  retryIdentification: jest.fn(),
  updateIdentifiedRow: jest.fn(),
  writeEpisodeSpeakers: jest.fn(),
  // The job and spend repos the wiring builds.
  claimEpisodeJob: jest.fn(),
  completeEpisodeJob: jest.fn(),
  failEpisodeJob: jest.fn(),
  postponeEpisodeJob: jest.fn(),
  queueIndexJob: jest.fn(),
  readEpisodeJobPayload: jest.fn(),
  reapStuckEpisodeJobs: jest.fn(),
  retryEpisodeJob: jest.fn(),
  countSpendOnDay: jest.fn(),
  recordSpend: jest.fn(),
  spentOnDayUsd: jest.fn(),
}));
jest.mock("@/services/webPeopleSearch", () => ({ searchWebPeople: jest.fn(), mintPersonFromPick: jest.fn() }));
import { AppError } from "@/lib/errors";
import * as svc from "@/services/podcastIndex";
import * as web from "@/services/webPeopleSearch";
import { JobFailure } from "../podcastIndex/jobs/failure";
import { createIdentifyRepo, type IdentifyItem } from "../podcastIndex/speakers/identifyRepo";
import type { EpisodeSpeakerPlan } from "../podcastIndex/speakers/plan";
import { createSpeakerRepo } from "../podcastIndex/speakers/repo";
import { realIdentifyDeps } from "../podcastIndex/speakers/wiring";
import { createSpeakerWriter } from "../podcastIndex/speakers/write";
import { indexSettings } from "./helpers/indexSettings";

const mocked = svc as jest.Mocked<typeof svc>;
const mockedWeb = web as jest.Mocked<typeof web>;
const input = (fn: { mock: { calls: unknown[][] } }, call = 0) => fn.mock.calls[call][1];

beforeEach(() => jest.clearAllMocks());

describe("createSpeakerRepo", () => {
  it("hands each read its subject and returns the service's rows", async () => {
    const repo = createSpeakerRepo();
    mocked.getSpeakerEpisode.mockResolvedValueOnce(null);
    expect(await repo.loadEpisode("e1")).toBeNull();
    await repo.loadSegments("e1");
    await repo.loadHosts("pod");
    await repo.loadPriorProfiles("pod", "e1");
    await repo.loadNominees("pod");
    await repo.loadShowAliases("pod");
    await repo.loadGlobalAliases(["jamie"]);
    await repo.loadIdentifyStates("pod");
    await repo.loadProfiles(["p1"]);
    await repo.findProfilesByName(["Dan McClellan"]);
    await repo.findProfilesByHandles(["danmcclellan"]);
    await repo.findProfilesBySlugs(["dan-mcclellan"]);
    await repo.loadExistingRows("e1");
    expect(input(mocked.getSpeakerEpisode)).toEqual({ episodeId: "e1" });
    expect(input(mocked.listSpeakerSegments)).toEqual({ episodeId: "e1" });
    expect(input(mocked.listShowHostProfiles)).toEqual({ podcastId: "pod" });
    expect(input(mocked.listPriorSpeakerProfiles)).toEqual({ podcastId: "pod", excludeEpisodeId: "e1" });
    expect(input(mocked.listNomineeProfiles)).toEqual({ podcastId: "pod" });
    expect(input(mocked.listShowAliases)).toEqual({ podcastId: "pod" });
    expect(input(mocked.listGlobalAliases)).toEqual({ aliasNorms: ["jamie"] });
    expect(input(mocked.listIdentifyStates)).toEqual({ podcastId: "pod" });
    expect(input(mocked.listSpeakerProfiles)).toEqual({ ids: ["p1"] });
    expect(input(mocked.findSpeakerProfilesByName)).toEqual({ names: ["Dan McClellan"] });
    expect(input(mocked.findSpeakerProfilesByHandles)).toEqual({ handles: ["danmcclellan"] });
    expect(input(mocked.findSpeakerProfilesBySlugs)).toEqual({ slugs: ["dan-mcclellan"] });
    expect(input(mocked.listEpisodeSpeakerRows)).toEqual({ episodeId: "e1" });
  });

  it("a failed read throws (the job retries), never an empty answer", async () => {
    mocked.listSpeakerSegments.mockRejectedValueOnce(new Error("connection reset"));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(createSpeakerRepo().loadSegments("e1")).rejects.toBeInstanceOf(AppError);
  });
});

const PLAN: EpisodeSpeakerPlan = {
  episodeId: "e1",
  podcastId: "pod",
  rows: [{ label: "S0", name: "Joe Rogan", name_norm: "joe rogan", role: "host", speaking_ms: 1, turns: 1, first_spoken_ms: 0, name_source: "transcript", profile_id: "p-joe", resolution: "resolved", resolution_method: "host_registry", confidence: 0.95, candidates: null, evidence: "I'm Joe Rogan", descriptor: null, identity: null }],
  speakerMap: { S0: "Joe Rogan" },
  identify: [{ podcast_id: "pod", name_norm: "bart ehrman", name: "Bart Ehrman", descriptor: null, episode_id: "e1" }],
  usage: [],
  skipped: null,
};

describe("createSpeakerWriter", () => {
  it("writes the plan in one service call and fails retryably with a code, never the driver message", async () => {
    const w = createSpeakerWriter();
    await w.writeEpisode(PLAN);
    expect(input(mocked.writeEpisodeSpeakers)).toEqual({ episodeId: "e1", rows: PLAN.rows, map: PLAN.speakerMap });
    const deadlock = Object.assign(new Error("deadlock detected on relation episode_speakers"), { code: "40P01" });
    mocked.writeEpisodeSpeakers.mockRejectedValueOnce(Object.assign(new Error("Failed query: insert ..."), { cause: deadlock }));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const err = await w.writeEpisode(PLAN).catch((e) => e);
    expect(err).toBeInstanceOf(JobFailure);
    expect(err.permanent).toBe(false);
    expect(err.message).toBe("writing the episode's speakers failed: 40P01");
  });

  it("queues the plan's names on the job's lane and skips an empty list", async () => {
    const w = createSpeakerWriter();
    await w.enqueueIdentify([], "realtime");
    expect(mocked.queueIdentifications).not.toHaveBeenCalled();
    await w.enqueueIdentify(PLAN.identify, "realtime");
    expect(input(mocked.queueIdentifications)).toEqual({ requests: PLAN.identify, lane: "realtime" });
  });
});

const ITEM: IdentifyItem = { podcast_id: "pod", name_norm: "john smith", name: "John Smith", descriptor: null, episode_id: "e1", lane: "realtime", attempts: 1 };

describe("createIdentifyRepo", () => {
  it("claims, settles and updates through the service", async () => {
    mocked.claimSpeakerIdentification.mockResolvedValueOnce(ITEM);
    mocked.updateIdentifiedRow.mockResolvedValueOnce("conflict");
    mocked.reapStuckIdentifications.mockResolvedValueOnce(2);
    const repo = createIdentifyRepo();
    const at = new Date("2026-10-15T10:02:00Z");
    expect(await repo.claim()).toEqual(ITEM);
    await repo.finish(ITEM, { outcome: "linked", profileId: "p1", identity: { a: 1 } });
    await repo.retry(ITEM, "web search cap", at);
    await repo.postpone(ITEM, at, "cap_reached");
    await repo.fail(ITEM, "gave up");
    expect(await repo.reapStuck(30)).toBe(2);
    await repo.context(ITEM);
    await repo.groupRows("pod", "john smith");
    const update = { id: "r1", profile_id: "p1", resolution: "resolved" as const, resolution_method: "web_search" as const, confidence: 0.9, identity: null };
    expect(await repo.updateRow(update)).toBe("conflict");
    expect(input(mocked.finishIdentification)).toEqual({ item: ITEM, outcome: "linked", profileId: "p1", identity: { a: 1 } });
    expect(input(mocked.retryIdentification)).toEqual({ item: ITEM, error: "web search cap", at });
    expect(input(mocked.postponeIdentification)).toEqual({ item: ITEM, at, reason: "cap_reached" });
    expect(input(mocked.failIdentification)).toEqual({ item: ITEM, error: "gave up" });
    expect(input(mocked.reapStuckIdentifications)).toEqual({ olderThanMinutes: 30 });
    expect(input(mocked.getIdentifyContext)).toEqual({ item: ITEM });
    expect(input(mocked.listIdentifyGroupRows)).toEqual({ podcastId: "pod", nameNorm: "john smith" });
    expect(input(mocked.updateIdentifiedRow)).toEqual({ update });
  });
});

describe("realIdentifyDeps", () => {
  const settings = async () => indexSettings();
  const person = { name: "John Smith", headline: "Former CIA officer", profiles: [], person_key: "k-spy" };

  it("searches the web as a trusted server caller", async () => {
    mockedWeb.searchWebPeople.mockResolvedValueOnce({ search_id: "s1", query: "john smith", provider: "gemini", people: [person], cached: false });
    const found = await realIdentifyDeps(settings).search("John Smith");
    expect(found).toEqual({ people: [person], query: "john smith", provider: "gemini", searchId: "s1" });
    expect(input(mockedWeb.searchWebPeople)).toEqual({ query: "John Smith", callerHash: null, callerTier: "external" });
  });

  it("mints the pick from the search it came from (the one way a web pick becomes a person)", async () => {
    const made = { created: true, profile: { id: "p-new", slug: "john-smith-1", first_name: "John", last_name: "Smith", x_handle: null, bio: null, image_url: null, profile_type: "reserved" as const, node_type: "kol" as const, x_follower_count: null } };
    mockedWeb.mintPersonFromPick.mockResolvedValueOnce(made);
    const deps = realIdentifyDeps(settings);
    expect(await deps.create(person, { searchId: "s1", query: "john smith", provider: "gemini" })).toEqual(made);
    expect(input(mockedWeb.mintPersonFromPick)).toEqual({ searchId: "s1", personKey: "k-spy" });
    await expect(deps.create(person, { searchId: null, query: "john smith", provider: "gemini" })).rejects.toThrow("no search");
  });
});
