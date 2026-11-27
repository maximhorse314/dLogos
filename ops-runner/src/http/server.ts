import express, { type Express } from "express";
import { log } from "../log";
import { apiKeyAuth } from "./auth";
import healthRoutes from "./routes/health";
import jobRoutes from "./routes/jobs";
import aiRoutes from "./routes/ai";
import adminWriteRoutes from "./routes/adminWrite";
import resendRoutes from "./routes/resend";
import campaignRoutes from "./routes/campaigns";
import peopleRoutes from "./routes/people";
import seedingRoutes from "./routes/seeding";
import linearWebhookRoutes from "./routes/linearWebhook";
import pollsRoutes from "./routes/polls";
import milestoneRoutes from "./routes/milestones";
import episodeVideoRoutes from "./routes/episodeVideos";
import catalystResearchRoutes from "./routes/catalystResearch";
import effectRoutes from "./routes/effects";
import websubRoutes from "./routes/websub";
import mcpRoutes from "../mcp/route";

export function createServer(): Express {
  const app = express();
  // `verify` stashes the raw bytes on the request — needed by the Linear webhook route
  // for HMAC signature verification, since the parsed `req.body` doesn't round-trip
  // through JSON.stringify identically to what was actually signed.
  app.use(express.json({ verify: (req, _res, buf) => { (req as express.Request).rawBody = buf; } }));

  // Unauthenticated — each verifies its own caller instead of the shared API key.
  app.use(healthRoutes);
  app.use(linearWebhookRoutes);
  app.use(websubRoutes);

  // Everything below requires the API key.
  app.use(apiKeyAuth);
  // Dedicated job routes MUST mount before the generic /jobs/:type route, or
  // Express's first match swallows them: the generic route enqueues the RAW
  // BODY as the payload — no jobId minted, no background_jobs row — and the
  // defineBackgroundJob wrapper's first act is markRunning(payload.jobId),
  // which dies on undefined. The caller still gets a 202, so the job silently
  // never runs. This is exactly what happened to the first prod episode-video
  // sweep. NOTE the same shadowing latently affects every dedicated /jobs/*
  // route mounted below jobRoutes (polls, milestones) — tracked in tech debt.
  app.use(episodeVideoRoutes);
  app.use(catalystResearchRoutes);
  app.use(effectRoutes);
  app.use(jobRoutes);
  app.use(aiRoutes);
  app.use(adminWriteRoutes);
  app.use(resendRoutes);
  app.use(campaignRoutes);
  app.use(peopleRoutes);
  app.use(seedingRoutes);
  app.use(pollsRoutes);
  app.use(milestoneRoutes);
  app.use(mcpRoutes);

  return app;
}

export function startServer(port: number): ReturnType<Express["listen"]> {
  const app = createServer();
  return app.listen(port, () => log.info("ops-runner http up", { port }));
}
