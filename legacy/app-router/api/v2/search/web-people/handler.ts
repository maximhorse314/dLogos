import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withPublicReadApi, getClientIP } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import {
  searchWebPeople, WebSearchCallerCapError, WebSearchCapError, WebSearchNotConfiguredError,
} from "@/services/webPeopleSearch";
import { callerHash, isAppOrigin } from "@/services/webPeopleSearch/log";

// LLM web_search calls run 7-10s+; the default function timeout kills them.
export const config = { maxDuration: 60 };

export const QuerySchema = z.object({
  q: z.string().trim().min(2).max(80),
  provider: z.enum(["openai", "anthropic", "gemini"]).optional(),
  nocache: z.union([z.literal("1"), z.literal("true")]).optional(),
  // Attribution only. Unknown/absent values are stored as NULL rather than
  // rejected -- a bad surface string must never fail a user's search.
  surface: z.enum(["search_overlay", "engage_picker", "nominate", "admin_hosts"]).optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 15, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED !== "true") {
    return res.status(503).json(
      errorResponse("web_people_search_disabled", "Web search is currently unavailable."),
    );
  }

  const parsed = QuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json(
      errorResponse("invalid_query", "Please enter at least 2 characters to search."),
    );
  }

  try {
    const result = await searchWebPeople(
      { supabase: createBackendServiceRoleClient() },
      {
        query: parsed.data.q,
        provider: parsed.data.provider,
        surface: parsed.data.surface,
        callerHash: callerHash(getClientIP(req)),
        callerTier: isAppOrigin(req.headers) ? "app" : "external",
        // nocache is a debugging affordance — never honored in production.
        nocache: process.env.NODE_ENV !== "production" && !!parsed.data.nocache,
      },
    );
    return res.status(200).json(successResponse(result));
  } catch (e) {
    // A caller who has spent their own allowance is told exactly that, with the
    // limit and when it resets, so an automated client can back off correctly
    // instead of retrying into a wall. Retry-After is seconds to 00:00 UTC.
    if (e instanceof WebSearchCallerCapError) {
      const resetsAt = new Date();
      resetsAt.setUTCHours(24, 0, 0, 0);
      const limit = Number(
        isAppOrigin(req.headers)
          ? process.env.WEB_PEOPLE_SEARCH_APP_DAILY_CAP ?? 200
          : process.env.WEB_PEOPLE_SEARCH_CALLER_DAILY_CAP ?? 20,
      );
      res.setHeader("Retry-After", Math.ceil((resetsAt.getTime() - Date.now()) / 1000));
      res.setHeader("X-RateLimit-Limit", limit);
      res.setHeader("X-RateLimit-Remaining", 0);
      res.setHeader("X-RateLimit-Reset", Math.floor(resetsAt.getTime() / 1000));
      return res.status(429).json(
        errorResponse(
          "web_people_search_caller_cap",
          `You have used your ${limit} web searches for today. This resets at ${resetsAt.toISOString()}.`,
        ),
      );
    }
    if (e instanceof WebSearchCapError) {
      return res.status(429).json(
        errorResponse("web_people_search_cap", "Today's platform-wide web search limit is used up. This resets at 00:00 UTC."),
      );
    }
    if (e instanceof WebSearchNotConfiguredError) {
      return res.status(503).json(
        errorResponse("web_people_search_not_configured", "Web search is currently unavailable."),
      );
    }
    console.error("web-people search failed:", e);
    return res.status(500).json(
      errorResponse("web_people_search_failed", "Couldn't search the web right now. Please try again."),
    );
  }
}
