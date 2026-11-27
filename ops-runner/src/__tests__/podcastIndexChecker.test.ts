// ops-runner/src/__tests__/podcastIndexChecker.test.ts
jest.mock("@/services/episodes", () => ({ detectNewEpisodes: jest.fn() }));
jest.mock("@/services/podcastIndex", () => ({ claimFeedChecks: jest.fn(), recordFeedCheck: jest.fn() }));

import { AppError } from "@/lib/errors";
import { detectNewEpisodes } from "@/services/episodes";
import { claimFeedChecks, recordFeedCheck } from "@/services/podcastIndex";
import { buildCheckPatch, checkFeed, realCheckerDeps, runFeedCheckOnce, type CheckerDeps } from "../podcastIndex/feeds/checker";
import type { TrackingRow } from "../podcastIndex/feeds/tracking";
import type { FeedDetection as IngestResult } from "../podcastIndex/feeds/detect";

const now = new Date("2026-10-12T00:00:00Z");
const row = (extra: Partial<TrackingRow> = {}): TrackingRow => ({
  podcast_id: "pod", tier: "realtime", feed_url: "https://feeds.megaphone.fm/x", host_family: "megaphone",
  poll_interval_s: 180, etag: null, last_modified: null, consecutive_failures: 0, websub_hub: null, websub_topic: null,
  websub_lease_until: null, ...extra,
});
const ingest = (extra: Partial<IngestResult> = {}): IngestResult => ({
  parsed: 3, inserted: 1, updated: 0, healed: 0, firstSync: false, bulk: false, hubUrl: null, selfUrl: null, insertedIds: ["e1"], enqueued: 0, ...extra,
});

describe("buildCheckPatch", () => {
  it("stamps a real new episode and schedules the next poll", () => {
    const p = buildCheckPatch(row(), { kind: "changed", finalUrl: "https://feeds.megaphone.fm/x", etag: '"e"', lastModified: null, status: 200, ingest: ingest() }, now);
    expect(p).toMatchObject({
      last_new_episode_at: now.toISOString(), last_changed_at: now.toISOString(), etag: '"e"', last_status: 200,
      consecutive_failures: 0, last_error: null, lease_until: null, next_check_at: "2026-10-12T00:03:00.000Z",
    });
  });

  it("does not stamp a bulk or first-sync insert as news", () => {
    for (const flags of [{ bulk: true }, { firstSync: true }]) {
      const p = buildCheckPatch(row(), { kind: "changed", finalUrl: row().feed_url, etag: null, lastModified: null, status: 200, ingest: ingest(flags) }, now);
      expect(p.last_new_episode_at).toBeUndefined();
    }
  });

  it("follows a redirect to a new host", () => {
    const p = buildCheckPatch(
      row({ feed_url: "https://old.example/x", host_family: "other", poll_interval_s: 300 }),
      { kind: "changed", finalUrl: "https://rss.art19.com/x", etag: null, lastModified: null, status: 200, ingest: ingest({ inserted: 0, insertedIds: [] }) },
      now,
    );
    expect(p).toMatchObject({ host_family: "art19", poll_interval_s: 60 });
  });

  it("polls the final URL after a redirect, and leaves feed_url alone otherwise (final review I2)", () => {
    const moved = buildCheckPatch(
      row({ feed_url: "https://old.example/x" }),
      { kind: "changed", finalUrl: "https://rss.art19.com/x", etag: null, lastModified: null, status: 200, ingest: ingest() },
      now,
    );
    expect(moved.feed_url).toBe("https://rss.art19.com/x");
    const same = buildCheckPatch(row(), { kind: "changed", finalUrl: row().feed_url, etag: null, lastModified: null, status: 200, ingest: ingest() }, now);
    expect("feed_url" in same).toBe(false);
  });

  it("records an advertised hub but keeps the host interval until a subscription is confirmed", () => {
    const changed = { kind: "changed" as const, finalUrl: row().feed_url, etag: null, lastModified: null, status: 200, ingest: ingest({ hubUrl: "https://hub.example/", selfUrl: "https://self.example/x" }) };
    expect(buildCheckPatch(row(), changed, now)).toMatchObject({
      websub_hub: "https://hub.example/", websub_topic: "https://self.example/x", poll_interval_s: 180,
    });
    const leased = row({ websub_lease_until: "2026-10-20T00:00:00Z" });
    expect(buildCheckPatch(leased, changed, now)).toMatchObject({ poll_interval_s: 900 });
  });

  it("backs off on failure and records a fixed code", () => {
    const p = buildCheckPatch(row({ consecutive_failures: 2 }), { kind: "failed", code: "parse_failed", status: 200 }, now);
    expect(p).toMatchObject({ consecutive_failures: 3, last_error: "parse_failed", next_check_at: "2026-10-12T00:24:00.000Z" });
  });
});

describe("checkFeed", () => {
  const deps = (fetchResult: any, ingestImpl?: () => Promise<IngestResult>): CheckerDeps => ({
    repo: { claimDue: jest.fn(), record: jest.fn() },
    fetchFeed: jest.fn(async () => fetchResult),
    now: () => now,
    ingest: ingestImpl ?? (async () => ingest()),
  });

  it("hands the fetched body to the detection and reports what it wrote", async () => {
    const d = deps({ kind: "ok", status: 200, body: "<rss/>", etag: '"e"', lastModified: null, finalUrl: row().feed_url });
    d.ingest = jest.fn(async () => ingest({ inserted: 2 }));
    const out = await checkFeed(d, row());
    expect(d.ingest).toHaveBeenCalledWith("pod", "<rss/>", now);
    expect(out).toMatchObject({ kind: "changed", etag: '"e"', status: 200, ingest: { inserted: 2 } });
  });

  it("treats a page that is not a feed (feed_unreadable, nothing written) as parse_failed", async () => {
    // The real door: services/episodes detectNewEpisodes refuses before any read or write
    // (pinned in services/__tests__/pglite/podcastIndexDetection.pglite.ts).
    (detectNewEpisodes as jest.Mock).mockRejectedValueOnce(new AppError("feed_unreadable"));
    const d = { ...deps({ kind: "ok", status: 200, body: "<html>Just a moment...</html>", etag: null, lastModified: null, finalUrl: row().feed_url }), ingest: realCheckerDeps().ingest };
    expect(await checkFeed(d, row())).toEqual({ kind: "failed", code: "parse_failed", status: 200 });
    expect(detectNewEpisodes).toHaveBeenCalledWith(expect.anything(), { podcastId: "pod", xml: "<html>Just a moment...</html>", now });
  });

  it("lets any other error escape (runFeedCheckOnce records it as network)", async () => {
    const d = deps({ kind: "ok", status: 200, body: "<rss/>", etag: null, lastModified: null, finalUrl: row().feed_url });
    d.ingest = jest.fn(async () => {
      throw new AppError("internal");
    });
    await expect(checkFeed(d, row())).rejects.toThrow("internal");
  });

  it("returns unchanged on 304 without ingesting", async () => {
    const d = deps({ kind: "not_modified", status: 304 });
    expect(await checkFeed(d, row())).toEqual({ kind: "unchanged" });
  });
});

describe("runFeedCheckOnce", () => {
  it("claims, checks and records every row", async () => {
    const record = jest.fn(async () => undefined);
    const d: CheckerDeps = {
      repo: { claimDue: jest.fn(async () => [row({ podcast_id: "a" }), row({ podcast_id: "b" })]), record },
      fetchFeed: jest.fn(async () => ({ kind: "not_modified", status: 304 })) as any,
      now: () => now,
      ingest: jest.fn(),
    };
    const stats = await runFeedCheckOnce(d, 10);
    expect(stats).toMatchObject({ claimed: 2, unchanged: 2, changed: 0, failed: 0 });
    expect(record).toHaveBeenCalledTimes(2);
  });
});

describe("the tracking door", () => {
  it("claims through claimFeedChecks with the lease, and records through recordFeedCheck", async () => {
    (claimFeedChecks as jest.Mock).mockResolvedValueOnce([row()]);
    const repo = realCheckerDeps().repo;
    expect(await repo.claimDue(7, 120)).toEqual([row()]);
    expect(claimFeedChecks).toHaveBeenCalledWith(expect.anything(), { limit: 7, leaseSeconds: 120 });
    await repo.record("pod", { last_checked_at: now.toISOString(), lease_until: null });
    expect(recordFeedCheck).toHaveBeenCalledWith(expect.anything(), { podcastId: "pod", patch: { last_checked_at: now.toISOString(), lease_until: null } });
  });

  it("a failed claim throws (the pass logs it and tries again next tick)", async () => {
    (claimFeedChecks as jest.Mock).mockRejectedValueOnce(new Error("57014"));
    await expect(realCheckerDeps().repo.claimDue(1, 120)).rejects.toThrow();
  });
});
