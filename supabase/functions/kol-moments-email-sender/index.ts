import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Resend } from "resend";
import React from "react";
import { render } from "@react-email/components";
import KolMomentApprovedEmail from "./_templates/KolMomentApprovedEmail.tsx";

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
        headers: { "Content-Type": "application/json" }
      });
    }

    const payload = await req.json();
    console.log("Payload received:", JSON.stringify(payload, null, 2));

    // Validate payload structure
    if (!payload || payload.table !== "kol_moments") {
      return new Response(JSON.stringify({
        success: false,
        error: "Not a kol-moments event",
        data: null
      }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }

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
        headers: { "Content-Type": "application/json" }
      });
    }

    // Extract data from the payload
    const fanData = payload.fan_data;
    const kolData = payload.kol_data;
    const momentRecord = payload.record;
    const environment = payload.environment;

    // Get recipient email from fan_data (based on migration)
    const recipientEmail = fanData?.email;
    console.log("Recipient email:", recipientEmail);

    if (!recipientEmail) {
      console.error("No recipient email provided in fan_data");
      return new Response(JSON.stringify({
        success: false,
        error: "Recipient email not provided",
        data: null
      }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }

    // Prepare email data based on migration structure
    const firstName = fanData?.first_name || "there";
    const kolFirstName = kolData?.first_name || "";
    const kolLastName = kolData?.last_name || "";
    const kolName = `${kolFirstName} ${kolLastName}`.trim() || "the KOL";
    const momentId = momentRecord?.id;

    // Construct the URL based on environment
    let baseUrl = "dlogos.xyz";
    if (environment === "testnet") {
      baseUrl = "testnet.dlogos.xyz";
    } else if (environment === "local") {
      baseUrl = "localhost:3000";
    }

    const protocol = environment === "local" ? "http" : "https";
    const clipUrl = momentId
      ? `${protocol}://${baseUrl}/${kolData?.x_handle.replace("@", "")}?scrollTo=moments&moment=${momentId}`
      : `${protocol}://${baseUrl}`;

    console.log("Email data prepared:", {
      firstName,
      kolName,
      clipUrl,
      environment
    });

    // Render email template
    console.log("Rendering email template...");
    const emailHtml = await render(React.createElement(KolMomentApprovedEmail, {
      firstName,
      kolName,
      clipUrl
    }));
    console.log("Email template rendered successfully");

    // Send email
    const emailRequest = {
      to: recipientEmail,
      subject: `🎉 Your submitted clip of ${kolName} is live!`,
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
        headers: { "Content-Type": "application/json" }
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
      headers: { "Content-Type": "application/json" }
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
      headers: { "Content-Type": "application/json" }
    });
  }
});
