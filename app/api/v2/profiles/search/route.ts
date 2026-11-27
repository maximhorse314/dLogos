import { guardRequest, ok, preflight, routeHeaders, toResponse, type RouteGuardConfig } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { SearchProfilesSchema } from "@/schemas/profile";
import { searchSpeakers } from "@/services/search";

/**
 * GET /api/v2/profiles/search — the speaker typeahead (the shell's ⌘K, the speaker pickers, the
 * transcript's speaker lookups). A GET route by design: per keystroke and bursty
 * (docs/playbooks/actions.md §6). A plain search over `services/search` `searchSpeakers`: it never
 * creates a profile (a person not on dLogos is found through the web-people search). Only an
 * Elasticsearch answer is edge-cached. `skipAutoCreate` is still accepted and means nothing.
 */

const CONFIG: RouteGuardConfig<typeof SearchProfilesSchema> = {
  schema: SearchProfilesSchema,
  methods: ["GET"],
  cors: "public",
  origin: false,
  bots: false,
  limit: { key: "/api/v2/profiles/search", max: 60 },
  messages: { invalid_input: "Type a name or an X handle to search." },
};

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

export async function GET(request: Request) {
  try {
    const { input, headers } = await guardRequest(request, CONFIG);
    const { name, x_handle, is_kol, page, limit } = input;
    const reply = await callService(searchSpeakers, { name, xHandle: x_handle, isKol: is_kol, page, limit }, (r) => (r.ok ? { data: r.data } : {}));
    if (reply.data.source === "elasticsearch") headers.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=30");
    return toResponse(ok({ data: reply.data.profiles }), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
