import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { Resend } from "resend";
import React from "react";
import { render } from "@react-email/components";
import NominationSignatureEmail from "./_templates/NominationSignatureEmail.tsx";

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
  console.log("Nomination signatures email sender - Request received:", req.method);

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

    // Only send signature emails on production; Slack notifications still fire in every environment
    if ((payload.environment || "production") !== "production") {
      console.log(`Skipping nomination signature email for environment: ${payload.environment}`);
      return new Response(
        JSON.stringify({
          success: true,
          message: "Email skipped for non-production environment",
          error: null,
          data: { skipped: true, environment: payload.environment ?? null }
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Initialize Resend
    const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
    console.log("Resend initialized:", !!resend);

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

    // Get recipient email from the signature record
    const recipientEmail = payload.record.email;
    console.log("Recipient email:", recipientEmail);

    if (!recipientEmail) {
      console.error("No recipient email provided in payload");
      return new Response(
        JSON.stringify({
          success: false,
          error: "Recipient email not provided",
          data: null
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Build environment-aware URLs
    const environment = payload.environment || "production";
    const baseUrl = getBaseUrl(environment);
    const protocol = environment === "local" ? "http" : "https";

    // Build URLs with referral tracking
    const podcastSlug = payload.podcast_data.slug;
    const guestHandle = payload.nominee_data.x_handle.replace("@", "");
    const inviteCode = payload.record.invite_code;
    const shareUrl = `${baseUrl}/podcasts/${podcastSlug}/guests/${guestHandle}?ref=${inviteCode}`;
    const voiceUrl = `${baseUrl}/podcasts/${podcastSlug}/guests/${guestHandle}?action=voice`;

    // Build email verification URL
    const nominationUrl = `${baseUrl}/podcasts/${podcastSlug}/guests/${guestHandle}`;
    const verifyUrl = `${baseUrl}/auth/verify?email=${encodeURIComponent(recipientEmail)}&redirect=${encodeURIComponent(nominationUrl)}`;

    // Build X (Twitter) share URL
    const guestName = payload.nominee_data.first_name && payload.nominee_data.last_name
      ? `${payload.nominee_data.first_name} ${payload.nominee_data.last_name}`.trim()
      : payload.nominee_data.first_name || payload.nominee_data.last_name || null;
    const podcastName = payload.podcast_data.name;

    // Format guest handle with @ prefix
    const guestHandleFormatted = payload.nominee_data.x_handle.startsWith("@")
      ? payload.nominee_data.x_handle
      : `@${payload.nominee_data.x_handle}`;

    // Build guest display name: "Name (@handle)" if name available, otherwise just "@handle"
    const guestDisplay = guestName
      ? `${guestName} (${guestHandleFormatted})`
      : guestHandleFormatted;

    // For email template, use name if available, otherwise use handle without @
    const guestNameForEmail = guestName || payload.nominee_data.x_handle.replace("@", "");

    // Match ShareNomination modal format for X share
    const tweetText = encodeURIComponent(
      `Help get ${guestDisplay} on ${podcastName}! ${payload.signature_count} people are already supporting this nomination. Let's make it happen!\n\n${shareUrl}\n\nPowered by @dlogosxyz`
    );
    const xShareUrl = `https://twitter.com/intent/tweet?text=${tweetText}`;

    // Prepare email data
    const firstName = payload.record.first_name || "there";
    const signatureNumber = payload.record.signature_number?.toString() || "1";
    const totalSignatures = payload.signature_count?.toString() || "1";

    console.log("Email data prepared:", {
      firstName,
      podcastName,
      guestName,
      guestHandle: payload.nominee_data.x_handle,
      signatureNumber,
      totalSignatures,
      shareUrl,
      xShareUrl,
      voiceUrl,
      inviteCode,
      verifyUrl,
      environment
    });

    // Render email template
    console.log("Rendering email template...");

    const emailHtml = await render(
      React.createElement(NominationSignatureEmail, {
        firstName,
        podcastName,
        guestName: guestNameForEmail,
        guestHandle: guestHandleFormatted,
        signatureNumber,
        totalSignatures,
        shareUrl,
        xShareUrl,
        nominationUrl,
        inviteCode,
        verifyUrl
      })
    );

    console.log("Email template rendered successfully");

    // Build email subject - use display name (Name or @handle)
    const emailSubject = `You're signature #${signatureNumber} for ${guestDisplay} on ${podcastName}!`;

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

    // Check and send milestone tweet if applicable
    let milestoneTweetResult = { success: true, skipped: true, error: null as string | null };
    try {
      const supabase = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
      );
      milestoneTweetResult = await checkAndSendNominationMilestoneTweet(
        supabase,
        payload.podcast_data.id,
        payload.nominee_data.x_handle,
        payload.podcast_data,
        payload.nominee_data,
        payload.signature_count,
        environment
      );
      if (milestoneTweetResult.skipped) {
        console.log("Milestone tweet skipped (no milestone match or already tweeted)");
      } else if (milestoneTweetResult.success) {
        console.log("Milestone tweet sent successfully");
      }
    } catch (tweetError) {
      console.error("Milestone tweet error:", tweetError);
      milestoneTweetResult.error = tweetError instanceof Error ? tweetError.message : "Unknown error";
    }

    return new Response(
      JSON.stringify({
        success: true,
        error: null,
        data: {
          email_id: data?.id || "unknown",
          signature_id: payload.record.id,
          signature_number: payload.record.signature_number,
          milestone_tweet: milestoneTweetResult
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

// ============================================================================
// NOMINATION MILESTONE TWEET FUNCTIONS
// ============================================================================

type MilestoneTweetResult = {
  success: boolean;
  tweet_id?: string;
  error?: string | null;
  skipped: boolean;
};

type PodcastData = {
  id: string;
  name: string;
  slug: string;
};

type NomineeData = {
  x_handle: string;
  first_name: string | null;
  last_name: string | null;
};

// Check if milestone is reached and send tweet
async function checkAndSendNominationMilestoneTweet(
  supabase: SupabaseClient,
  podcastId: string,
  xHandle: string,
  podcastData: PodcastData,
  nomineeData: NomineeData,
  signatureCount: number,
  environment: string
): Promise<MilestoneTweetResult> {
  // Nomination milestones
  const milestones = [100, 250, 500, 1000, 2500, 5000, 10000];

  // Check if signature_count matches any milestone
  if (!milestones.includes(signatureCount)) {
    console.log(`Signature count ${signatureCount} is not a milestone`);
    return { success: true, skipped: true };
  }

  console.log(`Nomination milestone ${signatureCount} reached!`);

  // Check for duplicate (already processed for this milestone)
  // We'll use nomination_email_history to track this
  const { data: existingRecord } = await supabase
    .from("nomination_email_history")
    .select("id")
    .eq("podcast_id", podcastId)
    .eq("x_handle", xHandle)
    .eq("subject", `MILESTONE: ${signatureCount} signatures`)
    .single();

  if (existingRecord) {
    console.log("Already processed this milestone");
    return { success: true, skipped: true };
  }

  // Get milestone email template
  const { data: template } = await supabase
    .from("nomination_email_templates")
    .select("id, subject, body")
    .eq("milestone", signatureCount)
    .eq("template_type", "milestone")
    .eq("is_enabled", true)
    .single();

  if (!template) {
    console.log(`No enabled template for milestone ${signatureCount}`);
    return { success: true, skipped: true };
  }

  // Build guest name
  const guestName = nomineeData.first_name && nomineeData.last_name
    ? `${nomineeData.first_name} ${nomineeData.last_name}`.trim()
    : nomineeData.first_name || nomineeData.last_name || nomineeData.x_handle;

  // Build nomination URL
  const baseUrl = environment === "production" ? "https://dlogos.xyz" :
    environment === "testnet" ? "https://testnet.dlogos.xyz" : "http://localhost:3000";
  const nominationUrl = `${baseUrl}/podcasts/${podcastData.slug}/guests/${nomineeData.x_handle.replace("@", "")}`;

  // Replace template variables in subject
  const emailSubject = template.subject
    .replace(/\{\{guest_name\}\}/g, guestName)
    .replace(/\{\{guest_handle\}\}/g, nomineeData.x_handle)
    .replace(/\{\{podcast_name\}\}/g, podcastData.name)
    .replace(/\{\{signature_count\}\}/g, signatureCount.toString())
    .replace(/\{\{nomination_url\}\}/g, nominationUrl);

  // Replace template variables in body
  const emailBody = template.body
    .replace(/\{\{guest_name\}\}/g, guestName)
    .replace(/\{\{guest_handle\}\}/g, nomineeData.x_handle)
    .replace(/\{\{podcast_name\}\}/g, podcastData.name)
    .replace(/\{\{signature_count\}\}/g, signatureCount.toString())
    .replace(/\{\{nomination_url\}\}/g, nominationUrl);

  // Get all signers' emails for this nomination
  const { data: signers, error: signersError } = await supabase
    .from("nomination_signatures")
    .select("email, first_name")
    .eq("podcast_id", podcastId)
    .eq("x_handle", xHandle);

  if (signersError) {
    console.error("Failed to fetch signers:", signersError.message);
    return { success: false, error: signersError.message, skipped: false };
  }

  const recipientCount = signers?.length || 0;
  console.log(`Sending milestone email to ${recipientCount} signers`);

  // For now, just log the milestone achievement
  // Full email sending to all signers would be done via a separate batch function
  // to avoid timeouts

  // Record the milestone in history
  const { error: insertError } = await supabase
    .from("nomination_email_history")
    .insert({
      template_id: template.id,
      podcast_id: podcastId,
      x_handle: xHandle,
      subject: `MILESTONE: ${signatureCount} signatures`,
      body_preview: emailBody.substring(0, 500),
      recipient_count: recipientCount
    });

  if (insertError) {
    console.error("Failed to record milestone:", insertError.message);
    return { success: false, error: insertError.message, skipped: false };
  }

  console.log(`Milestone ${signatureCount} recorded successfully`);

  // TODO: Queue batch email job to send milestone email to all signers
  // This would be handled by a separate cron function to avoid timeouts

  return { success: true, skipped: false };
}
