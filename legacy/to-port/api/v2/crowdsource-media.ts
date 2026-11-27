// this api is reserved for petition media submission

import type { NextApiRequest, NextApiResponse } from "next";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { ApiResponse } from "@/types/api";
import { mediaSubmissionSchema } from "@/schemas/media";
import { withApiSecurity } from "@/utils/apiSecurity";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Apply security for authenticated crowdsource media operations
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // Strict rate limiting for media uploads
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  try {
    const { userId } = req.body;
    const validationResult = mediaSubmissionSchema.safeParse(req.body);

    if (!validationResult.success) {
      const errorMessage = validationResult.error.errors
        .map(err => `${err.path.join(".")}: ${err.message}`)
        .join(", ");
      return res.status(400).json(errorResponse(`Validation error: ${errorMessage}`));
    }

    const {
      petitionId,
      petitionTitle,
      link,
      message,
      submitterName,
      submitterEmail
    } = validationResult.data;

    // Detect if this is a podcast or petition submission
    const isPodcastSubmission = petitionId === "podcast-page" || petitionId.startsWith("podcast-");
    const isValidUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(petitionId);
    const isPetitionSubmission = isValidUUID;

    // Get the Slack webhook URL from environment variables (fall back to feedback webhook)
    const webhookUrl = process.env.NEXT_PUBLIC_SLACK_MEDIA_WEBHOOK
      || process.env.SLACK_FEEDBACK_WEBHOOK
      || process.env.NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK;

    if (!webhookUrl) {
      console.error("Slack webhook URL for media submissions is not configured");
      return res.status(500).json(errorResponse("Server configuration error"));
    }

    // Format the message for Slack based on submission type
    let slackMessage: any;
    const submittedAt = new Date().toISOString();

    if (isPodcastSubmission) {
      slackMessage = {
        blocks: [
          {
            type: "header",
            text: {
              type: "plain_text",
              text: "🎧 New Podcast Clip Submission",
              emoji: true
            }
          },
          {
            type: "section",
            fields: [
              {
                type: "mrkdwn",
                text: `*Podcast:*\n${petitionTitle}`
              },
              {
                type: "mrkdwn",
                text: "*Submission Type:*\nPodcast Clip/Moment"
              }
            ]
          },
          {
            type: "section",
            fields: [
              {
                type: "mrkdwn",
                text: `*Submitted by:*\n${submitterName} (${submitterEmail})`
              },
              {
                type: "mrkdwn",
                text: `*Submitted at:*\n${new Date().toLocaleString()}`
              }
            ]
          },
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*Submitted Link:*\n<${link}|${link}>`
            }
          }
        ]
      };
    } else {
      // Original petition submission format
      slackMessage = {
        blocks: [
          {
            type: "header",
            text: {
              type: "plain_text",
              text: "📎 New Media Submission",
              emoji: true
            }
          },
          {
            type: "section",
            fields: [
              {
                type: "mrkdwn",
                text: `*Petition:*\n${petitionTitle}`
              },
              {
                type: "mrkdwn",
                text: `*Petition URL:*\n<https://dlogos.xyz/petitions/${petitionId}|View Petition>`
              }
            ]
          },
          {
            type: "section",
            fields: [
              {
                type: "mrkdwn",
                text: `*Submitted by:*\n${submitterName} (${submitterEmail})`
              },
              {
                type: "mrkdwn",
                text: `*Submitted at:*\n${new Date().toLocaleString()}`
              }
            ]
          },
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*Submitted Link:*\n<${link}|${link}>`
            }
          }
        ]
      };
    }

    // Add message if provided
    if (message && message.trim()) {
      slackMessage.blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${isPodcastSubmission ? "Why this clip is great:" : "Why this is relevant:"}*\n${message}`
        }
      });
    }

    // Add divider and context
    slackMessage.blocks.push(
      {
        type: "divider"
      } as any,
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `${isPodcastSubmission ? "Podcast" : "Petition"} ID: ${petitionId} | Submitter: ${submitterName}`
          }
        ]
      }
    );


    // Send the data to Slack
    const slackResponse = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(slackMessage),
    });

    if (!slackResponse.ok) {
      const errorText = await slackResponse.text();
      throw new Error(`Failed to send to Slack: ${slackResponse.status} - ${errorText}`);
    }

    // Return success response
    return res.status(200).json(successResponse({
      message: "Media submission sent successfully",
      petitionId,
      submitterName,
      userId,
      submissionType: isPodcastSubmission ? "podcast" : "petition"
    }));

  } catch (error) {
    console.error("Error processing media submission:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
} 
