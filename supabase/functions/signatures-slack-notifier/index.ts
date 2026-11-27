import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Slack webhook URL
const SLACK_WEBHOOK_URL = "https://hooks.slack.com/services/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";

// Define Slack block types
type SlackBlock = HeaderBlock | SectionBlock | DividerBlock;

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

type Payload = {
  type: string; // Will be "INSERT", "UPDATE", etc.
  table: string;
  schema: string;
  record: {
    id: string;
    petition_id: string;
    signer_id: string;
    display_name: string;
    comment?: string;
    created_at: string;
    updated_at?: string;
    [key: string]: any;
  };
  petition_title: string;
  petition_slug: string;
  profile: {
    first_name?: string;
    last_name?: string;
    email?: string;
    wallet_address?: string;
  };
  environment: string;
};

Deno.serve(async (req) => {
  try {
    const payload: Payload = await req.json();

    console.log("Received payload:", JSON.stringify(payload));

    // Only proceed if this is related to petition_signatures
    if (payload.table !== "petition_signatures") {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Not a petition_signatures event",
          data: null
        }),
        {
          status: 200, // Not an error, just skipping processing
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Format the date/time - use created_at for INSERT, updated_at for UPDATE
    const timestamp = payload.type === "INSERT" 
      ? payload.record.created_at 
      : payload.record.updated_at || payload.record.created_at;
    const eventTime = new Date(timestamp);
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

    // Build signer information, filtering out null values
    const buildSignerInfo = () => {
      const parts: string[] = [];
      
      // Add name if available
      const firstName = payload.profile.first_name?.trim();
      const lastName = payload.profile.last_name?.trim();
      if (firstName || lastName) {
        parts.push(`${firstName || ''} ${lastName || ''}`.trim());
      }
      
      // Add email if available
      if (payload.profile.email?.trim()) {
        parts.push(`(${payload.profile.email})`);
      }
      
      // Add wallet address as Etherscan link if available
      if (payload.profile.wallet_address?.trim()) {
        parts.push(`<https://etherscan.io/address/${payload.profile.wallet_address}|${payload.profile.wallet_address}>`);
      }
      
      return parts.length > 0 ? parts.join(' ') : 'Unknown Signer';
    };

    // Prepare the Slack message
    const slackMessage = {
      text: `📝 New Petition Signature (${payload.type})`,
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: `📝 New Petition Signature (${payload.type})`,
            emoji: true
          }
        } as HeaderBlock,
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*Petition:*\n${payload.petition_title || "Unknown Petition"}`
            },
            {
              type: "mrkdwn",
              text: `*Petition URL:*\n${`https://${payload.environment === "production" ? "dlogos.xyz" : "testnet.dlogos.xyz"}/petitions/${payload.petition_slug}`}`
            },
          ]
        } as SectionBlock,
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*Signed by:*\n${buildSignerInfo()}`
            },
            {
              type: "mrkdwn",
              text: `*${payload.type === "INSERT" ? "Signed on" : "Updated on"}:*\n${formattedDate} at ${formattedTime} PST`
            }
          ]
        } as SectionBlock
      ] as SlackBlock[]
    };

    // Add comment if provided
    if (payload.record.comment) {
      slackMessage.blocks.push({
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Comment:*\n${payload.record.comment}`,
            // emoji: true
          }
        ]
      } as SectionBlock);
    }

    // Add divider
    slackMessage.blocks.push({
      type: "divider"
    } as DividerBlock);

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
          petition_id: payload.record.petition_id,
          signer: payload.record.display_name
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
