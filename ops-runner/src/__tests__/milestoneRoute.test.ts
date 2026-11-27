jest.mock("../queue/jobs/milestonePost", () => ({
  MILESTONE_POST_TYPE: "milestone-post",
  milestonePostJob: { submit: jest.fn(async () => ({ jobId: "job-1", deduped: false })) },
}));
jest.mock("../queue/jobs/milestoneReconcile", () => ({
  MILESTONE_RECONCILE_TYPE: "milestone-reconcile",
  milestoneReconcileJob: { submit: jest.fn(async () => ({ jobId: "job-2", deduped: false })) },
}));

import express from "express";
import request from "supertest";
import milestoneRoutes, { milestonePostDedupeKey } from "../http/routes/milestones";
import { milestonePostJob } from "../queue/jobs/milestonePost";
import { milestoneReconcileJob } from "../queue/jobs/milestoneReconcile";
import { reapStaleMilestonePosts, STALE_POSTING_MS } from "../services/milestones/reconcile";
import type { MilestoneStore } from "../services/milestones/types";

function app() {
  const a = express();
  a.use(express.json());
  a.use(milestoneRoutes);
  return a;
}

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";

const MANUAL = {
  entity: { kind: "podcast", podcastId: UUID_A },
  ruleKey: null,
  text: "A note about the show.",
  cardUrl: null,
  test: false,
  postedBy: "admin@dlogos.xyz",
};

describe("POST /jobs/milestone-post", () => {
  beforeEach(() => jest.clearAllMocks());

  it("queues the claimed events the dispatcher sent", async () => {
    const res = await request(app())
      .post("/jobs/milestone-post")
      .send({ eventIds: [UUID_A, UUID_B], requestedBy: "schedule" });

    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ success: true, data: { jobId: "job-1" } });
    expect(milestonePostJob.submit).toHaveBeenCalledWith(
      expect.objectContaining({ eventIds: [UUID_A, UUID_B] }),
      expect.any(String),
    );
  });

  it("queues a composer post", async () => {
    const res = await request(app()).post("/jobs/milestone-post").send({ manual: MANUAL });
    expect(res.status).toBe(202);
    expect(milestonePostJob.submit).toHaveBeenCalledWith(
      expect.objectContaining({ manual: expect.objectContaining({ postedBy: "admin@dlogos.xyz" }) }),
      expect.any(String),
    );
  });

  it("rejects a body carrying neither eventIds nor manual", async () => {
    const res = await request(app()).post("/jobs/milestone-post").send({});
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(milestonePostJob.submit).not.toHaveBeenCalled();
  });

  it("rejects a body carrying both", async () => {
    const res = await request(app())
      .post("/jobs/milestone-post")
      .send({ eventIds: [UUID_A], manual: MANUAL });
    expect(res.status).toBe(400);
    expect(milestonePostJob.submit).not.toHaveBeenCalled();
  });

  it("rejects an event id that is not a uuid", async () => {
    const res = await request(app()).post("/jobs/milestone-post").send({ eventIds: ["not-a-uuid"] });
    expect(res.status).toBe(400);
  });

  it("rejects a manual post over 280 characters before any job exists", async () => {
    const res = await request(app())
      .post("/jobs/milestone-post")
      .send({ manual: { ...MANUAL, text: "x".repeat(281) } });
    expect(res.status).toBe(400);
    expect(milestonePostJob.submit).not.toHaveBeenCalled();
  });

  it("rejects an entity whose ids do not match its kind", async () => {
    // Mirrors the milestone_posts CHECK: a speaker carries no podcast_id.
    const res = await request(app())
      .post("/jobs/milestone-post")
      .send({ manual: { ...MANUAL, entity: { kind: "speaker", podcastId: UUID_A, profileId: UUID_B } } });
    expect(res.status).toBe(400);
    expect(String(res.body.error)).toContain("speaker carries no podcastId");
  });

  it("rejects a nomination entity missing half its identity", async () => {
    const res = await request(app())
      .post("/jobs/milestone-post")
      .send({ manual: { ...MANUAL, entity: { kind: "nomination", podcastId: UUID_A } } });
    expect(res.status).toBe(400);
  });

  it("rejects a rule key that is not in the registry", async () => {
    const res = await request(app())
      .post("/jobs/milestone-post")
      .send({ manual: { ...MANUAL, ruleKey: "podcast.made_up" } });
    expect(res.status).toBe(400);
  });

  it("accepts a real rule key on a composer post", async () => {
    const res = await request(app())
      .post("/jobs/milestone-post")
      .send({ manual: { ...MANUAL, ruleKey: "podcast.votes" } });
    expect(res.status).toBe(202);
  });

  it("surfaces a submit failure as a 500 envelope, never a silent success", async () => {
    (milestonePostJob.submit as jest.Mock).mockRejectedValueOnce(new Error("queue down"));
    const res = await request(app()).post("/jobs/milestone-post").send({ eventIds: [UUID_A] });
    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ success: false, error: "queue down" });
    expect(res.body.message).toBeTruthy();
  });
});

describe("milestonePostDedupeKey", () => {
  it("collapses a re-dispatch of the same events whatever order they arrive in", () => {
    expect(milestonePostDedupeKey({ eventIds: [UUID_A, UUID_B] })).toBe(
      milestonePostDedupeKey({ eventIds: [UUID_B, UUID_A] }),
    );
  });

  it("keeps different event sets apart", () => {
    expect(milestonePostDedupeKey({ eventIds: [UUID_A] })).not.toBe(
      milestonePostDedupeKey({ eventIds: [UUID_B] })
    );
  });

  it("collapses a double-clicked composer post, which is the one duplicate a person can cause", () => {
    expect(milestonePostDedupeKey({ manual: MANUAL as never })).toBe(
      milestonePostDedupeKey({ manual: { ...MANUAL } as never }),
    );
    expect(milestonePostDedupeKey({ manual: MANUAL as never })).not.toBe(
      milestonePostDedupeKey({ manual: { ...MANUAL, text: "different" } as never }),
    );
  });

  it("keeps a test rehearsal apart from the real post of the same text", () => {
    // Collapsing them would let a rehearsal swallow the send the admin meant.
    expect(milestonePostDedupeKey({ manual: { ...MANUAL, test: true } as never })).not.toBe(
      milestonePostDedupeKey({ manual: { ...MANUAL, test: false } as never }),
    );
  });
});

describe("POST /jobs/milestone-reconcile", () => {
  beforeEach(() => jest.clearAllMocks());

  it("queues one shared sweep", async () => {
    const res = await request(app()).post("/jobs/milestone-reconcile").send({ requestedBy: "admin" });
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ success: true, data: { jobId: "job-2" } });
    expect(milestoneReconcileJob.submit).toHaveBeenCalledWith({ requestedBy: "admin" }, "sweep");
  });

  it("accepts an empty body", async () => {
    const res = await request(app()).post("/jobs/milestone-reconcile").send();
    expect(res.status).toBe(202);
  });
});

describe("reapStaleMilestonePosts", () => {
  it("moves rows stuck in posting to ambiguous, never to failed", async () => {
    const now = new Date("2026-08-18T12:00:00.000Z");
    const seen: string[] = [];
    const store = {
      reapStalePostingRows: async (olderThan: string) => {
        seen.push(olderThan);
        return 2;
      },
    } as unknown as MilestoneStore;

    const count = await reapStaleMilestonePosts({ store, now: () => now });

    expect(count).toBe(2);
    expect(seen).toEqual([new Date(now.getTime() - STALE_POSTING_MS).toISOString()]);
  });
});
