import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { withApiSecurity } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { subscribeToNewsletter, type NewsletterSubscribeInput } from "@/services/newsletterService";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Apply security for public newsletter subscriptions
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // Rate limiting for subscriptions
    cors: {
      enabled: true,
      allowCredentials: false,
      allowedHeaders: ["Content-Type"],
    },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed",
    });
  }

  const { email, firstName, lastName } = (req.body ?? {}) as Partial<NewsletterSubscribeInput>;
  return sendServiceResult(res, await subscribeToNewsletter({ email: email ?? "", firstName, lastName }));
}
