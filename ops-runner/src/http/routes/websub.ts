// ops-runner/src/http/routes/websub.ts
// WebSub callback. Mounted UNAUTHENTICATED (hubs never send our API key). The
// callback path carries a per-podcast token only the subscribed hub knows
// (websubCallbackToken); verification also matches the stored topic, and
// content is checked by HMAC. Both handlers catch everything: on Express 4 a
// rejected async handler is an unhandled rejection, which ends the process.
// Bodies are RSS/Atom, so the POST reads the raw bytes itself (the global JSON
// parser leaves non-JSON bodies alone).
import crypto from "crypto";
import express, { Router } from "express";
import { callService } from "@/lib/services/callService";
import { websubActive } from "@/schemas/podcast-index";
import { confirmWebsubSubscription } from "@/services/podcastIndex";
import { config } from "../../config";
import { createSettingsReader } from "../../podcastIndex/settings";
import { detectFeed } from "../../podcastIndex/feeds/detect";
import { MAX_LEASE_SECONDS, verifyHubSignature, websubCallbackToken, websubSecretFor } from "../../podcastIndex/feeds/websub";
import { log } from "../../log";

const router = Router();
let readSettings: ReturnType<typeof createSettingsReader> | null = null;
const settings = () => (readSettings ??= createSettingsReader())();

function tokenOk(podcastId: string, token: string): boolean {
  if (!config.websubMasterSecret) return false;
  const want = Buffer.from(websubCallbackToken(config.websubMasterSecret, podcastId));
  const got = Buffer.from(token);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/** A finite lease in seconds, capped; 0 when the hub sent none or nonsense. */
function leaseSeconds(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), MAX_LEASE_SECONDS) : 0;
}

router.get("/webhooks/websub/:podcastId/:token", async (req, res) => {
  try {
    const { podcastId, token } = req.params;
    const mode = String(req.query["hub.mode"] ?? "");
    const topic = String(req.query["hub.topic"] ?? "");
    const challenge = String(req.query["hub.challenge"] ?? "");
    if (!tokenOk(podcastId, token) || !websubActive(await settings()) || mode !== "subscribe" || !challenge) {
      res.status(404).end();
      return;
    }
    const lease = leaseSeconds(req.query["hub.lease_seconds"]);
    const leaseUntil = lease > 0 ? new Date(Date.now() + lease * 1000).toISOString() : null;
    const ours = (await callService(confirmWebsubSubscription, { podcastId, topic, leaseUntil })).data;
    if (!ours) {
      res.status(404).end();
      return;
    }
    res.status(200).type("text/plain").send(challenge);
  } catch (err) {
    log.error("podcast-index: websub verification failed", { message: err instanceof Error ? err.message : String(err) });
    if (!res.headersSent) res.status(500).end();
  }
});

router.post(
  "/webhooks/websub/:podcastId/:token",
  express.raw({ type: () => true, limit: "25mb" }),
  async (req, res) => {
    // Always 2xx: a hub must not learn which tokens or signatures we accept.
    res.status(202).end();
    try {
      const { podcastId, token } = req.params;
      const raw = req.body as Buffer;
      if (!tokenOk(podcastId, token) || !Buffer.isBuffer(raw) || !websubActive(await settings())) return;
      const secret = websubSecretFor(config.websubMasterSecret as string, podcastId);
      if (!verifyHubSignature(raw, req.header("x-hub-signature") ?? undefined, secret)) {
        log.warn("podcast-index: websub signature rejected", { podcastId });
        return;
      }
      const r = await detectFeed(podcastId, raw.toString("utf8"), new Date());
      log.info("podcast-index: websub ingest", { podcastId, inserted: r.inserted, bulk: r.bulk });
    } catch (err) {
      log.error("podcast-index: websub ingest failed", { podcastId: req.params.podcastId, message: err instanceof Error ? err.message : String(err) });
    }
  },
);

export default router;
