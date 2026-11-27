import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { FeedbackSchema } from "@/schemas/feedback";
import { withApiSecurity } from "@/utils/apiSecurity";
import { storeFeedbackViaSupabase } from "@/services/feedback";

const NOT_SENT = "We couldn't send your feedback. Please try again.";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  // Apply security for public feedback submissions
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // Strict rate limiting for feedback
    cors: {
      enabled: true,
      allowCredentials: false, // No credentials needed for feedback
      allowedHeaders: ["Content-Type"],
    },
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(
      errorResponse("Method not allowed")
    );
  }

  try {
    const validationResult = FeedbackSchema.safeParse(req.body);
    
    if (!validationResult.success) {
      return res.status(400).json(
        errorResponse(validationResult.error.message)
      );
    }
    
    const { rating, comment, pageUrl, userAgent, userDetails } = validationResult.data;

    // The row (services/feedback) and the Slack message: the feedback is in when either took it,
    // and the request fails, with a message, only when neither did (as the marketing inquiries).
    const stored = (
      await storeFeedbackViaSupabase(createBackendSupabaseClient(req), {
        profileId: userDetails?.userId || null,
        rating,
        comment: comment || null,
        metadata: {
          pageUrl,
          userAgent,
          timestamp: new Date().toISOString(),
          ip: req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown",
          referer: req.headers.referer || "unknown",
        },
      })
    ).body.success;

    // Get the Slack webhook URL from environment variables
    // Use NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK as backup if SLACK_FEEDBACK_WEBHOOK is not set
    const slackWebhookUrl = process.env.SLACK_FEEDBACK_WEBHOOK || process.env.NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK;

    if (!slackWebhookUrl) {
      console.warn("Slack webhook URL is not configured");
      if (!stored) return res.status(500).json(errorResponse("feedback_not_stored", NOT_SENT));
      return res.status(200).json(successResponse({ message: "Feedback recorded successfully" }, "Thanks for your feedback!"));
    }

    console.log("Using webhook URL:", slackWebhookUrl.substring(0, 30) + "...");

    // Get request metadata
    const timestamp = new Date().toISOString();
    const requestIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
    const referer = req.headers.referer || "unknown";
    const ua = req.headers["user-agent"] || userAgent || "unknown";
    const submitPageUrl = pageUrl || referer;

    // Create emoji indicator based on rating
    const ratingEmoji = getRatingEmoji(rating);

    // Format user info if available
    const userInfoText = userDetails ? 
      `*User:* ${userDetails.firstName || ""} ${userDetails.lastName || ""} (${userDetails.email || "no email"})` : 
      "*User:* Anonymous";

    // Prepare user sections for formatted message
    const userBlock = userDetails ? 
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: userInfoText
          },
          {
            type: "mrkdwn",
            text: `*User ID:* ${userDetails.userId || "unknown"}`
          }
        ]
      } : 
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: "*User:* Anonymous visitor"
        }
      };

    // Prepare the message for Slack with rich formatting
    const formattedMessage = {
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: `${ratingEmoji} New Feedback Received`,
            emoji: true
          }
        },
        userBlock,
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*Rating:*\n${rating}/5 ${ratingEmoji}`
            },
            {
              type: "mrkdwn",
              text: `*Time:*\n${new Date().toLocaleString()}`
            }
          ]
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Comment:*\n${comment || "No comment provided"}`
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
              text: `*Page:*\n${submitPageUrl}`
            },
            {
              type: "mrkdwn",
              text: `*IP:*\n${typeof requestIp === "string" ? requestIp.split(",")[0] : requestIp}`
            }
          ]
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*User Agent:*\n\`${ua.substring(0, 100)}${ua.length > 100 ? "..." : ""}\``
          }
        }
      ]
    };

    // Simple fallback message (in case the block format is causing issues)
    const userInfoSimple = userDetails ? 
      `from ${userDetails.firstName || ""} ${userDetails.lastName || ""} (${userDetails.email || "no email"})` : 
      "from anonymous user";

    const simpleFallbackMessage = {
      text: `New Feedback (${rating}/5 ${ratingEmoji}): "${comment || "No comment"}" - ${userInfoSimple} - ${submitPageUrl}`
    };

    console.log("Sending formatted message to Slack:", JSON.stringify(formattedMessage, null, 2));

    let posted = true;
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
        console.log("Trying with simple fallback message:", simpleFallbackMessage);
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
          throw new Error(`Slack API returned ${fallbackResponse.status}: ${fallbackResponseText}`);
        } else {
          console.log("Successfully sent fallback message to Slack");
        }
      } else {
        console.log("Successfully sent formatted message to Slack");
      }
    } catch (slackError) {
      console.error("Error sending to Slack:", slackError);
      posted = false;
    }

    if (!stored && !posted) {
      console.error("[feedback] neither the table nor Slack took it");
      return res.status(500).json(errorResponse("feedback_not_stored", NOT_SENT));
    }
    res.status(200).json(successResponse({ message: "Feedback recorded successfully" }, "Thanks for your feedback!"));
  } catch (error) {
    console.error("Error processing feedback:", error);
    // Don't expose the error details to the client
    res.status(500).json(
      errorResponse("Failed to process feedback")
    );
  }
}

function getRatingEmoji(rating: number): string {
  switch(rating) {
    case 1: return "😡";
    case 2: return "🙁";
    case 3: return "😐";
    case 4: return "🙂";
    case 5: return "😊";
    default: return "⭐";
  }
} 
