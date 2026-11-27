import { z } from "zod";
import { guardRequest, ok, preflight, routeHeaders, toResponse, type RouteGuardConfig } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { searchNominations } from "@/services/search";

/**
 * GET /api/v2/search/nominations?q= — the nomination typeahead (the shell's ⌘K). A GET route by
 * design (per keystroke, docs/playbooks/actions.md §6) over `services/search` `searchNominations`;
 * a hidden nomination is never a result. A repeat of a query is the most expensive thing served,
 * so the answer is edge-cached 60 seconds.
 */

const Query = z.object({
  q: z.string().trim().min(2, "Query must be at least 2 characters"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(20).default(6),
});

const CONFIG: RouteGuardConfig<typeof Query> = {
  schema: Query,
  methods: ["GET"],
  cors: "public",
  origin: false,
  bots: false,
  limit: { key: "/api/v2/search/nominations", max: 60 },
  messages: { invalid_input: "Query must be at least 2 characters." },
};

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

export async function GET(request: Request) {
  try {
    const { input, headers } = await guardRequest(request, CONFIG);
    const { q, page, limit } = input;
    const reply = await callService(searchNominations, { query: q, page, limit }, (r) =>
      r.ok
        ? {
            data: {
              nominations: r.data.nominations,
              pagination: {
                page,
                limit,
                total: r.data.total,
                totalPages: Math.max(1, Math.ceil(r.data.total / limit)),
                hasMore: page * limit < r.data.total,
              },
            },
          }
        : { message: "Couldn't search nominations right now. Please try again." },
    );
    headers.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=30");
    return toResponse(ok(reply), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
