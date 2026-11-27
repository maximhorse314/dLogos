// DEPRECATED (architecture v2, 2026-10-12): replaced by server-drawn share cards (services/shareImages). Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withApiSecurity } from "@/utils/apiSecurity";
import { errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { substitute } from "@/legacy/pages-router/share-images/lib/admin-share-cards/substitute";
import { buildZodSchemaFromBindings } from "@/legacy/pages-router/share-images/lib/admin-share-cards/buildZodSchema";
import type { Binding } from "@/legacy/pages-router/share-images/lib/admin-share-cards/types";

const UUID = z.string().uuid();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: false,
    allowPublicRead: true,
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  if (req.method !== "POST") return res.status(405).json(errorResponse("Method not allowed"));

  const idResult = UUID.safeParse(req.query.id);
  if (!idResult.success) return res.status(400).json(errorResponse("Invalid id"));

  const supabase = createBackendSupabaseClient(req);
  const { data, error } = await supabase
    .from("share_card_templates")
    .select("html, bindings")
    .eq("id", idResult.data)
    .eq("is_public", true)
    .is("archived_at", null)
    .single();
  if (error || !data) return res.status(404).json(errorResponse("Not found"));

  const bindings = data.bindings as Binding[];
  const propsSchema = buildZodSchemaFromBindings(bindings);

  const body = (req.body ?? {}) as { props?: unknown };
  const propsResult = propsSchema.safeParse(body.props ?? {});
  if (!propsResult.success) {
    return res.status(400).json(errorResponse(`Invalid props: ${propsResult.error.message}`));
  }

  const html = substitute(data.html, bindings, propsResult.data as Record<string, unknown>);
  res.status(200).setHeader("Content-Type", "text/html; charset=utf-8").send(html);
}
