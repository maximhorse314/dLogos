Deno.serve(async (req) => {
  const SLACK_WEBHOOK_URL = Deno.env.get("SLACK_PODCAST_MEDIA_WEBHOOK_URL");
  const payload = await req.json();
  if (payload.table !== "podcast_moments") {
    return new Response(JSON.stringify({
      success: false,
      error: "Not a podcast-moments event",
      data: null
    }), {
      status: 200,
      headers: {
        "Content-Type": "application/json"
      }
    });
  }
  console.log('podcast-moment-slack-notifier-ran');
  const slackMessage = {
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: "🎧 New Podcast Moment Submission",
          emoji: true
        }
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Podcast:*\n${payload.podcast_title}`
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
            text: `*Submitted by:*\n${payload.profile.first_name} ${payload.profile.last_name} (${payload.profile.email})`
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
          text: `*Submitted Link:*\n<${payload.record.asset_url}>`
        }
      }
    ]
  };
  if (payload.record.why_submitted && payload.record.why_submitted.trim()) {
    slackMessage.blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Why this clip is great:*\n${payload.record.why_submitted}`
      }
    });
  }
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
        value: payload.record.id,
        action_id: "approve_podcast_moment"
      },
      {
        type: "button",
        text: {
          type: "plain_text",
          text: "❌ Reject",
          emoji: true
        },
        style: "danger",
        value: payload.record.id,
        action_id: "reject_podcast_moment"
      }
    ]
  });
  try {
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
        podcastMomentId: payload.record.id,
        fan: payload.profile.first_name
      }
    }), {
      headers: {
        "Content-Type": "application/json"
      }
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
      headers: {
        "Content-Type": "application/json"
      }
    });
  }
});
