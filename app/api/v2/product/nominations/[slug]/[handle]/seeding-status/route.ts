import { z } from "zod";
import { guardRequest, ok, preflight, routeHeaders, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { nominationSeedingStatus } from "@/services/admin/product";

/**
 * GET /api/v2/product/nominations/:slug/:handle/seeding-status: which sections of a nomination page
 * are seeded, for the orchestrator (the Admin Hub's checklist, `seedingStatus`). Server to server:
 * `Authorization: Bearer <PRODUCT_API_KEY>`. A pair with nothing seeded answers every section false.
 */
const CONFIG = {
  schema: z.object({ slug: z.string().trim().min(1).max(300), handle: z.string().trim().min(1).max(100) }),
  methods: ["GET"],
  auth: "apiKey" as const,
  apiKey: { header: "authorization", env: "PRODUCT_API_KEY" },
  cors: false,
  origin: false,
  bots: false,
};

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

export async function GET(request: Request, { params }: { params: Promise<{ slug: string; handle: string }> }) {
  // The route params are read before the `try` (docs/features/api/playbook.md, traps).
  const raw = await params;
  try {
    const { input, headers } = await guardRequest(request, { ...CONFIG, raw });
    const reply = await callService(nominationSeedingStatus, input, (r) =>
      r.ok
        ? { data: { sections: r.data.sections.map((s) => ({ name: s.id, seeded: s.seeded, last_seeded_at: null })), last_seeded_at: r.data.lastSeededAt } }
        : {},
    );
    return toResponse(ok(reply), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
