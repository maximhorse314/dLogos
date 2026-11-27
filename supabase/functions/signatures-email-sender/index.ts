import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Resend } from "resend";
import React from "react";
import { render } from "@react-email/components";
import SignatureWelcomeEmail from "./_templates/SignatureWelcomeEmail.tsx";

type Payload = {
  type: string; // Will be "INSERT", "UPDATE", etc.
  table: string;
  schema: string;
  petition_id: string;
  petition_title: string;
  profile: {
    supabase_user_id?: string;
    first_name?: string;
    email?: string;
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
    
    // Get recipient email from the payload
    const recipientEmail = payload.profile.email;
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

    // Prepare email data
    const firstName = payload.profile.first_name || "there";
    const petitionTitle = payload.petition_title || "the petition";
    console.log("Email data prepared:", { firstName, petitionTitle, petitionId: payload.petition_id });
    
    // Render email template - use await to resolve the Promise<string>
    console.log("Rendering email template...");
    const emailHtml = await render(
      React.createElement(SignatureWelcomeEmail, {
        firstName,
        petitionTitle,
        verificationLink: "https://dlogos.xyz/auth/verify-account",
        petitionUrl: "https://dlogos.xyz/petitions/" + payload.petition_id,
        supabaseUserId: payload.profile.supabase_user_id
      })
    );
    console.log("Email template rendered successfully");
    
    // Send email
    const emailRequest: EmailRequest = {
      to: recipientEmail,
      subject: `🎉 You just sparked a conversation! ${payload.petition_title}`,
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
