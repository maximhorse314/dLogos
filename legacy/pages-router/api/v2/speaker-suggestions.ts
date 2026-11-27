import type { NextApiRequest, NextApiResponse } from "next";
import { errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { sendSpeakerSuggestion } from "@/services/suggestions";
import { z } from "zod";

const SpeakerSuggestionSchema = z.object({
  speakerName: z.string().min(1, "Speaker name is required"),
  xHandle: z.string().optional(),
  instagramHandle: z.string().optional(),
  tiktokHandle: z.string().optional(),
  linkedinHandle: z.string().optional(),
  redditHandle: z.string().optional(),
  youtubeHandle: z.string().optional(),
  reason: z.string().optional(),
  pageUrl: z.string().optional(),
  userAgent: z.string().optional(),
  userDetails: z.object({
    userId: z.string().optional(),
    email: z.string().optional(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
  }).nullable().optional(),
});

/** The Pages Router's speaker suggestion modal; the browse pages use a Server Action over the same service. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    cors: { enabled: true, allowCredentials: false, allowedHeaders: ["Content-Type"] },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  if (req.method !== "POST") return res.status(405).json(errorResponse("Method not allowed"));

  const parsed = SpeakerSuggestionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(errorResponse(parsed.error.message));
  const { pageUrl, userAgent, userDetails, ...input } = parsed.data;
  const user = userDetails
    ? { userId: userDetails.userId ?? "", email: userDetails.email ?? "", firstName: userDetails.firstName ?? "", lastName: userDetails.lastName ?? "" }
    : null;
  const ip = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
  const result = await sendSpeakerSuggestion(input, {
    pageUrl: pageUrl || req.headers.referer || "unknown",
    ip: typeof ip === "string" ? ip : ip[0] ?? "unknown",
    userAgent: req.headers["user-agent"] || userAgent || "unknown",
    user,
  });
  return sendServiceResult(res, result);
}
