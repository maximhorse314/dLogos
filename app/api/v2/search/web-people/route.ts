import { z } from "zod";
import { guardRequest, ok, preflight, routeHeaders, toResponse, type RouteGuardConfig } from "@/lib/guard";
import { isAppError } from "@/lib/errors";
import { callService } from "@/lib/services/callService";
import { callerDailyCap, callerHash, isAppOrigin, searchWebPeople } from "@/services/webPeopleSearch";

/**
 * GET /api/v2/search/web-people?q= — the web-people typeahead (the search panel's web lane). A GET
 * route by design: it is query-driven per keystroke (docs/playbooks/actions.md §6). Capped by the
 * platform's daily budget and a per-caller allowance (`services/webPeopleSearch`); a caller over
 * theirs is told the limit and the reset (`Retry-After`, `X-RateLimit-*`).
 */

// LLM web search runs 7-10 s and more.
export const maxDuration = 60;

const QuerySchema = z.object({
  q: z.string().trim().min(2).max(80),
  provider: z.enum(["openai", "anthropic", "gemini"]).optional(),
  nocache: z.union([z.literal("1"), z.literal("true")]).optional(),
  // Attribution only.
  surface: z.enum(["search_overlay", "engage_picker", "nominate", "admin_hosts"]).optional(),
});

const CONFIG: RouteGuardConfig<typeof QuerySchema> = {
  schema: QuerySchema,
  methods: ["GET"],
  cors: "public",
  origin: false,
  bots: false,
  limit: { key: "/api/v2/search/web-people", max: 15 },
  messages: { invalid_input: "Please enter at least 2 characters to search." },
};

const nextMidnightUtc = () => {
  const at = new Date();
  at.setUTCHours(24, 0, 0, 0);
  return at;
};

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

export async function GET(request: Request) {
  const tier = isAppOrigin({
    origin: request.headers.get("origin"),
    referer: request.headers.get("referer"),
    host: request.headers.get("host"),
    "sec-fetch-site": request.headers.get("sec-fetch-site"),
  })
    ? "app"
    : "external";
  try {
    const { input, ip, headers } = await guardRequest(request, CONFIG);
    const reply = await callService(
      searchWebPeople,
      {
        query: input.q,
        provider: input.provider,
        surface: input.surface,
        callerHash: callerHash(ip),
        callerTier: tier,
        // A debugging affordance, never honoured in production.
        nocache: process.env.NODE_ENV !== "production" && !!input.nocache,
      },
      (r) =>
        !r.ok && r.error.code === "web_people_search_caller_cap"
          ? { message: `You have used your ${callerDailyCap(tier)} web searches for today. This resets at ${nextMidnightUtc().toISOString()}.` }
          : {},
    );
    return toResponse(ok(reply), { headers });
  } catch (error) {
    const headers = routeHeaders(request, CONFIG);
    if (isAppError(error) && error.code === "web_people_search_caller_cap") {
      const resetsAt = nextMidnightUtc();
      headers.set("Retry-After", String(Math.ceil((resetsAt.getTime() - Date.now()) / 1000)));
      headers.set("X-RateLimit-Limit", String(callerDailyCap(tier)));
      headers.set("X-RateLimit-Remaining", "0");
      headers.set("X-RateLimit-Reset", String(Math.floor(resetsAt.getTime() / 1000)));
    }
    return toResponse(error, { headers });
  }
}
