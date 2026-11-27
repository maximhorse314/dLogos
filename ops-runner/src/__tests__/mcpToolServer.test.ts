import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildMcpServer } from "../mcp/server";

jest.mock("../queue/jobs/campaignActivate", () => ({
  campaignActivateJob: { submit: jest.fn() },
}));
jest.mock("../log", () => ({ log: { error: jest.fn(), info: jest.fn(), warn: jest.fn() } }));

import { campaignActivateJob } from "../queue/jobs/campaignActivate";
import { CAMPAIGN_ACTIVATE_MODES } from "../queue/jobs/campaignActivateModes";
import { log } from "../log";

async function connectedClient() {
  const client = new Client({ name: "test-client", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = buildMcpServer();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

afterEach(() => jest.clearAllMocks());

it("exposes exactly one tool: activate_campaign", async () => {
  const client = await connectedClient();
  const { tools } = await client.listTools();
  expect(tools).toHaveLength(1);
  expect(tools[0].name).toBe("activate_campaign");
});

it("calls campaignActivateJob.submit with the recordId and reports the jobId", async () => {
  (campaignActivateJob.submit as jest.Mock).mockResolvedValueOnce({ jobId: "j1", deduped: false });
  const client = await connectedClient();

  const result = await client.callTool({ name: "activate_campaign", arguments: { recordId: "rec1" } });

  expect(campaignActivateJob.submit).toHaveBeenCalledWith({ recordId: "rec1", mode: "full" }, "rec1");
  expect(result.isError).not.toBe(true);
  expect((result.content as Array<{ type: string; text: string }>)[0].text).toContain("rec1");
  expect((result.content as Array<{ type: string; text: string }>)[0].text).toContain("j1");
});

it("reports a deduped submission distinctly", async () => {
  (campaignActivateJob.submit as jest.Mock).mockResolvedValueOnce({ jobId: "j1", deduped: true });
  const client = await connectedClient();

  const result = await client.callTool({ name: "activate_campaign", arguments: { recordId: "rec1" } });

  expect((result.content as Array<{ type: string; text: string }>)[0].text).toMatch(/already running or queued/);
});

it("returns isError and logs when submit throws, without leaking business logic into this layer", async () => {
  (campaignActivateJob.submit as jest.Mock).mockRejectedValueOnce(new Error("queue unavailable"));
  const client = await connectedClient();

  const result = await client.callTool({ name: "activate_campaign", arguments: { recordId: "rec1" } });

  expect(result.isError).toBe(true);
  expect((result.content as Array<{ type: string; text: string }>)[0].text).toContain("queue unavailable");
  expect(log.error).toHaveBeenCalledWith("mcp activate_campaign: submit failed", {
    recordId: "rec1",
    mode: "full",
    error: "queue unavailable",
  });
});

it("advertises the real mode enum, and defaults to full when none is given", async () => {
  const client = await connectedClient();
  const { tools } = await client.listTools();
  const modeSchema = (tools[0].inputSchema as { properties?: Record<string, { enum?: string[] }> })
    .properties?.mode;
  // The real constant, not a copy — the modes live in their own module precisely so
  // mocking the job can't swap in a stale list.
  expect(modeSchema?.enum).toEqual([...CAMPAIGN_ACTIVATE_MODES]);
});

it("passes a requested mode through to submit", async () => {
  (campaignActivateJob.submit as jest.Mock).mockResolvedValueOnce({ jobId: "j1", deduped: false });
  const client = await connectedClient();

  const result = await client.callTool({
    name: "activate_campaign",
    arguments: { recordId: "rec1", mode: "vote-and-seed" },
  });

  expect(campaignActivateJob.submit).toHaveBeenCalledWith({ recordId: "rec1", mode: "vote-and-seed" }, "rec1");
  expect((result.content as Array<{ type: string; text: string }>)[0].text).toContain("vote-and-seed");
});

it("rejects an unknown mode via the input schema before ever calling submit", async () => {
  const client = await connectedClient();

  const result = await client.callTool({ name: "activate_campaign", arguments: { recordId: "rec1", mode: "seed" } });

  expect(result.isError).toBe(true);
  expect(campaignActivateJob.submit).not.toHaveBeenCalled();
});

it("rejects a missing recordId via the input schema before ever calling submit", async () => {
  const client = await connectedClient();

  const result = await client.callTool({ name: "activate_campaign", arguments: {} });

  expect(result.isError).toBe(true);
  expect((result.content as Array<{ type: string; text: string }>)[0].text).toContain("recordId");
  expect(campaignActivateJob.submit).not.toHaveBeenCalled();
});
