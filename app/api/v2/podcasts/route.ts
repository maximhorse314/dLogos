import { z } from "zod";
import { guardRequest, ok, preflight, routeHeaders, toResponse, type RouteGuardConfig } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { searchPodcasts } from "@/services/search";

/**
 * GET /api/v2/podcasts?search= — the podcast typeahead (the shell's ⌘K, Spin, the profile's
 * add-a-favorite dialog, the podcast pickers). A GET route by design: a typeahead fires per
 * keystroke, and Server Actions run one at a time (docs/playbooks/actions.md §6). The list, slug
 * and featured modes and POST/PATCH are retired (legacy/app-router/api/v2/podcasts/handler.ts).
 * Only an Elasticsearch answer is cached at the edge; the database fallback is not.
 */

const Query = z.object({
  search: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .transform((value) => {
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }),
  category: z.string().min(1).max(50).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
});

const CONFIG: RouteGuardConfig<typeof Query> = {
  schema: Query,
  methods: ["GET"],
  cors: "public",
  origin: false,
  bots: false,
  limit: { key: "/api/v2/podcasts", max: 60 },
  messages: { invalid_input: "Type something to search for." },
};

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

export async function GET(request: Request) {
  try {
    const { input, headers } = await guardRequest(request, CONFIG);
    const { search, category, page, limit } = input;
    const reply = await callService(searchPodcasts, { query: search, category, page, limit }, (r) =>
      r.ok ? { data: { podcasts: r.data.podcasts, pagination: { page, limit, total: r.data.total }, source: r.data.source } } : {},
    );
    const { source, ...data } = reply.data;
    if (source === "elasticsearch") headers.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=30");
    return toResponse(ok({ data, message: reply.message }), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
