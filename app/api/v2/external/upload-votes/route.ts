import { after } from "next/server";
import { z } from "zod";
import { isAppError } from "@/lib/errors";
import { guardRequest, requireApiKey, type RouteGuardConfig } from "@/lib/guard";
import { headerReader } from "@/lib/guard/http";
import { jsonResponse, routeHandler } from "@/lib/api/route";
import { callService } from "@/lib/services/callService";
import { errorResponse, successResponse } from "@/utils/apiHelpers";
import { ExternalUploadVotesSchema } from "@/schemas/podcast";
import { MAX_EFFECT_SIGNATURES } from "@/constants/effect_registry";
import { submitEffect, submitSeedingEnsure } from "@/services/opsRunner";
import { nominationTagsSeedRequest } from "@/services/seeding";
import { importVotes, type VoteImport } from "@/services/votes";

/**
 * THE EXTERNAL VOTE IMPORT (kept: an outside caller, the scraper, with `x-api-key`): a CSV of
 * commenters and the guests they asked for, on one show, imported by `services/votes`
 * `importVotes`. An outside caller's contract never changes, refusals included: every reply is the
 * body, status and headers the Pages handler sent (`{ success, data }` / `{ success: false, error }`,
 * the Pages body parser's plain-text 400/413, CORS `*` on every reply), mapped here at the boundary
 * from the service's `AppError`s. A nomination's first vote asks ops-runner to seed its tags, and the
 * import's new signatures are ONE `vote.recorded` side effect (one Slack summary, the in-app
 * notifications), after the response.
 */

export const maxDuration = 120;

/** Any origin may call it (server-to-server; the key is the gate), as before. */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-API-Key",
};

/** The pipe up to the key: the old per-IP limit (10 a minute); origin, bot and CORS checks off. */
const CONFIG: RouteGuardConfig<z.ZodUnknown> = {
  schema: z.unknown(),
  cors: false,
  origin: false,
  bots: false,
  limit: { key: "/api/v2/external/upload-votes", max: 10 },
};
const API_KEY = { header: "x-api-key", env: "EXTERNAL_UPLOAD_SECRET" };

const legacyRefusal = (request: Request, status: number, error: string) => jsonResponse(request, errorResponse(error), { status, headers: CORS });

/** The old handler's body for a refusal the pipe or the import threw. */
function refusal(request: Request, thrown: unknown): Response {
  if (!isAppError(thrown)) return legacyRefusal(request, 500, "Internal server error");
  const d = (thrown.details ?? {}) as { reason?: string; slug?: string; missing?: string[]; found?: string[]; rowErrors?: number };
  if (thrown.code === "rate_limited") return legacyRefusal(request, 429, "Too many requests. Please try again later.");
  if (thrown.code === "unauthorized") return legacyRefusal(request, 401, "Invalid or missing API key");
  if (d.reason === "podcast") return legacyRefusal(request, 404, `Podcast not found: ${d.slug}`);
  if (d.reason === "podcast_url") {
    return legacyRefusal(request, 400, "Invalid podcast_url. Provide a dLogos URL (e.g., https://dlogos.xyz/podcasts/my-podcast) or a slug (e.g., my-podcast)");
  }
  if (d.reason === "empty") return legacyRefusal(request, 400, "CSV contains no data rows");
  if (d.reason === "columns") return legacyRefusal(request, 400, `CSV missing required columns: ${d.missing?.join(", ")}. Found columns: ${d.found?.join(", ")}`);
  if (d.reason === "no_rows") return legacyRefusal(request, 400, `No valid rows in CSV. ${d.rowErrors ?? 0} rows had errors.`);
  return legacyRefusal(request, 500, "Internal server error");
}

async function handle(request: Request, body: unknown): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 200, headers: CORS });
  if (request.method !== "POST") return legacyRefusal(request, 405, "Method not allowed");
  try {
    await guardRequest(request, { ...CONFIG, raw: body });
    if (!process.env[API_KEY.env]) {
      console.error("[external/upload-votes] EXTERNAL_UPLOAD_SECRET env var is not configured");
      return legacyRefusal(request, 500, "Server configuration error");
    }
    requireApiKey(headerReader(request.headers), API_KEY);
    const parsed = ExternalUploadVotesSchema.safeParse(body);
    if (!parsed.success) {
      return legacyRefusal(request, 400, `Validation error: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(", ")}`);
    }
    const reply = await callService(importVotes, { podcastUrl: parsed.data.podcast_url, csv: parsed.data.csv }, (r) => {
      if (!r.ok) return {};
      for (const first of r.data.firstVotes) {
        after(() => submitSeedingEnsure(nominationTagsSeedRequest(first.podcastId, first.nomineeProfileId, first.xHandle)).catch(() => undefined));
      }
      for (let i = 0; i < r.data.newSignatureIds.length; i += MAX_EFFECT_SIGNATURES) {
        const signatureIds = r.data.newSignatureIds.slice(i, i + MAX_EFFECT_SIGNATURES);
        after(() => submitEffect("vote.recorded", { signatureIds, source: "import" }));
      }
      const { firstVotes, newSignatureIds, ...data } = r.data;
      void firstVotes;
      void newSignatureIds;
      return { data };
    });
    return jsonResponse(request, successResponse(reply.data as Omit<VoteImport, "firstVotes" | "newSignatureIds">), { headers: CORS });
  } catch (error) {
    return refusal(request, error);
  }
}

export const { GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS } = routeHandler(handle, { sizeLimit: "4mb" });
