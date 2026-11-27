import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";

const resend = new Resend(Deno.env.get("RESEND_API_KEY")!);

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

// Brand config — mirrors utils/brand.ts
const BRANDS: Record<string, { name: string; from: string; color: string; year: string }> = {
  podcastshaper: {
    name: "Podcast Shaper",
    from: "Podcast Shaper <no-reply@updates.dlogos.xyz>",
    color: "#8247e5",
    year: new Date().getFullYear().toString(),
  },
  dlogos: {
    name: "dLogos",
    from: "dLogos <no-reply@updates.dlogos.xyz>",
    color: "#8247e5",
    year: new Date().getFullYear().toString(),
  },
};

function detectBrand(hostname?: string): typeof BRANDS.dlogos {
  if (hostname && (hostname.includes("podcastshaper.com") || hostname.includes("podcastshaper.local"))) {
    return BRANDS.podcastshaper;
  }
  return BRANDS.dlogos;
}

function renderOtpEmail(token: string, brand: typeof BRANDS.dlogos): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${brand.name} - Your OTP Code</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
  </style>
</head>
<body style="margin: 0; padding: 0; font-family: 'Author', 'Inter', sans-serif; background-color: #f0f0f4; color: #323232;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#f0f0f4">
    <tr>
      <td align="center" style="padding: 40px 0;">
        <table width="600" border="0" cellspacing="0" cellpadding="0" bgcolor="#ffffff"
          style="border-radius: 20px; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);">
          <tr>
            <td align="center" style="padding: 40px 40px 20px 40px;">
              <h1 style="margin: 0; color: #000000; font-size: 24px; font-weight: 400; font-family: 'Author', 'Inter', sans-serif;">
                Log in to</h1>
              <h1 style="margin: 10px 0 0 0; color: #000000; font-size: 42px; font-weight: 700; font-family: 'Author', 'Inter', sans-serif;">
                ${brand.name}</h1>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding: 20px 40px 30px 40px;">
              <h2 style="margin: 10px 0 40px 0; color: #333333; font-size: 22px; font-weight: 500; font-family: 'Author', 'Inter', sans-serif;">
                Here's the code you'll need to continue:</h2>
              <div style="margin: 30px 0; text-align: center;">
                <div style="display: inline-block; font-size: 48px; font-weight: 700; color: ${brand.color}; letter-spacing: 0.3em; font-family: 'DM sans', 'Inter', sans-serif;">
                  <span>${token}</span>
                </div>
              </div>
              <p style="margin: 40px 0 20px 0; font-size: 18px; line-height: 28px; color: #333333; text-align: center; font-family: 'Author', 'Inter', sans-serif;">
                Just copy it into the field on the screen you just came from, and you're good to go!
              </p>
              <p style="margin: 0 0 30px 0; font-size: 14px; line-height: 22px; color: #777777; text-align: center; font-family: 'Author', 'Inter', sans-serif;">
                This is a one-time code that expires in 10 minutes. If you didn't sign up for a ${brand.name} account, you can simply ignore this email.
              </p>
            </td>
          </tr>
        </table>
        <table width="600" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td style="padding: 20px 0; font-size: 14px; line-height: 18px; color: #666666; text-align: center;">
              <p style="margin: 0;">${brand.name}, ${brand.year}. All rights reserved.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// Supabase Auth Hook payload types
interface AuthHookPayload {
  user: {
    id: string;
    email: string;
    user_metadata?: {
      brand_origin?: string;
    };
  };
  email_data: {
    token: string;
    token_hash: string;
    redirect_to: string;
    email_action_type: string; // "magic_link", "signup", "recovery", etc.
  };
}

Deno.serve(async (req: Request) => {
  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      });
    }

    const payload: AuthHookPayload = await req.json();
    console.log("Auth send-email hook:", JSON.stringify({
      email: payload.user.email,
      type: payload.email_data.email_action_type,
      brand_origin: payload.user.user_metadata?.brand_origin,
    }));

    const brand = detectBrand(payload.user.user_metadata?.brand_origin);
    const token = payload.email_data.token;
    const emailType = payload.email_data.email_action_type;

    // Build subject line based on email type
    let subject: string;
    switch (emailType) {
      case "magic_link":
      case "signup":
        subject = `Login to ${brand.name}`;
        break;
      case "recovery":
        subject = `Reset your ${brand.name} password`;
        break;
      case "email_change":
        subject = `Confirm your new email for ${brand.name}`;
        break;
      default:
        subject = `Your ${brand.name} verification code`;
    }

    const html = renderOtpEmail(token, brand);

    const { data, error } = await resend.emails.send({
      from: brand.from,
      to: payload.user.email,
      subject,
      html,
    });

    if (error) {
      console.error("Email send failed:", error);
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    console.log("Email sent:", data?.id, "to:", payload.user.email, "brand:", brand.name);

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Auth send-email hook error:", err);
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
