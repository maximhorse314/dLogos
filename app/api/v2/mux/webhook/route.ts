import { z } from "zod";
import { AppError, reportError } from "@/lib/errors";
import { guardRequest, ok, routeHeaders, toResponse, type RouteGuardConfig } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { applyMuxEvent, verifyMuxSignature, type MuxEvent } from "@/services/media";

/**
 * POST /api/v2/mux/webhook (kept: Mux calls it). Mux signs `<timestamp>.<raw body>` in
 * `mux-signature`; the event is applied only when that verifies against `MUX_WEBHOOK_SECRET`
 * (5-minute replay window). Without the secret no event can be trusted, so none is processed (fail
 * closed, 500). The video rows follow the event (`services/media` `applyMuxEvent`).
 */

const CONFIG: RouteGuardConfig<z.ZodUnknown> = {
  schema: z.unknown(),
  methods: ["POST"],
  cors: false,
  origin: false,
  bots: false,
  limit: { key: "/api/v2/mux/webhook", max: 100 },
};

export async function POST(request: Request) {
  // The exact bytes Mux signed, read before anything else touches the body.
  const rawBody = await request.text();
  try {
    const { headers } = await guardRequest(request, { ...CONFIG, raw: {} });
    const secret = process.env.MUX_WEBHOOK_SECRET;
    if (!secret) {
      const missing = new AppError("server_misconfigured", { details: { reason: "MUX_WEBHOOK_SECRET is not set" } });
      reportError(missing, { where: "mux webhook" });
      throw missing;
    }
    try {
      await verifyMuxSignature(rawBody, request.headers, secret);
    } catch (cause) {
      throw new AppError("invalid_signature", { cause });
    }
    let event: MuxEvent;
    try {
      event = JSON.parse(rawBody) as MuxEvent;
    } catch (cause) {
      throw Object.assign(new AppError("invalid_input", { cause }), { userMessage: "Invalid JSON" });
    }
    const reply = await callService(applyMuxEvent, event, () => ({ data: { received: true } }));
    return toResponse(ok(reply), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
