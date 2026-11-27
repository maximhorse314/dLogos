import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Resend } from "resend";
import React from "react";
import { render } from "@react-email/components";
import MediaApprovedEmail from "./_templates/MediaApprovedEmail.tsx";
import MediaRejectedEmail from "./_templates/MediaRejectedEmail.tsx";

type MediaRecord = {
  id: string;
  podcast_id: string;
  x_handle: string;
  asset_url: string;
  description: string | null;
  status: string;
  media_type: string | null;
  platform: string | null;
  rejection_reason: string | null;
  creator_id: string | null;
  created_at: string;
  updated_at: string;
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
  environment?: string;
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
  console.log("Nomination media email sender - Request received:", req.method);

  try {
    if (req.method !== "POST") {
      console.log("Method not allowed:", req.method);
      return new Response(
        JSON.stringify({
          success: false,
          error: "Method not allowed",
          data: null
        }),
        {
          status: 405,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    const payload: Payload = await req.json();
    console.log("Payload received:", JSON.stringify(payload, null, 2));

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

    // Only send emails on status changes (approval or rejection)
    const isStatusChange = payload.type === "UPDATE" &&
      payload.old_record?.status === "pending" &&
      (payload.record.status === "approved" || payload.record.status === "rejected");

    if (!isStatusChange) {
      console.log("Not a status change event, skipping email");
      return new Response(
        JSON.stringify({
          success: true,
          error: null,
          data: { skipped: true, reason: "Not a status change event" }
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Check if we have submitter email
    const recipientEmail = payload.submitter_data?.email;
    if (!recipientEmail) {
      console.log("No submitter email found, skipping email");
      return new Response(
        JSON.stringify({
          success: true,
          error: null,
          data: { skipped: true, reason: "No submitter email" }
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Initialize Resend
    const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
    if (!resend) {
      console.error("Failed to initialize Resend email service");
      return new Response(
        JSON.stringify({
          success: false,
          error: "Failed to initialize email service",
          data: null
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Build environment-aware URLs
    const environment = payload.environment || "production";
    const baseUrl = getBaseUrl(environment);
    const podcastSlug = payload.podcast_data.slug;
    const guestHandle = payload.nominee_data.x_handle.replace("@", "");
    const nominationUrl = `${baseUrl}/podcasts/${podcastSlug}/guests/${guestHandle}`;

    // Build guest name
    const guestName = payload.nominee_data.first_name && payload.nominee_data.last_name
      ? `${payload.nominee_data.first_name} ${payload.nominee_data.last_name}`.trim()
      : payload.nominee_data.first_name || payload.nominee_data.last_name || payload.nominee_data.x_handle;

    // Prepare email data
    const firstName = payload.submitter_data?.first_name || "there";
    const podcastName = payload.podcast_data.name;
    const mediaUrl = payload.record.asset_url;

    console.log("Email data prepared:", {
      firstName,
      podcastName,
      guestName,
      guestHandle: payload.nominee_data.x_handle,
      mediaUrl,
      nominationUrl,
      status: payload.record.status,
      environment
    });

    // Render appropriate email template based on status
    let emailHtml: string;
    let emailSubject: string;

    if (payload.record.status === "approved") {
      emailSubject = `Your media link was approved for ${guestName} on ${podcastName}`;
      emailHtml = await render(
        React.createElement(MediaApprovedEmail, {
          firstName,
          podcastName,
          guestName,
          guestHandle: payload.nominee_data.x_handle,
          mediaUrl,
          nominationUrl
        })
      );
      console.log("Using MediaApprovedEmail template");
    } else {
      emailSubject = `Update on your media submission for ${guestName} on ${podcastName}`;
      emailHtml = await render(
        React.createElement(MediaRejectedEmail, {
          firstName,
          podcastName,
          guestName,
          guestHandle: payload.nominee_data.x_handle,
          mediaUrl,
          rejectionReason: payload.record.rejection_reason || "The content did not meet our community guidelines.",
          nominationUrl
        })
      );
      console.log("Using MediaRejectedEmail template");
    }

    console.log("Email template rendered successfully");

    // Send email
    console.log("Sending email to:", recipientEmail);
    const { data, error } = await resend.emails.send({
      from: "dLogos <no-reply@updates.dlogos.xyz>",
      to: recipientEmail,
      subject: emailSubject,
      html: emailHtml
    });

    if (error) {
      console.error("Email sending failed:", error);
      return new Response(
        JSON.stringify({
          success: false,
          error: error.message,
          data: null
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    console.log("Email sent successfully:", data);

    return new Response(
      JSON.stringify({
        success: true,
        error: null,
        data: {
          email_id: data?.id || "unknown",
          media_id: payload.record.id,
          status: payload.record.status,
          recipient: recipientEmail
        }
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" }
      }
    );
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "An unknown error occurred";
    console.error("Unhandled exception:", errorMessage, err);
    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
        data: null
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" }
      }
    );
  }
});
