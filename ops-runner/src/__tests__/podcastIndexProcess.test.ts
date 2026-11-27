// ops-runner/src/__tests__/podcastIndexProcess.test.ts
jest.mock("@/services/appConfig", () => ({ getPodcastIndexSettings: jest.fn() }));
jest.mock("@/services/podcastIndex", () => ({ INDEX_SERVICE: "podcast-index", recordHeartbeat: jest.fn(async () => undefined), getHeartbeat: jest.fn() }));

import { getPodcastIndexSettings } from "@/services/appConfig";
import express from "express";
import request from "supertest";
import { getHeartbeat, recordHeartbeat } from "@/services/podcastIndex";
import healthRoutes from "../http/routes/health";
import { beat } from "../podcastIndex/heartbeat";
import { createSettingsReader } from "../podcastIndex/settings";
import { startIndexProcess } from "../podcastIndex/process";
import { DISABLED_PODCAST_INDEX_SETTINGS } from "@/schemas/podcast-index";

const ON = { enabled: true, detection: { enabled: true, maxChecksPerMinute: 60, batchSize: 5, websub: false } };

describe("createSettingsReader", () => {
  it("reads through the app's fail-closed reader and caches it for the TTL", async () => {
    (getPodcastIndexSettings as jest.Mock).mockResolvedValue(ON);
    let t = 0;
    const read = createSettingsReader(30_000, () => t);
    expect((await read()).enabled).toBe(true);
    t = 10_000;
    await read();
    expect(getPodcastIndexSettings).toHaveBeenCalledTimes(1);
    t = 31_000;
    await read();
    expect(getPodcastIndexSettings).toHaveBeenCalledTimes(2);
  });

  it("fails closed when the read throws", async () => {
    const read = createSettingsReader(30_000, Date.now, async () => {
      throw new Error("57014");
    });
    expect((await read()).enabled).toBe(false);
  });
});

describe("beat", () => {
  it("records the index process's heartbeat", async () => {
    await beat({ pid: 1 });
    expect(recordHeartbeat).toHaveBeenCalledWith(expect.anything(), { service: "podcast-index", info: { pid: 1 } });
  });

  it("GET /health/index reports the last beat and its age, and never fails", async () => {
    const at = new Date(Date.now() - 30_000).toISOString();
    (getHeartbeat as jest.Mock).mockResolvedValueOnce({ beatAt: at });
    const ok = await request(express().use(healthRoutes)).get("/health/index");
    expect(ok.status).toBe(200);
    expect(ok.body.data.lastBeatAt).toBe(at);
    expect(ok.body.data.ageSeconds).toBeGreaterThanOrEqual(29);
    expect(getHeartbeat).toHaveBeenCalledWith(expect.anything(), { service: "podcast-index" });
    (getHeartbeat as jest.Mock).mockRejectedValueOnce(new Error("down"));
    const down = await request(express().use(healthRoutes)).get("/health/index");
    expect(down.status).toBe(200);
    expect(down.body.data).toEqual({ lastBeatAt: null, ageSeconds: null });
  });
});

describe("startIndexProcess", () => {
  it("starts the checker and beats, and stops both", async () => {
    const stopChecker = jest.fn(async () => undefined);
    const beat = jest.fn(async () => undefined);
    const proc = startIndexProcess({
      getSettings: async () => ({ enabled: false, detection: { enabled: false, maxChecksPerMinute: 1, batchSize: 1, websub: false } }),
      startChecker: () => ({ stop: stopChecker }),
      beat,
      beatEveryMs: 10,
    });
    await new Promise((r) => setTimeout(r, 35));
    await proc.stop();
    expect(beat.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(stopChecker).toHaveBeenCalled();
  });
});

describe("startIndexProcess job runner", () => {
  it("reaps its stuck jobs at boot, starts the runner, and stops it on stop", async () => {
    const stopRunner = jest.fn(async () => undefined);
    const reapJobs = jest.fn(async () => 0);
    const proc = startIndexProcess({
      getSettings: async () => DISABLED_PODCAST_INDEX_SETTINGS,
      startChecker: () => ({ stop: async () => undefined }),
      beat: async () => undefined,
      startJobs: () => ({ stop: stopRunner }),
      reapJobs,
      beatEveryMs: 60_000,
      reapEveryMs: 60_000,
    });
    await new Promise((r) => setImmediate(r));
    expect(reapJobs).toHaveBeenCalledTimes(1);
    await proc.stop();
    expect(stopRunner).toHaveBeenCalledTimes(1);
  });
});

describe("startIndexProcess identification loop", () => {
  it("starts the identification loop and stops it on stop", async () => {
    const stopIdentify = jest.fn(async () => undefined);
    const proc = startIndexProcess({
      getSettings: async () => ({ enabled: false, detection: { enabled: false, maxChecksPerMinute: 1, batchSize: 1, websub: false } }),
      startChecker: () => ({ stop: async () => undefined }),
      beat: async () => undefined,
      startIdentify: () => ({ stop: stopIdentify }),
    });
    await proc.stop();
    expect(stopIdentify).toHaveBeenCalled();
  });
});
