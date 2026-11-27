// ops-runner/src/__tests__/podcastIndexWebsubRoute.test.ts
const SETTINGS = { enabled: true, detection: { enabled: true, maxChecksPerMinute: 60, batchSize: 5, websub: true } };
const confirmations: Array<{ podcastId: string; topic: string; leaseUntil: string | null }> = [];
jest.mock("@/services/appConfig", () => ({ getPodcastIndexSettings: jest.fn(async () => SETTINGS) }));
// The stored topic is "https://feed/a" for podcast "a": a verification matches only that.
jest.mock("@/services/podcastIndex", () => ({
  confirmWebsubSubscription: jest.fn(async (_db: unknown, input: { podcastId: string; topic: string; leaseUntil: string | null }) => {
    confirmations.push(input);
    return input.podcastId === "a" && input.topic === "https://feed/a";
  }),
}));
jest.mock("@/services/episodes", () => ({ detectNewEpisodes: jest.fn(async () => ({ inserted: 1, bulk: false })) }));
jest.mock("../config", () => ({ config: { websubMasterSecret: "m" } }));

import crypto from "crypto";
import express from "express";
import request from "supertest";
import { detectNewEpisodes } from "@/services/episodes";
import websubRoutes from "../http/routes/websub";
import { websubCallbackToken, websubSecretFor } from "../podcastIndex/feeds/websub";

const app = () => express().use(express.json()).use(websubRoutes);
const TOKEN = websubCallbackToken("m", "a");
const verify = (path: string, lease?: string) =>
  request(app())
    .get(path)
    .query({ "hub.mode": "subscribe", "hub.topic": "https://feed/a", "hub.challenge": "xyz", ...(lease ? { "hub.lease_seconds": lease } : {}) });

beforeEach(() => {
  confirmations.length = 0;
  (detectNewEpisodes as jest.Mock).mockClear();
});

describe("websub callback routes", () => {
  it("echoes the challenge for our own topic only", async () => {
    const ok = await verify(`/webhooks/websub/a/${TOKEN}`, "100");
    expect(ok.status).toBe(200);
    expect(ok.text).toBe("xyz");
    const bad = await request(app())
      .get(`/webhooks/websub/a/${TOKEN}`)
      .query({ "hub.mode": "subscribe", "hub.topic": "https://other", "hub.challenge": "xyz" });
    expect(bad.status).toBe(404);
  });

  it("refuses a confirmation without our per-podcast callback token (final review I1)", async () => {
    expect((await verify("/webhooks/websub/a/not-the-token", "100")).status).toBe(404);
    expect((await verify("/webhooks/websub/a", "100")).status).toBe(404);
    expect(confirmations).toEqual([]);
  });

  it("records the granted lease, and none when the hub grants none", async () => {
    await verify(`/webhooks/websub/a/${TOKEN}`, "100");
    await verify(`/webhooks/websub/a/${TOKEN}`);
    const [granted, none] = confirmations;
    expect(Math.abs(Date.parse(granted.leaseUntil!) - (Date.now() + 100_000))).toBeLessThan(5_000);
    expect(none.leaseUntil).toBeNull();
    expect(granted).toMatchObject({ podcastId: "a", topic: "https://feed/a" });
  });

  it("survives an absurd lease and caps what it stores at 30 days (final review C2)", async () => {
    const res = await verify(`/webhooks/websub/a/${TOKEN}`, "1e400");
    expect(res.status).toBe(200);
    const huge = await verify(`/webhooks/websub/a/${TOKEN}`, "99999999999999");
    expect(huge.status).toBe(200);
    for (const c of confirmations) {
      if (c.leaseUntil) expect(Date.parse(c.leaseUntil) - Date.now()).toBeLessThanOrEqual(30 * 86_400_000 + 5_000);
    }
  });

  it("ingests a correctly signed push and ignores a bad one, answering 202 both times", async () => {
    const body = "<rss><channel></channel></rss>";
    const secret = websubSecretFor("m", "a");
    const good = `sha1=${crypto.createHmac("sha1", secret).update(body).digest("hex")}`;
    const path = `/webhooks/websub/a/${TOKEN}`;
    const r1 = await request(app()).post(path).set("Content-Type", "application/rss+xml").set("X-Hub-Signature", good).send(body);
    const r2 = await request(app()).post(path).set("Content-Type", "application/rss+xml").set("X-Hub-Signature", "sha1=00").send(body);
    await new Promise((r) => setTimeout(r, 20));
    expect([r1.status, r2.status]).toEqual([202, 202]);
    expect(detectNewEpisodes).toHaveBeenCalledTimes(1);
    expect(detectNewEpisodes).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ podcastId: "a", xml: body }));
  });
});
