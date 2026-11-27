import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Slack webhook URL for media submissions
const SLACK_WEBHOOK_URL = Deno.env.get("SLACK_NOMINATION_MEDIA_WEBHOOK_URL") ||
  Deno.env.get("SLACK_PODCAST_NOMINATION_VOTES_WEBHOOK_URL");

// Define Slack block types
type SlackBlock = HeaderBlock | SectionBlock | DividerBlock | ContextBlock | ActionsBlock;

type HeaderBlock = {
  type: "header";
  text: {
    type: "plain_text";
    text: string;
    emoji?: boolean;
  };
};

type SectionBlock = {
  type: "section";
  text?: {
    type: "mrkdwn" | "plain_text";
    text: string;
    emoji?: boolean;
  };
  fields?: {
    type: "mrkdwn" | "plain_text";
    text: string;
  }[];
  accessory?: {
    type: "button";
    text: {
      type: "plain_text";
      text: string;
      emoji?: boolean;
    };
    url: string;
    action_id: string;
  };
};

type DividerBlock = {
  type: "divider";
};

type ContextBlock = {
  type: "context";
  elements: {
    type: "mrkdwn";
    text: string;
  }[];
};

type ActionsBlock = {
  type: "actions";
  elements: {
    type: "button";
    text: {
      type: "plain_text";
      text: string;
      emoji?: boolean;
    };
    url?: string;
    style?: "primary" | "danger";
    action_id: string;
  }[];
};

type MediaRecord = {
  id: string;
  podcast_id: string;
  x_handle: string;
  asset_url: string;
  description: string | null;
  status: string;
  media_type: string | null;
  platform: string | null;
  creator_id: string | null;
  created_at: string;
};

type Payload = {
  type: string;
  table: string;
  schema: string;
  record: MediaRecord;
  old_record?: MediaRecord;
  podcast_data: {
    id: string;
    name: string;
    slug: string;
  };
  nominee_data: {
    x_handle: string;
    first_name: string | null;
    last_name: string | null;
  };
  submitter_data: {
    email: string | null;
    first_name: string | null;
    last_name: string | null;
  } | null;
  environment: string;
};

// Build base URL based on environment
function getBaseUrl(environment: string): string {
  switch (environment) {
    case "production":
      return "https://dlogos.xyz";
    case "testnet":
      return "https://testnet.dlogos.xyz";
    default:
      return "http://localhost:3000";
  }
}

// Get platform display name
function getPlatformName(platform: string | null, mediaType: string | null): string {
  if (platform) {
    const platformNames: Record<string, string> = {
      twitter: "X (Twitter)",
      youtube: "YouTube",
      tiktok: "TikTok",
      instagram: "Instagram",
      reddit: "Reddit",
      discord: "Discord",
      news: "News Article"
    };
    return platformNames[platform] || platform;
  }
  if (mediaType) {
    const typeNames: Record<string, string> = {
      tweet: "X (Twitter)",
      youtube: "YouTube",
      tiktok: "TikTok",
      instagram: "Instagram",
      reddit: "Reddit",
      discord: "Discord",
      article: "Article",
      link: "Link"
    };
    return typeNames[mediaType] || mediaType;
  }
  return "Link";
}

Deno.serve(async (req) => {
  try {
    const payload: Payload = await req.json();

    console.log("Received payload:", JSON.stringify(payload, null, 2));

    // Only proceed if this is related to podcast_nomination_media
    if (payload.table !== "podcast_nomination_media") {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Not a podcast_nomination_media event",
          data: null
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    if (!SLACK_WEBHOOK_URL) {
      console.error("SLACK_WEBHOOK_URL not configured");
      return new Response(
        JSON.stringify({
          success: false,
          error: "Slack webhook not configured",
          data: null
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Format the date/time
    const eventTime = new Date(payload.record.created_at);
    const formattedDate = eventTime.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "America/Los_Angeles"
    });
    const formattedTime = eventTime.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Los_Angeles"
    });

    // Build nominee information
    const nomineeParts: string[] = [];
    if (payload.nominee_data.first_name || payload.nominee_data.last_name) {
      nomineeParts.push(
        `${payload.nominee_data.first_name || ""} ${payload.nominee_data.last_name || ""}`.trim()
      );
    }
    nomineeParts.push(`(${payload.nominee_data.x_handle})`);
    const nomineeInfo = nomineeParts.join(" ");

    // Build submitter information
    let submitterInfo = "Unknown";
    if (payload.submitter_data) {
      const parts: string[] = [];
      if (payload.submitter_data.first_name || payload.submitter_data.last_name) {
        parts.push(
          `${payload.submitter_data.first_name || ""} ${payload.submitter_data.last_name || ""}`.trim()
        );
      }
      if (payload.submitter_data.email) {
        parts.push(`(${payload.submitter_data.email})`);
      }
      if (parts.length > 0) {
        submitterInfo = parts.join(" ");
      }
    }

    // Build URL
    const baseUrl = getBaseUrl(payload.environment);
    const nominationUrl = `${baseUrl}/podcasts/${payload.podcast_data.slug}/guests/${payload.nominee_data.x_handle.replace("@", "")}`;

    // Determine header based on operation type
    let headerText: string;
    let headerEmoji: string;

    if (payload.type === "INSERT" && payload.record.status === "pending") {
      headerText = "New Media Submission (Pending Review)";
      headerEmoji = "📎";
    } else if (payload.type === "INSERT") {
      headerText = "New Media Added";
      headerEmoji = "📎";
    } else if (payload.type === "UPDATE" && payload.old_record?.status === "pending" && payload.record.status === "approved") {
      headerText = "Media Approved";
      headerEmoji = "✅";
    } else if (payload.type === "UPDATE" && payload.old_record?.status === "pending" && payload.record.status === "rejected") {
      headerText = "Media Rejected";
      headerEmoji = "❌";
    } else {
      headerText = "Media Updated";
      headerEmoji = "📝";
    }

    const platformName = getPlatformName(payload.record.platform, payload.record.media_type);

    const blocks: SlackBlock[] = [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: `${headerEmoji} ${headerText}`,
          emoji: true
        }
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Podcast:*\n${payload.podcast_data.name}`
          },
          {
            type: "mrkdwn",
            text: `*Guest Nominee:*\n${nomineeInfo}`
          }
        ]
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Platform:*\n${platformName}`
          },
          {
            type: "mrkdwn",
            text: `*Status:*\n${payload.record.status.charAt(0).toUpperCase() + payload.record.status.slice(1)}`
          }
        ]
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Media URL:*\n<${payload.record.asset_url}|View Media>`
        }
      }
    ];

    // Add description if present
    if (payload.record.description?.trim()) {
      blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Description:*\n${payload.record.description}`
        }
      });
    }

    // Add submitter info
    blocks.push({
      type: "section",
      fields: [
        {
          type: "mrkdwn",
          text: `*Submitted by:*\n${submitterInfo}`
        },
        {
          type: "mrkdwn",
          text: `*Submitted on:*\n${formattedDate} at ${formattedTime} PST`
        }
      ]
    });

    // Add nomination page link
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Nomination Page:*\n<${nominationUrl}|View Nomination>`
      }
    });

    // Add context and divider
    blocks.push(
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `Media ID: ${payload.record.id} | Type: ${payload.record.media_type || "link"}`
          }
        ]
      },
      {
        type: "divider"
      }
    );

    const slackMessage = {
      text: `${headerEmoji} ${headerText}`,
      blocks
    };

    // Send the message to Slack
    const slackResponse = await fetch(SLACK_WEBHOOK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(slackMessage)
    });

    if (!slackResponse.ok) {
      const errorText = await slackResponse.text();
      throw new Error(`Slack API error: ${slackResponse.status} - ${errorText}`);
    }

    return new Response(
      JSON.stringify({
        success: true,
        error: null,
        data: {
          message: "Slack notification sent successfully",
          media_id: payload.record.id
        }
      }),
      {
        headers: { "Content-Type": "application/json" }
      }
    );
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : "Unknown error";
    console.error(`Unhandled error: ${error}`);
    return new Response(
      JSON.stringify({
        success: false,
        error,
        data: null
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" }
      }
    );
  }
});
