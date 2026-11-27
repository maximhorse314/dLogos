import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { Resend } from "resend";
import React from "react";
import { render } from "@react-email/components";
import { encodeBase64 } from "jsr:@std/encoding/base64";
import IceCampaignSignatureEmail from "./_templates/IceCampaignSignatureEmail.tsx";

// Twitter API credentials for milestone tweets
const TWITTER_API_KEY = Deno.env.get("TWITTER_API_KEY");
const TWITTER_API_SECRET = Deno.env.get("TWITTER_API_SECRET");
const TWITTER_ACCESS_TOKEN = Deno.env.get("TWITTER_ACCESS_TOKEN");
const TWITTER_ACCESS_TOKEN_SECRET = Deno.env.get("TWITTER_ACCESS_TOKEN_SECRET");

type CampaignSignatureRecord = {
  id: string;
  campaign_id: string;
  first_name: string;
  last_name: string;
  email: string;
  display_name: string;
  is_public: boolean;
  invite_code: string;
  referrer_code?: string;
  comment?: string;
  created_at: string;
};

type CampaignData = {
  slug: string;
  title: string;
  gofundme_url?: string;
  topics?: string[];
};

type EmailTemplate = {
  id: string;
  name: string;
  subject: string;
  html_template: string;
  trigger_type: string;
  is_active: boolean;
};

type Payload = {
  type: string;
  table: string;
  schema: string;
  record: CampaignSignatureRecord;
  campaign_data: CampaignData;
  environment?: string;
};

Deno.serve(async (req) => {
  console.log("Campaign signatures email sender - Request received:", req.method);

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

    // Initialize Supabase client early to fetch email template
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Fetch active email template for this campaign
    console.log("Fetching email template for campaign_id:", payload.record.campaign_id);
    const { data: emailTemplate, error: templateError } = await supabase
      .from("campaign_email_templates")
      .select("*")
      .eq("campaign_id", payload.record.campaign_id)
      .eq("trigger_type", "signature")
      .eq("is_active", true)
      .single();

    console.log("Template query result:", { emailTemplate, templateError: templateError?.message });

    // If no template configured, check if this is justice-for-renee (use default template)
    // Otherwise skip sending email
    const hasConfiguredTemplate = emailTemplate && !templateError;
    const isJusticeForRenee = payload.campaign_data?.slug === "justice-for-renee";

    console.log("Template check:", { hasConfiguredTemplate, isJusticeForRenee, slug: payload.campaign_data?.slug });

    if (!hasConfiguredTemplate && !isJusticeForRenee) {
      console.log("Skipping email - no active template configured for campaign:", payload.campaign_data?.slug);
      return new Response(
        JSON.stringify({
          success: true,
          error: null,
          data: { skipped: true, reason: "No active email template configured" }
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    console.log("Email template:", hasConfiguredTemplate ? emailTemplate.name : "Using default React template");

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
    let baseUrl = "dlogos.xyz";
    if (environment === "testnet") {
      baseUrl = "testnet.dlogos.xyz";
    } else if (environment === "local") {
      baseUrl = "localhost:3000";
    }
    const protocol = environment === "local" ? "http" : "https";

    // Build URLs with referral tracking
    const campaignSlug = payload.campaign_data.slug;
    const inviteCode = payload.record.invite_code;
    const shareUrl = `${protocol}://${baseUrl}/petitions/${campaignSlug}?ref=${inviteCode}`;
    const voiceUrl = `${protocol}://${baseUrl}/petitions/${campaignSlug}?action=voice`;
    const nominateUrl = `${protocol}://${baseUrl}/petitions/${campaignSlug}?action=nominate`;
    const gofundmeUrl = payload.campaign_data.gofundme_url || "";

    // Build X (Twitter) share URL with campaign title
    const campaignTitle = payload.campaign_data.title;
    const tweetText = encodeURIComponent(
      `I just signed "${campaignTitle}" - Join me: ${shareUrl}`
    );
    const xShareUrl = `https://twitter.com/intent/tweet?text=${tweetText}`;

    // Fetch signature count from database
    const { count } = await supabase
      .from("campaign_signatures")
      .select("*", { count: "exact", head: true })
      .eq("campaign_id", payload.record.campaign_id);

    // Format signature count with commas
    const signatureCount = (count || 1).toLocaleString("en-US");

    // Prepare email data
    const firstName = payload.record.first_name || "there";
    console.log("Email data prepared:", {
      firstName,
      signatureCount,
      shareUrl,
      xShareUrl,
      voiceUrl,
      nominateUrl,
      gofundmeUrl,
      inviteCode,
      environment
    });

    // Render email template
    console.log("Rendering email template...");

    let emailHtml: string;
    let emailSubject: string;
    const petitionUrl = `${protocol}://${baseUrl}/petitions/${campaignSlug}`;
    const campaignTitle = payload.campaign_data.title;
    const lastName = payload.record.last_name || "";

    if (hasConfiguredTemplate) {
      // Use configurable template with variable substitution
      emailSubject = (emailTemplate as EmailTemplate).subject
        .replace(/\{\{firstName\}\}/g, firstName)
        .replace(/\{\{lastName\}\}/g, lastName)
        .replace(/\{\{signatureCount\}\}/g, signatureCount)
        .replace(/\{\{shareUrl\}\}/g, shareUrl)
        .replace(/\{\{xShareUrl\}\}/g, xShareUrl)
        .replace(/\{\{voiceUrl\}\}/g, voiceUrl)
        .replace(/\{\{nominateUrl\}\}/g, nominateUrl)
        .replace(/\{\{gofundmeUrl\}\}/g, gofundmeUrl)
        .replace(/\{\{campaignTitle\}\}/g, campaignTitle)
        .replace(/\{\{inviteCode\}\}/g, inviteCode)
        .replace(/\{\{petitionUrl\}\}/g, petitionUrl);

      emailHtml = (emailTemplate as EmailTemplate).html_template
        .replace(/\{\{firstName\}\}/g, firstName)
        .replace(/\{\{lastName\}\}/g, lastName)
        .replace(/\{\{signatureCount\}\}/g, signatureCount)
        .replace(/\{\{shareUrl\}\}/g, shareUrl)
        .replace(/\{\{xShareUrl\}\}/g, xShareUrl)
        .replace(/\{\{voiceUrl\}\}/g, voiceUrl)
        .replace(/\{\{nominateUrl\}\}/g, nominateUrl)
        .replace(/\{\{gofundmeUrl\}\}/g, gofundmeUrl)
        .replace(/\{\{campaignTitle\}\}/g, campaignTitle)
        .replace(/\{\{inviteCode\}\}/g, inviteCode)
        .replace(/\{\{petitionUrl\}\}/g, petitionUrl);

      console.log(`Using configurable template: ${(emailTemplate as EmailTemplate).name}`);
    } else {
      // Fallback to React template for justice-for-renee
      emailSubject = "Thank you for standing with Renee's family";
      emailHtml = await render(
        React.createElement(IceCampaignSignatureEmail, {
          firstName,
          signatureCount,
          shareUrl,
          xShareUrl,
          voiceUrl,
          nominateUrl,
          gofundmeUrl,
        })
      );
      console.log("Using default React template for justice-for-renee");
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

    // Check and send milestone tweet
    let milestoneTweetResult = { success: true, skipped: true, is_test: false, error: null as string | null };
    try {
      milestoneTweetResult = await checkAndSendCampaignMilestoneTweet(
        supabase,
        payload.record.campaign_id,
        payload.campaign_data,
        count || 1,
        environment
      );
      if (milestoneTweetResult.skipped) {
        console.log("Milestone tweet skipped (no milestone match or already tweeted)");
      } else if (milestoneTweetResult.is_test) {
        console.log("Milestone tweet logged in test mode");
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
// CAMPAIGN MILESTONE TWEET FUNCTIONS
// ============================================================================

type MilestoneTweetResult = {
  success: boolean;
  tweet_id?: string;
  error?: string | null;
  is_test: boolean;
  skipped: boolean;
};

// Check if milestone is reached and send tweet
async function checkAndSendCampaignMilestoneTweet(
  supabase: SupabaseClient,
  campaignId: string,
  campaignData: CampaignData,
  signatureCount: number,
  environment: string
): Promise<MilestoneTweetResult> {
  // 1. Fetch config - check if enabled
  const { data: config, error: configError } = await supabase
    .from("campaign_milestone_tweet_config")
    .select("enabled, test_mode")
    .single();

  if (configError) {
    console.log("Campaign milestone tweet config not found or error:", configError.message);
    return { success: true, is_test: false, skipped: true };
  }

  if (!config?.enabled) {
    console.log("Campaign milestone tweets are disabled");
    return { success: true, is_test: false, skipped: true };
  }

  // 2. Check if signature_count matches any enabled milestone
  const { data: matchingMilestone, error: milestoneError } = await supabase
    .from("campaign_milestone_thresholds")
    .select("signature_count")
    .eq("signature_count", signatureCount)
    .eq("enabled", true)
    .single();

  if (milestoneError || !matchingMilestone) {
    console.log(`Signature count ${signatureCount} is not a milestone`);
    return { success: true, is_test: false, skipped: true };
  }

  console.log(`Campaign milestone ${matchingMilestone.signature_count} reached!`);

  // 3. Check for duplicate (already tweeted for this milestone)
  const { data: existingTweet } = await supabase
    .from("campaign_milestone_tweet_history")
    .select("id")
    .eq("campaign_id", campaignId)
    .eq("milestone_threshold", matchingMilestone.signature_count)
    .in("status", ["sent", "test_mode"])
    .single();

  if (existingTweet) {
    console.log("Already tweeted for this campaign milestone");
    return { success: true, is_test: false, skipped: true };
  }

  // 4. Get default template
  const { data: template } = await supabase
    .from("campaign_milestone_tweet_templates")
    .select("id, template")
    .eq("is_default", true)
    .eq("enabled", true)
    .single();

  // 5. Build tweet content
  const baseUrl = environment === "production" ? "https://dlogos.xyz" :
    environment === "testnet" ? "https://testnet.dlogos.xyz" : "http://localhost:3000";
  const link = `${baseUrl}/campaigns/${campaignData.slug}`;

  const defaultTemplate = "{{signature_count}} people have signed \"{{campaign_title}}\"\n\nThe movement is growing. Add your name: {{link}}";
  const tweetContent = (template?.template || defaultTemplate)
    .replace(/\{\{campaign_title\}\}/g, campaignData.title)
    .replace(/\{\{signature_count\}\}/g, signatureCount.toString())
    .replace(/\{\{link\}\}/g, link);

  // 6. Test mode - log only, don't post
  if (config.test_mode) {
    const { error: insertError } = await supabase.from("campaign_milestone_tweet_history").insert({
      campaign_id: campaignId,
      signature_count: signatureCount,
      milestone_threshold: matchingMilestone.signature_count,
      template_id: template?.id || null,
      tweet_content: tweetContent,
      status: "test_mode",
      is_test: true,
    });

    if (insertError) {
      console.error("Failed to log test tweet:", insertError.message);
      return { success: false, is_test: true, skipped: false, error: insertError.message };
    }

    console.log("Test mode: Campaign milestone tweet logged but not posted");
    console.log("Tweet content:", tweetContent);
    return { success: true, is_test: true, skipped: false };
  }

  // 7. Post tweet via Twitter API
  try {
    const tweetResult = await postTweet(tweetContent);

    await supabase.from("campaign_milestone_tweet_history").insert({
      campaign_id: campaignId,
      signature_count: signatureCount,
      milestone_threshold: matchingMilestone.signature_count,
      template_id: template?.id || null,
      tweet_content: tweetContent,
      tweet_id: tweetResult.data.id,
      status: "sent",
      is_test: false,
    });

    return { success: true, tweet_id: tweetResult.data.id, is_test: false, skipped: false };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";

    await supabase.from("campaign_milestone_tweet_history").insert({
      campaign_id: campaignId,
      signature_count: signatureCount,
      milestone_threshold: matchingMilestone.signature_count,
      template_id: template?.id || null,
      tweet_content: tweetContent,
      status: "failed",
      error_message: errorMessage,
      is_test: false,
    });

    return { success: false, error: errorMessage, is_test: false, skipped: false };
  }
}

// Twitter OAuth 1.0a signing
function percentEncode(str: string): string {
  return encodeURIComponent(str)
    .replace(/!/g, '%21')
    .replace(/\*/g, '%2A')
    .replace(/'/g, '%27')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29');
}

async function createOAuthSignature(
  method: string,
  url: string,
  params: Record<string, string>,
  consumerSecret: string,
  tokenSecret: string
): Promise<string> {
  const sortedParams = Object.keys(params)
    .sort()
    .map(key => `${percentEncode(key)}=${percentEncode(params[key])}`)
    .join("&");

  const signatureBaseString = [
    method.toUpperCase(),
    percentEncode(url),
    percentEncode(sortedParams)
  ].join("&");

  const signingKey = `${percentEncode(consumerSecret)}&${percentEncode(tokenSecret)}`;

  const encoder = new TextEncoder();
  const keyData = encoder.encode(signingKey);
  const messageData = encoder.encode(signatureBaseString);

  // Use Web Crypto API for HMAC-SHA1
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, messageData);
  return encodeBase64(new Uint8Array(signature));
}

// Post tweet to Twitter API v2
async function postTweet(tweetText: string): Promise<{ data: { id: string } }> {
  if (!TWITTER_API_KEY || !TWITTER_API_SECRET || !TWITTER_ACCESS_TOKEN || !TWITTER_ACCESS_TOKEN_SECRET) {
    throw new Error("Twitter API credentials not configured");
  }

  const url = "https://api.twitter.com/2/tweets";
  const method = "POST";

  // Generate OAuth parameters
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: TWITTER_API_KEY,
    oauth_nonce: crypto.randomUUID().replace(/-/g, ''),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: TWITTER_ACCESS_TOKEN,
    oauth_version: "1.0"
  };

  // Create signature
  const signature = await createOAuthSignature(
    method,
    url,
    oauthParams,
    TWITTER_API_SECRET,
    TWITTER_ACCESS_TOKEN_SECRET
  );

  oauthParams.oauth_signature = signature;

  // Build Authorization header
  const authHeader = "OAuth " + Object.keys(oauthParams)
    .sort()
    .map(key => `${percentEncode(key)}="${percentEncode(oauthParams[key])}"`)
    .join(", ");

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": authHeader,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text: tweetText }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Twitter API error: ${response.status} - ${errorBody}`);
  }

  return response.json();
}
