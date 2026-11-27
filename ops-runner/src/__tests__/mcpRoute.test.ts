import request from "supertest";
import { createServer } from "../http/server";

jest.mock("../config", () => ({ config: { workerApiKey: "test-key" } }));
jest.mock("../queue/jobs/campaignActivate", () => ({
  campaignActivateJob: { submit: jest.fn(async () => ({ jobId: "j1", deduped: false })) },
}));
jest.mock("../log", () => ({ log: { error: jest.fn(), info: jest.fn(), warn: jest.fn() } }));

import { campaignActivateJob } from "../queue/jobs/campaignActivate";

const MCP_ACCEPT = "application/json, text/event-stream";

function toolCallBody(args: Record<string, unknown>) {
  return {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "activate_campaign", arguments: args },
  };
}

it("401s without the api key, same as every other route", async () => {
  const res = await request(createServer())
    .post("/mcp")
    .set("Accept", MCP_ACCEPT)
    .send(toolCallBody({ recordId: "rec1" }));
  expect(res.status).toBe(401);
  expect(campaignActivateJob.submit).not.toHaveBeenCalled();
});

it("401s with the wrong api key", async () => {
  const res = await request(createServer())
    .post("/mcp")
    .set("x-api-key", "wrong")
    .set("Accept", MCP_ACCEPT)
    .send(toolCallBody({ recordId: "rec1" }));
  expect(res.status).toBe(401);
  expect(campaignActivateJob.submit).not.toHaveBeenCalled();
});

it("submits the campaign-activate job through a real MCP tools/call round trip", async () => {
  const res = await request(createServer())
    .post("/mcp")
    .set("x-api-key", "test-key")
    .set("Accept", MCP_ACCEPT)
    .send(toolCallBody({ recordId: "rec1" }));

  expect(res.status).toBe(200);
  // `mode` defaults to full when the tool call omits it — see campaignActivateModes.ts.
  expect(campaignActivateJob.submit).toHaveBeenCalledWith({ recordId: "rec1", mode: "full" }, "rec1");
  expect(res.body.result.isError).not.toBe(true);
  expect(res.body.result.content[0].text).toContain("rec1");
});
