import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Resend } from "resend";
import React from "react";
import { render } from "@react-email/components";
import PodcastWelcomeEmail from "./_templates/PodcastWelcomeEmail.tsx";

type Payload = {
  type: string; // Will be "INSERT", "UPDATE", etc.
  table: string;
  schema: string;
  record: {
    first_name: string;
    email: string;
  };
};

type EmailRequest = {
  to: string;
  subject: string;
  html: string;
};

Deno.serve(async (req) => {
  console.log("Request received:", req.method);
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
    
    // Prepare email data
    const firstName = payload.record.first_name || "there";
    console.log("Email data prepared:", { firstName });
    
    // Render email template - use await to resolve the Promise<string>
    console.log("Rendering email template...");
    const emailHtml = await render(
      React.createElement(PodcastWelcomeEmail, {
        firstName
      })
    );
    console.log("Email template rendered successfully");
    
    // Send email
    const emailRequest: EmailRequest = {
      to: payload.record.email,
      subject: "You’re in. Now let’s shape the podcasts that shape culture.",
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
        data: { id: data?.id || "unknown" }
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
