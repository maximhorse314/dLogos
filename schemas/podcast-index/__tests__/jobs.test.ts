// schemas/podcast-index/__tests__/jobs.test.ts
import { LANE_PRIORITY, onDemandJob, readJobPayload } from "../jobs";

describe("readJobPayload", () => {
  it("reads an explicit lane and mode", () => {
    expect(readJobPayload({ lane: "realtime", mode: "transcript_only" })).toEqual({ lane: "realtime", mode: "transcript_only" });
  });

  it.each([
    ["null (a job enqueued before P2)", null],
    ["an empty object", {}],
    ["an unknown lane", { lane: "weekly", mode: "full" }],
    ["a string", "full"],
  ])("reads %s as an on-demand job that wants the breakdown", (_label, raw) => {
    expect(readJobPayload(raw)).toEqual({ lane: "on_demand", mode: "full" });
  });

  it("fills a missing mode with full and keeps the lane", () => {
    expect(readJobPayload({ lane: "backfill" })).toEqual({ lane: "backfill", mode: "full" });
  });
});

describe("onDemandJob", () => {
  it("builds the row the generate button and partner API insert", () => {
    expect(onDemandJob("ep-1", "transcript")).toEqual({
      episode_id: "ep-1",
      job_type: "transcript",
      priority: 80,
      payload: { lane: "on_demand", mode: "full" },
    });
  });

  it("orders lanes realtime > on_demand > backfill", () => {
    expect(LANE_PRIORITY.realtime).toBeGreaterThan(LANE_PRIORITY.on_demand);
    expect(LANE_PRIORITY.on_demand).toBeGreaterThan(LANE_PRIORITY.backfill);
  });
});
