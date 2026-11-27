import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Resend } from "resend";
import React from "react";
import { render } from "@react-email/components";
import PodcastMomentApprovedEmail from "./_templates/PodcastMomentApprovedEmail.tsx";

Deno.serve(async (req) => {
  console.log("Request received:", req.method);
  try {
    if (req.method !== "POST") {
      console.log("Method not allowed:", req.method);
      return new Response(JSON.stringify({
        success: false,
        error: "Method not allowed",
        data: null
      }), {
        status: 405,
        headers: {
          "Content-Type": "application/json"
        }
      });
    }
    const payload = await req.json();
    console.log("Payload received:", JSON.stringify(payload, null, 2));
    const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
    console.log("Resend initialized:", !!resend);
    if (!resend) {
      console.error("Failed to initialize Resend email service");
      return new Response(JSON.stringify({
        success: false,
        error: "Failed to initialize email service",
        data: null
      }), {
        status: 500,
        headers: {
          "Content-Type": "application/json"
        }
      });
    }
    // Get recipient email from the payload
    const recipientEmail = payload.profile.email;
    console.log("Recipient email:", recipientEmail);
    if (!recipientEmail) {
      console.error("No recipient email provided in payload");
      return new Response(JSON.stringify({
        success: false,
        error: "Recipient email not provided",
        data: null
      }), {
        status: 400,
        headers: {
          "Content-Type": "application/json"
        }
      });
    }
    // Prepare email data
    const firstName = payload.profile.first_name || "there";
    const podcastName = payload.podcast_data?.name ?? "the podcast";
    const podcastSlug = payload.podcast_data?.slug;
    const momentId = payload.record?.id;
    const environment = payload.environment;

    // Construct the URL based on environment
    let baseUrl = "dlogos.xyz";
    if (environment === "testnet") {
      baseUrl = "testnet.dlogos.xyz";
    } else if (environment === "local") {
      baseUrl = "localhost:3000";
    }

    const protocol = environment === "local" ? "http" : "https";
    const clipUrl = podcastSlug && momentId ? `${protocol}://${baseUrl}/podcasts/${podcastSlug}?scrollTo=moments&moment=${momentId}` : `${protocol}://${baseUrl}/podcasts`;
    console.log("Email data prepared:", {
      firstName,
      podcastName,
      clipUrl,
      environment
    });
    // Render email template
    console.log("Rendering email template...");
    console.log(clipUrl);
    const emailHtml = await render(React.createElement(PodcastMomentApprovedEmail, {
      firstName,
      podcastName,
      clipUrl
    }));
    console.log("Email template rendered successfully");
    // Send email
    const emailRequest = {
      to: recipientEmail,
      subject: `🎉 Your submitted clip of ${podcastName} is live!`,
      html: emailHtml
    };
    console.log("Sending email to:", emailRequest.to);
    const { data, error } = await resend.emails.send({
      from: "dLogos <no-reply@updates.dlogos.xyz>",
      to: emailRequest.to,
      subject: emailRequest.subject,
      html: emailRequest.html
    });
    if (error) {
      console.error("Email sending failed:", error);
      return new Response(JSON.stringify({
        success: false,
        error: error.message,
        data: null
      }), {
        status: 500,
        headers: {
          "Content-Type": "application/json"
        }
      });
    }
    console.log("Email sent successfully:", data);
    return new Response(JSON.stringify({
      success: true,
      error: null,
      data: {
        id: data?.id || "unknown"
      }
    }), {
      status: 200,
      headers: {
        "Content-Type": "application/json"
      }
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "An unknown error occurred";
    console.error("Unhandled exception:", errorMessage, err);
    return new Response(JSON.stringify({
      success: false,
      error: errorMessage,
      data: null
    }), {
      status: 500,
      headers: {
        "Content-Type": "application/json"
      }
    });
  }
});
