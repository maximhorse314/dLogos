import type { NextApiRequest, NextApiResponse } from "next";
import {
  N8N_WEBHOOK_ROUTES,
  N8nWebhookKey,
  resolveN8nWebhookPath,
} from "@/lib/n8n";
import { withApiSecurity } from "@/utils/apiSecurity";
import { errorResponse, successResponse } from "@/utils/apiHelpers";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) {
    return;
  }

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const { key, payload } = req.body ?? {};

  if (typeof key !== "string" || !(key in N8N_WEBHOOK_ROUTES)) {
    return res
      .status(400)
      .json(errorResponse("Invalid or missing webhook key."));
  }

  const webhookHost = process.env.N8N_WEBHOOK_HOST;
  const webhookSecret = process.env.N8N_WEBHOOK_SECRET_KEY;

  if (!webhookHost || !webhookSecret) {
    return res
      .status(500)
      .json(errorResponse("N8N webhook configuration is missing."));
  }

  const sanitizedHost = webhookHost.replace(/\/$/, "");
  const typedKey = key as N8nWebhookKey;
  const endpoint = `${sanitizedHost}/${resolveN8nWebhookPath(typedKey)}`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authentication: `Bearer ${webhookSecret}`,
      },
      body: JSON.stringify(payload ?? {}),
    });

    const rawBody = await response.text();
    const parsedBody = rawBody.length ? safeJsonParse(rawBody) : null;

    if (!response.ok) {
      console.error("[n8n/webhook] upstream webhook returned non-OK", response.status, parsedBody);
      return res
        .status(response.status)
        .json(errorResponse("webhook_request_failed", "Webhook request failed."));
    }

    return res.status(200).json(successResponse(parsedBody ?? null));
  } catch (error) {
    console.error("N8N webhook request failed:", error);
    return res.status(500).json(
      errorResponse("webhook_trigger_failed", "Failed to trigger webhook."),
    );
  }
}

function safeJsonParse(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

