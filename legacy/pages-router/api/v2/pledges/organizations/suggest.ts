import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { createOrganizationSuggestion } from "@/lib/pledging/service";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";

const OrganizationSuggestionSchema = z.object({
  organization_name: z.string().min(1, "Organization name is required"),
  website_url: z.string().url("Website must be a valid URL"),
  reason: z.string().optional(),
  podcast_id: z.string().uuid().optional(),
  podcast_name: z.string().optional(),
  guest_name: z.string().optional(),
  x_handle: z.string().optional(),
});

function getRequestIp(req: NextApiRequest) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") {
    return forwarded.split(",")[0]?.trim() ?? "unknown";
  }
  return req.socket.remoteAddress ?? "unknown";
}

async function postToSlack(req: NextApiRequest, payload: z.infer<typeof OrganizationSuggestionSchema>) {
  const webhookUrl = process.env.SLACK_FEEDBACK_WEBHOOK || process.env.NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK;
  if (!webhookUrl) {
    return;
  }

  const message = {
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: "🏛️ Organization Suggestion",
          emoji: true,
        },
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Organization:*\n${payload.organization_name}`,
          },
          {
            type: "mrkdwn",
            text: `*Website:*\n${payload.website_url}`,
          },
        ],
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Reason:*\n${payload.reason || "No reason provided"}`,
        },
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Podcast:*\n${payload.podcast_name || "Unknown"}`,
          },
          {
            type: "mrkdwn",
            text: `*Guest:*\n${payload.guest_name || payload.x_handle || "Unknown"}`,
          },
        ],
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*IP:*\n${getRequestIp(req)}`,
          },
          {
            type: "mrkdwn",
            text: `*User Agent:*\n${(req.headers["user-agent"] || "unknown").toString().slice(0, 100)}`,
          },
        ],
      },
    ],
  };

  await fetch(webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(message),
  });
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 5, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const validation = OrganizationSuggestionSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json(errorResponse(validation.error.issues.map((issue) => issue.message).join(", ")));
  }

  const payload = validation.data;
  const supabase = createBackendServiceRoleClient();
  let profileId: string | null = null;

  try {
    profileId = await getAuthenticatedProfileId(req);
  } catch {
    profileId = null;
  }

  try {
    const suggestion = await createOrganizationSuggestion(supabase, profileId, {
      ...payload,
      podcastId: payload.podcast_id ?? null,
      xHandle: payload.x_handle,
    });

    try {
      await postToSlack(req, payload);
      await supabase
        .from("organization_suggestions")
        .update({ slack_notified_at: new Date().toISOString() })
        .eq("id", suggestion.id);
    } catch (slackError) {
      console.warn("Failed to post organization suggestion to Slack:", slackError);
    }

    return res.status(200).json(
      successResponse({
        id: suggestion.id,
        status: suggestion.status,
      })
    );
  } catch (error) {
    console.error("Failed to submit organization suggestion:", error);
    return res.status(500).json(errorResponse("Failed to submit organization suggestion"));
  }
}
