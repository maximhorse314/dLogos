import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";

const CatalystInterestSchema = z.object({
  name: z.string().min(1, "Name is required").max(200),
  email: z.string().email("Valid email is required"),
  organization: z.string().max(200).optional(),
  message: z.string().max(2000).optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  // Apply security for public submissions
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // Strict rate limiting
    cors: {
      enabled: true,
      allowCredentials: false,
      allowedHeaders: ["Content-Type"],
    },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  try {
    // Get campaign slug from URL
    const { slug } = req.query;
    if (!slug || typeof slug !== "string") {
      return res.status(400).json(errorResponse("Invalid campaign slug"));
    }

    const validationResult = CatalystInterestSchema.safeParse(req.body);

    if (!validationResult.success) {
      return res.status(400).json(errorResponse(validationResult.error.message));
    }

    const { name, email, organization, message } = validationResult.data;

    // Get the Slack webhook URL from environment variables
    const slackWebhookUrl = process.env.SLACK_FEEDBACK_WEBHOOK || process.env.NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK;

    if (!slackWebhookUrl) {
      console.warn("Slack webhook URL is not configured");
      return res.status(200).json(
        successResponse({
          message: "Interest recorded (Slack not configured)"
        })
      );
    }

    // Get request metadata
    const requestIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
    const referer = req.headers.referer || "unknown";

    // Prepare the message for Slack with rich formatting
    const formattedMessage = {
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: "New Catalyst Interest",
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
              text: `*Organization:*\n${organization || "N/A"}`
            },
            {
              type: "mrkdwn",
              text: `*Campaign:*\n${slug}`
            }
          ]
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Message:*\n${message || "No message provided"}`
          }
        },
        {
          type: "divider"
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*Time:*\n${new Date().toLocaleString()}`
            },
            {
              type: "mrkdwn",
              text: `*IP:*\n${typeof requestIp === "string" ? requestIp.split(",")[0] : requestIp}`
            }
          ]
        },
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: `Submitted from: ${referer}`
            }
          ]
        }
      ]
    };

    // Simple fallback message
    const simpleFallbackMessage = {
      text: `New Catalyst Interest: ${name} (${email}) - ${organization || "No org"} - Campaign: ${slug} - Message: "${message || "No message"}"`
    };

    console.log("Sending catalyst interest to Slack");

    try {
      // First try with the formatted message
      const slackResponse = await fetch(slackWebhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(formattedMessage),
      });

      if (!slackResponse.ok) {
        const responseText = await slackResponse.text();
        console.error(`Slack API error (${slackResponse.status}) with formatted message:`, responseText);

        // If the formatted message fails, try with a simple message
        console.log("Trying with simple fallback message");
        const fallbackResponse = await fetch(slackWebhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(simpleFallbackMessage),
        });

        if (!fallbackResponse.ok) {
          const fallbackResponseText = await fallbackResponse.text();
          console.error(`Slack API error (${fallbackResponse.status}) with fallback message:`, fallbackResponseText);
        } else {
          console.log("Successfully sent fallback message to Slack");
        }
      } else {
        console.log("Successfully sent formatted message to Slack");
      }
    } catch (slackError) {
      console.error("Error sending to Slack:", slackError);
      // Log the error but don't fail the request for the user
    }

    // Always respond with success to the client
    res.status(200).json(
      successResponse({
        message: "Interest submitted successfully"
      })
    );
  } catch (error) {
    console.error("Error processing catalyst interest:", error);
    res.status(500).json(errorResponse("Failed to process request"));
  }
}
