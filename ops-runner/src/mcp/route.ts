import { Router } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { buildMcpServer } from "./server";
import { log } from "../log";
import { errorMessage } from "../errorMessage";

const router = Router();

// Stateless mode (sessionIdGenerator: undefined): no session to keep alive between
// requests, so each POST gets its own server+transport pair, torn down when the
// response closes. Simplest fit for a single fire-and-forget tool with no server-push
// — see docs/tech-debt.md if more tools/streaming ever need a stateful upgrade.
router.post("/mcp", async (req, res) => {
  const server = buildMcpServer();
  // enableJsonResponse: this tool never pushes mid-flight notifications, so a plain
  // JSON response (vs. SSE) is both simpler for the Airtable automation / any MCP
  // client to consume and keeps the response symmetrical with every other route here.
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    const message = errorMessage(err);
    log.error("mcp: request handling failed", { error: message });
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
});

export default router;
