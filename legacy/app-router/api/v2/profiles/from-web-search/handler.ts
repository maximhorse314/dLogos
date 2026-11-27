import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { errorResponse } from "@/utils/apiHelpers";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { mintProfileFromWebSearch } from "@/services/webPeopleSearch/mint";

// Wiki + image fetch (8s timeout) + storage upload + ES index can exceed the
// default function timeout; creation must not be killed mid-flight.
export const config = { maxDuration: 60 };

export const BodySchema = z.object({
  search_id: z.string().uuid(),
  person_key: z.string().min(8).max(64),
  force: z.boolean().optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED !== "true") {
    return res.status(503).json(
      errorResponse("web_people_search_disabled", "Web search is currently unavailable."),
    );
  }

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(errorResponse("invalid_body", "That request wasn't valid — please search again."));
  }
  const { search_id, person_key, force } = parsed.data;
  return sendServiceResult(res, await mintProfileFromWebSearch(createBackendServiceRoleClient(), { searchId: search_id, personKey: person_key, force }));
}
