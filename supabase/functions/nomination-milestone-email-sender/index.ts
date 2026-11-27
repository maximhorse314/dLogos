import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { Resend } from "resend";
import React from "react";
import { render } from "@react-email/components";
import MilestoneEmail from "./_templates/MilestoneEmail.tsx";

// Milestone thresholds
const MILESTONES = [100, 250, 500, 1000, 2500, 5000, 10000];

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

// Get next milestone given current count
function getNextMilestone(currentCount: number): number | null {
  for (const milestone of MILESTONES) {
    if (currentCount < milestone) {
      return milestone;
    }
  }
  return null;
}

type PendingMilestone = {
  id: string;
  podcast_id: string;
  x_handle: string;
  milestone: number;
};

Deno.serve(async (req) => {
  console.log("Nomination milestone email sender - Request received:", req.method);

  try {
    // Initialize Supabase client
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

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

    // Get environment from app_configs
    const { data: envConfig } = await supabase
      .from("app_configs")
      .select("value")
      .eq("key", "environment")
      .single();
    const environment = envConfig?.value || "production";
    const baseUrl = getBaseUrl(environment);

    // Find nominations that have reached milestones but haven't had emails sent
    const { data: pendingMilestones, error: queryError } = await supabase
      .from("nomination_email_history")
      .select("podcast_id, x_handle, subject")
      .like("subject", "MILESTONE:%");

    if (queryError) {
      console.error("Error querying milestone history:", queryError.message);
    }

    // Create a set of already-processed milestones
    const processedMilestones = new Set<string>();
    if (pendingMilestones) {
      for (const record of pendingMilestones) {
        // Extract milestone number from subject like "MILESTONE: 100 signatures"
        const match = record.subject.match(/MILESTONE: (\d+)/);
        if (match) {
          processedMilestones.add(`${record.podcast_id}:${record.x_handle}:${match[1]}`);
        }
      }
    }

    // Get all unique nomination combinations with their signature counts
    const { data: nominations, error: nomError } = await supabase
      .from("nomination_signatures")
      .select("podcast_id, x_handle")
      .order("podcast_id")
      .order("x_handle");

    if (nomError) {
      console.error("Error querying nominations:", nomError.message);
      return new Response(
        JSON.stringify({
          success: false,
          error: nomError.message,
          data: null
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Group and count signatures per nomination
    const nominationCounts = new Map<string, { podcast_id: string; x_handle: string; count: number }>();
    for (const nom of nominations || []) {
      const key = `${nom.podcast_id}:${nom.x_handle}`;
      const existing = nominationCounts.get(key);
      if (existing) {
        existing.count++;
      } else {
        nominationCounts.set(key, { podcast_id: nom.podcast_id, x_handle: nom.x_handle, count: 1 });
      }
    }

    // Find milestones that need to be processed
    const milestonesToProcess: PendingMilestone[] = [];

    for (const [, nomination] of nominationCounts) {
      for (const milestone of MILESTONES) {
        if (nomination.count >= milestone) {
          const key = `${nomination.podcast_id}:${nomination.x_handle}:${milestone}`;
          if (!processedMilestones.has(key)) {
            milestonesToProcess.push({
              id: key,
              podcast_id: nomination.podcast_id,
              x_handle: nomination.x_handle,
              milestone
            });
          }
        }
      }
    }

    console.log(`Found ${milestonesToProcess.length} milestones to process`);

    if (milestonesToProcess.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          error: null,
          data: { message: "No milestones to process", processed: 0 }
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Process each milestone (limit to first 5 to avoid timeout)
    const toProcess = milestonesToProcess.slice(0, 5);
    const results: { milestone: string; success: boolean; emailsSent: number; error?: string }[] = [];

    for (const milestoneData of toProcess) {
      try {
        console.log(`Processing milestone ${milestoneData.milestone} for ${milestoneData.x_handle}`);

        // Get podcast data
        const { data: podcast } = await supabase
          .from("podcasts")
          .select("id, name, slug")
          .eq("id", milestoneData.podcast_id)
          .single();

        if (!podcast) {
          results.push({
            milestone: milestoneData.id,
            success: false,
            emailsSent: 0,
            error: "Podcast not found"
          });
          continue;
        }

        // Get nominee data (from profiles)
        const cleanHandle = milestoneData.x_handle.replace(/^@/, "").toLowerCase();
        const { data: nominee } = await supabase
          .from("profiles")
          .select("x_handle, first_name, last_name")
          .eq("x_handle", `@${cleanHandle}`)
          .maybeSingle();

        const guestName = nominee?.first_name && nominee?.last_name
          ? `${nominee.first_name} ${nominee.last_name}`.trim()
          : nominee?.first_name || nominee?.last_name || milestoneData.x_handle;

        // Get current signature count
        const count = nominationCounts.get(`${milestoneData.podcast_id}:${milestoneData.x_handle}`)?.count || 0;
        const nextMilestone = getNextMilestone(count);
        const signaturesToNext = nextMilestone ? nextMilestone - count : null;

        // Get all signers for this nomination
        const { data: signers, error: signersError } = await supabase
          .from("nomination_signatures")
          .select("email, first_name, invite_code")
          .eq("podcast_id", milestoneData.podcast_id)
          .eq("x_handle", milestoneData.x_handle);

        if (signersError) {
          results.push({
            milestone: milestoneData.id,
            success: false,
            emailsSent: 0,
            error: signersError.message
          });
          continue;
        }

        // Build nomination URL
        const nominationUrl = `${baseUrl}/podcasts/${podcast.slug}/guests/${milestoneData.x_handle.replace("@", "")}`;

        let emailsSent = 0;

        // Send emails in batches of 10
        const batchSize = 10;
        for (let i = 0; i < signers.length; i += batchSize) {
          const batch = signers.slice(i, i + batchSize);

          for (const signer of batch) {
            if (!signer.email) continue;

            const shareUrl = `${nominationUrl}?ref=${signer.invite_code}`;

            try {
              const emailHtml = await render(
                React.createElement(MilestoneEmail, {
                  firstName: signer.first_name || "there",
                  podcastName: podcast.name,
                  guestName,
                  guestHandle: milestoneData.x_handle,
                  milestoneCount: milestoneData.milestone.toString(),
                  nextMilestone: nextMilestone?.toString() || "the next level",
                  signaturesToNext: signaturesToNext?.toString() || "many",
                  shareUrl,
                  nominationUrl
                })
              );

              const emailSubject = `${milestoneData.milestone} signatures reached for ${guestName} on ${podcast.name}!`;

              const { error: emailError } = await resend.emails.send({
                from: "dLogos <no-reply@updates.dlogos.xyz>",
                to: signer.email,
                subject: emailSubject,
                html: emailHtml
              });

              if (!emailError) {
                emailsSent++;
              } else {
                console.error(`Failed to send to ${signer.email}:`, emailError);
              }
            } catch (renderError) {
              console.error(`Failed to render email for ${signer.email}:`, renderError);
            }
          }

          // Small delay between batches to avoid rate limits
          if (i + batchSize < signers.length) {
            await new Promise(resolve => setTimeout(resolve, 100));
          }
        }

        // Record the milestone in history
        await supabase.from("nomination_email_history").insert({
          podcast_id: milestoneData.podcast_id,
          x_handle: milestoneData.x_handle,
          subject: `MILESTONE: ${milestoneData.milestone} signatures`,
          body_preview: `${milestoneData.milestone} signatures reached for ${guestName} on ${podcast.name}`,
          recipient_count: emailsSent
        });

        results.push({
          milestone: milestoneData.id,
          success: true,
          emailsSent
        });

        console.log(`Milestone ${milestoneData.milestone} processed: ${emailsSent} emails sent`);

      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : "Unknown error";
        console.error(`Error processing milestone ${milestoneData.id}:`, errorMessage);
        results.push({
          milestone: milestoneData.id,
          success: false,
          emailsSent: 0,
          error: errorMessage
        });
      }
    }

    const totalEmailsSent = results.reduce((sum, r) => sum + r.emailsSent, 0);
    const successCount = results.filter(r => r.success).length;

    return new Response(
      JSON.stringify({
        success: true,
        error: null,
        data: {
          message: `Processed ${successCount}/${toProcess.length} milestones`,
          totalEmailsSent,
          remainingMilestones: milestonesToProcess.length - toProcess.length,
          results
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
