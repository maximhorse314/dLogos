import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Slack webhook URL - reuse the existing podcast nomination webhook
const SLACK_WEBHOOK_URL = Deno.env.get("SLACK_PODCAST_NOMINATION_VOTES_WEBHOOK_URL");

// Define Slack block types
type SlackBlock = HeaderBlock | SectionBlock | DividerBlock | ContextBlock;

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

type SignatureRecord = {
  id: string;
  podcast_id: string;
  x_handle: string;
  signer_id: string | null;
  first_name: string;
  last_name: string;
  email: string;
  display_name: string | null;
  is_public: boolean;
  comment: string | null;
  invite_code: string;
  referrer_code: string | null;
  signature_number: number;
  created_at: string;
};

type Payload = {
  type: string;
  table: string;
  schema: string;
  record: SignatureRecord;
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
  signature_count: number;
  referrer_name: string | null;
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

Deno.serve(async (req) => {
  try {
    const payload: Payload = await req.json();

    console.log("Received payload:", JSON.stringify(payload, null, 2));

    // Only proceed if this is related to nomination_signatures
    if (payload.table !== "nomination_signatures") {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Not a nomination_signatures event",
          data: null
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Only send Slack notifications on production
    if ((payload.environment || "production") !== "production") {
      console.log(`Skipping nomination signature Slack notification for environment: ${payload.environment}`);
      return new Response(
        JSON.stringify({
          success: true,
          message: "Slack notification skipped for non-production environment",
          error: null,
          data: { skipped: true, environment: payload.environment ?? null }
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

    // Build signer information
    const signerName = `${payload.record.first_name} ${payload.record.last_name}`.trim();
    const displayInfo = payload.record.is_public
      ? payload.record.display_name || signerName
      : "Anonymous";

    // Build nominee information
    const nomineeParts: string[] = [];
    if (payload.nominee_data.first_name || payload.nominee_data.last_name) {
      nomineeParts.push(
        `${payload.nominee_data.first_name || ""} ${payload.nominee_data.last_name || ""}`.trim()
      );
    }
    nomineeParts.push(`(${payload.nominee_data.x_handle})`);
    const nomineeInfo = nomineeParts.join(" ");

    // Build URL
    const baseUrl = getBaseUrl(payload.environment);
    const nominationUrl = `${baseUrl}/podcasts/${payload.podcast_data.slug}/guests/${payload.nominee_data.x_handle.replace("@", "")}`;

    // Determine header text
    const isFirstSignature = payload.signature_count === 1;
    const headerText = isFirstSignature
      ? "🎉 New Nomination Petition Started!"
      : "✍️ New Petition Signature";

    const blocks: SlackBlock[] = [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: headerText,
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
            text: `*Signature #:*\n${payload.record.signature_number} of ${payload.signature_count}`
          },
          {
            type: "mrkdwn",
            text: `*Signed on:*\n${formattedDate} at ${formattedTime} PST`
          }
        ]
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Signer:*\n${displayInfo}`
          },
          {
            type: "mrkdwn",
            text: `*Email:*\n${payload.record.email}`
          }
        ]
      }
    ];

    // Add referral info if present
    if (payload.record.referrer_code && payload.referrer_name) {
      blocks.push({
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Referred by:*\n${payload.referrer_name}`
          },
          {
            type: "mrkdwn",
            text: `*Referral Code:*\n${payload.record.referrer_code}`
          }
        ]
      });
    }

    // Add comment if present
    if (payload.record.comment?.trim()) {
      blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Comment:*\n${payload.record.comment}`
        }
      });
    }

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
            text: `Signature ID: ${payload.record.id} | Invite Code: ${payload.record.invite_code}`
          }
        ]
      },
      {
        type: "divider"
      }
    );

    const slackMessage = {
      text: headerText,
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
          signature_id: payload.record.id,
          signature_number: payload.record.signature_number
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
