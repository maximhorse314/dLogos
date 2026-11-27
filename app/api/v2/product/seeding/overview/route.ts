import { z } from "zod";
import { guardRequest, ok, preflight, routeHeaders, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { seedingOverview, SEEDING_OVERVIEW_SORTS, SEEDING_OVERVIEW_TYPES } from "@/services/seeding";

/**
 * GET /api/v2/product/seeding/overview: the seeding tracker's page list for the orchestrator
 * (`services/seeding` `seedingOverview`). Server to server: `Authorization: Bearer <PRODUCT_API_KEY>`.
 * `type` (all | podcast | nomination | speaker), `search`, `limit` 1..100, `offset`, `sort`
 * (recency_desc | recency_asc | seeded_desc | seeded_asc); an unknown value falls back to its default.
 */
const oneOf = <T extends readonly [string, ...string[]]>(values: T, fallback: T[number]) => z.enum(values).catch(fallback);
const CONFIG = {
  schema: z.object({
    type: oneOf(SEEDING_OVERVIEW_TYPES, "all"),
    search: z.string().trim().max(200).optional().transform((s) => (s ? s : null)),
    limit: z.coerce.number().catch(50).transform((n) => Math.max(1, Math.min(100, n || 50))),
    offset: z.coerce.number().catch(0).transform((n) => Math.max(0, n || 0)),
    sort: oneOf(SEEDING_OVERVIEW_SORTS, "recency_desc"),
  }),
  methods: ["GET"],
  auth: "apiKey" as const,
  apiKey: { header: "authorization", env: "PRODUCT_API_KEY" },
  cors: false,
  origin: false,
  bots: false,
};

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

export async function GET(request: Request) {
  try {
    const { input, headers } = await guardRequest(request, CONFIG);
    return toResponse(ok(await callService(seedingOverview, input)), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
