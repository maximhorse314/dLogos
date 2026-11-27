import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { Resend } from "resend";
import React from "react";
import { render } from "@react-email/components";
import ShareReminderEmail from "./_templates/ShareReminderEmail.tsx";

// Payload shape from the SQL sweeper function
type ReminderPayload = {
  signature_id: string;
  signature_type: "nomination" | "campaign";
  email: string;
  first_name: string;
  invite_code: string;
  current_votes: number;
  environment?: string;
  // Nomination-specific
  guest_name?: string;
  guest_handle?: string;
  podcast_name?: string;
  podcast_slug?: string;
  podcast_id?: string;
  x_handle?: string;
  // Campaign-specific
  campaign_name?: string;
  campaign_slug?: string;
};

Deno.serve(async (req) => {
  console.log("Share reminder email sender - Request received:", req.method);

  try {
    if (req.method !== "POST") {
      return new Response(
        JSON.stringify({ success: false, error: "Method not allowed", data: null }),
        { status: 405, headers: { "Content-Type": "application/json" } }
      );
    }

    const payload: ReminderPayload = await req.json();
    console.log("Payload:", JSON.stringify(payload, null, 2));

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Validate email
    if (!payload.email) {
      console.error("No email in payload");
      return new Response(
        JSON.stringify({ success: false, error: "No email", data: null }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Check if already sent (race condition guard on top of the SQL UNIQUE)
    const { data: existing } = await supabase
      .from("share_reminder_emails")
      .select("id")
      .eq("signature_id", payload.signature_id)
      .eq("signature_type", payload.signature_type)
      .single();

    if (existing) {
      console.log("Reminder already sent for this signature, skipping");
      return new Response(
        JSON.stringify({ success: true, error: null, data: { skipped: true, reason: "already_sent" } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // Build share URL with ?ref=reminder_email tracking param
    const environment = payload.environment || "production";
    const baseUrl = environment === "production" ? "https://dlogos.xyz"
      : environment === "testnet" ? "https://testnet.dlogos.xyz"
      : "http://localhost:3000";

    let shareUrl: string;
    if (payload.signature_type === "nomination" && payload.podcast_slug && payload.guest_handle) {
      const guestPath = payload.guest_handle.replace("@", "");
      shareUrl = `${baseUrl}/podcasts/${payload.podcast_slug}/guests/${guestPath}?ref=reminder_email`;
    } else if (payload.signature_type === "campaign" && payload.campaign_slug) {
      shareUrl = `${baseUrl}/petitions/${payload.campaign_slug}?ref=reminder_email`;
    } else {
      shareUrl = `${baseUrl}?ref=reminder_email`;
    }

    // Render email
    const firstName = payload.first_name || "there";
    const currentVotes = (payload.current_votes || 0).toLocaleString("en-US");

    const emailHtml = await render(
      React.createElement(ShareReminderEmail, {
        firstName,
        guestName: payload.guest_name,
        podcastName: payload.podcast_name,
        campaignName: payload.campaign_name,
        currentVotes,
        shareUrl,
        signatureType: payload.signature_type,
      })
    );

    // Send via Resend
    const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
    const { data: emailResult, error: emailError } = await resend.emails.send({
      from: "dLogos <no-reply@updates.dlogos.xyz>",
      to: payload.email,
      subject: "Your vote is louder with friends",
      html: emailHtml,
    });

    if (emailError) {
      console.error("Resend error:", emailError);
      // Record failure
      await supabase.from("share_reminder_emails").insert({
        signature_id: payload.signature_id,
        signature_type: payload.signature_type,
        email: payload.email,
        status: "failed",
        suppression_reason: emailError.message,
      });
      return new Response(
        JSON.stringify({ success: false, error: emailError.message, data: null }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    console.log("Email sent:", emailResult);

    // Record success
    await supabase.from("share_reminder_emails").insert({
      signature_id: payload.signature_id,
      signature_type: payload.signature_type,
      email: payload.email,
      status: "sent",
      resend_email_id: emailResult?.id || null,
    });

    return new Response(
      JSON.stringify({
        success: true,
        error: null,
        data: { email_id: emailResult?.id || "unknown", signature_id: payload.signature_id }
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error";
    console.error("Unhandled exception:", errorMessage, err);
    return new Response(
      JSON.stringify({ success: false, error: errorMessage, data: null }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
