// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/share-card-cta 404s. Its logic lives in services/appConfig readShareCardCtaConfig and saveShareCardCta, called in process by shareCardCtaAction and saveShareCardCtaAction (app/_shared/admin/hubActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/lib/api/adminGate";
import { getShareCardCta, SHARE_CARD_CTA_KEY } from "@/services/appConfig";
import { ShareCardCtaConfigSchema } from "@/schemas/shareCardCta";
import { CANDIDATE_LABEL } from "@/lib/share-templates/shared/types";

/**
 * GET / PUT /api/v2/admin/share-card-cta
 *
 * The site-wide share-card CTA config: global defaults + per-template overrides,
 * one `app_configs` row. The PUT validates with the reader's schema and rejects a
 * template key that is not a real card family, so a typo cannot be stored as a
 * template nobody can see or clear.
 */
async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET", "PUT"] });
  if (!gate) return;

  try {
    if (req.method === "GET") {
      const config = await getShareCardCta(gate.serviceClient);
      return res.status(200).json(successResponse({ config }));
    }

    const parsed = ShareCardCtaConfigSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const fields = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      return res.status(400).json(errorResponse(`invalid_config: ${fields}`, "Those CTA settings aren't valid."));
    }
    const unknown = Object.keys(parsed.data.templates).filter((k) => !(k in CANDIDATE_LABEL));
    if (unknown.length) {
      return res.status(400).json(errorResponse(`unknown_template: ${unknown.join(", ")}`, "That template doesn't exist."));
    }
    // Templates with nothing set are dropped, so the row only carries real overrides.
    const templates = Object.fromEntries(Object.entries(parsed.data.templates).filter(([, v]) => Object.keys(v).length > 0));
    const config = { defaults: parsed.data.defaults, templates };

    const { error } = await gate.serviceClient
      .from("app_configs")
      .upsert({ key: SHARE_CARD_CTA_KEY, value: JSON.stringify(config) }, { onConflict: "key" });
    if (error) throw new Error(error.message);

    return res.status(200).json(successResponse({ config }, "CTA settings saved."));
  } catch (error) {
    console.error("[admin/share-card-cta] failed:", error instanceof Error ? error.message : "unknown");
    return res.status(500).json(errorResponse("share_card_cta_failed", "Couldn't save the CTA settings."));
  }
}

export default handler;
