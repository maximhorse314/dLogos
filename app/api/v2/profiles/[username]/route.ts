import { AppError } from "@/lib/errors";
import { guardRequest, ok, preflight, routeHeaders, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { ProfileUsernameQuerySchema } from "@/schemas/profile";
import { getPerson } from "@/services/profiles";

/**
 * GET /api/v2/profiles/[username]: a person's public profile JSON (username, then X handle, then
 * slug; `services/profiles` `getPerson`), with the shows they host. Kept only for its two callers
 * not yet on the service (the Admin Hub's speaker seeding, the spin research script); the admin-only
 * PUT had no caller and is gone. Retire when they switch (docs/features/api/route-ledger.md).
 */
const CONFIG = {
  schema: ProfileUsernameQuerySchema,
  methods: ["GET"],
  cors: "public" as const,
  limit: { key: "/api/v2/profiles/[username]", max: 20 },
};

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

export async function GET(request: Request, { params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  try {
    const { input, headers } = await guardRequest(request, { ...CONFIG, raw: { username } });
    const { data: person } = await callService(getPerson, { identifier: input.username });
    if (!person) {
      const missing = new AppError("not_found");
      missing.userMessage = "Profile not found.";
      throw missing;
    }
    return toResponse(ok({ data: person }), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
