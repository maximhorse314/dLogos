Deno.serve(async (req) => {
  const SLACK_WEBHOOK_URL = Deno.env.get("SLACK_KOL_MEDIA_WEBHOOK_URL");
  
  try {
    const payload = await req.json();
    
    if (payload.table !== "kol_moments") {
      return new Response(JSON.stringify({
        success: false,
        error: "Not a kol-moments event",
        data: null
      }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }

    console.log('kol-moment-slack-notifier-ran');

    const momentRecord = payload.record;
    const kolName = payload.kol_name || "Unknown KOL";
    const profileData = payload.profile;

    // Build fan name from profile data
    const fanFirstName = profileData?.first_name || "";
    const fanLastName = profileData?.last_name || "";
    const fanName = `${fanFirstName} ${fanLastName}`.trim() || "Unknown User";
    const fanEmail = profileData?.email || "No email provided";

    const slackMessage = {
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: "🎙️ New KOL Moment Submission",
            emoji: true
          }
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*KOL:*\n${kolName}`
            },
            {
              type: "mrkdwn",
              text: "*Submission Type:*\nKOL Clip/Moment"
            }
          ]
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*Submitted by:*\n${fanName} (${fanEmail})`
            },
            {
              type: "mrkdwn",
              text: `*Submitted at:*\n${new Date(momentRecord.created_at || new Date()).toLocaleString()}`
            }
          ]
        }
      ]
    };

    // Add asset URL if provided
    if (momentRecord.asset_url) {
      slackMessage.blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Submitted Link:*\n<${momentRecord.asset_url}>`
        }
      });
    }

    // Add why_submitted if provided
    if (momentRecord.why_submitted && momentRecord.why_submitted.trim()) {
      slackMessage.blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Why this clip is great:*\n${momentRecord.why_submitted}`
        }
      });
    }

    // Add action buttons
    slackMessage.blocks.push({
      type: "actions",
      block_id: "crowdsource_media_actions",
      elements: [
        {
          type: "button",
          text: {
            type: "plain_text",
            text: "✅ Approve",
            emoji: true
          },
          style: "primary",
          value: momentRecord.id,
          action_id: "approve_kol_moment"
        },
        {
          type: "button",
          text: {
            type: "plain_text",
            text: "❌ Reject",
            emoji: true
          },
          style: "danger",
          value: momentRecord.id,
          action_id: "reject_kol_moment"
        }
      ]
    });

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

    return new Response(JSON.stringify({
      success: true,
      error: null,
      data: {
        message: "Slack notification sent successfully",
        kolMomentId: momentRecord.id,
        fan: fanName
      }
    }), {
      headers: { "Content-Type": "application/json" }
    });

  } catch (err) {
    const error = err instanceof Error ? err.message : "Unknown error";
    console.error(`Unhandled error: ${error}`);
    return new Response(JSON.stringify({
      success: false,
      error,
      data: null
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
});
