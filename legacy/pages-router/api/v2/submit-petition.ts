import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { withApiSecurity } from "@/utils/apiSecurity";

type PetitionData = {
  name: string;
  email: string;
  speakers: string;
  facilitators: string;
  topic: string;
  why: string;
};

type ResponseData = {
  success: boolean;
  error: string | null;
  data: any | null;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  // Apply security for public petition submissions
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 3, windowMs: 60000 }, // Very strict rate limiting for submissions
    cors: {
      enabled: true,
      allowCredentials: false, // No credentials needed for submission
      allowedHeaders: ["Content-Type"],
    },
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed",
      data: null
    });
  }

  try {
    const { name, email, speakers, facilitators, topic, why } = req.body as PetitionData;

    // Validate required fields
    if (!name || !email || !speakers || !topic || !why) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields",
        data: null
      });
    }

    // Get the Slack webhook URL from environment variables
    const webhookUrl = process.env.NEXT_PUBLIC_SLACK_START_PETITION_WEBHOOK;
    
    if (!webhookUrl) {
      console.error("SLACK_WEBHOOK_URL environment variable is not defined");
      return res.status(500).json({
        success: false,
        error: "Server configuration error",
        data: null
      });
    }

    // Format the message for Slack
    const slackMessage = {
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: "New Petition Submission",
            emoji: true
          }
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*Name:*\n${name}`
            },
            {
              type: "mrkdwn",
              text: `*Email:*\n${email}`
            }
          ]
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*Proposed Speakers:*\n${speakers}`
            },
            {
              type: "mrkdwn",
              text: `*Topic:*\n${topic}`
            }
          ]
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*Proposed Facilitators (optional):*\n${facilitators || "None specified"}`
            },
            {
              type: "mrkdwn",
              text: `*Why This Matters:*\n${why}`
            }
          ]
        },
        {
          type: "divider"
        },
        {
          type: "actions",
          block_id: "petition_actions",
          elements: [
            {
              type: "button",
              text: {
                type: "plain_text",
                text: "✅ Approve",
                emoji: true
              },
              style: "primary",
              value: `approve_petition_${Date.now()}_${name.replace(/\s+/g, "_")}`,
              action_id: "approve_petition"
            },
            {
              type: "button",
              text: {
                type: "plain_text",
                text: "❌ Reject",
                emoji: true
              },
              style: "danger",
              value: `reject_petition_${Date.now()}_${name.replace(/\s+/g, "_")}`,
              action_id: "reject_petition"
            }
          ]
        },
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: `Submitted at: ${new Date().toLocaleString()}`
            }
          ]
        }
      ],
      // Include metadata for easier processing in the interactive endpoint
      metadata: {
        petition_id: `petition_${Date.now()}`,
        submitter_name: name,
        submitter_email: email
      }
    };

    // Send the data to Slack
    const slackResponse = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(slackMessage),
    });

    if (!slackResponse.ok) {
      throw new Error(`Failed to send to Slack: ${slackResponse.statusText}`);
    }

    // Return success response
    return res.status(200).json({
      success: true,
      data: { message: "Petition submitted successfully" }
    });
  } catch (error) {
    console.error("Error submitting petition:", error);
    return res.status(500).json({
      success: false,
      error: "submit_petition_failed",
      message: "Couldn't submit your petition. Please try again.",
      data: null
    });
  }
} 
