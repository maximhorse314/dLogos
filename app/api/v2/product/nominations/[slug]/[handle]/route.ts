import { z } from "zod";
import { guardRequest, ok, preflight, routeHeaders, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { SITE_URL } from "@/lib/seo";
import { nominationSnapshot } from "@/services/admin/product";

/**
 * GET /api/v2/product/nominations/:slug/:handle: the orchestrator's snapshot of a pair for its Attio
 * "Campaign" records (podcast, nominee, totals, the page URL). Server to server: `Authorization:
 * Bearer <PRODUCT_API_KEY>`, no CORS, no origin or bot check. Kept: an outside caller (route ledger).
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
    const reply = await callService(nominationSnapshot, { ...input, origin: SITE_URL });
    return toResponse(ok(reply), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
