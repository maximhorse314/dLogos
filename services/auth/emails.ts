import type { Db } from "@/db/client";
import { logEvent } from "@/lib/errors";
import { isDemoMode } from "@/mocks/demo/flags";

/**
 * THE AUTH EMAILS, sent from our server (Vercel) through Resend, one recipient each: the sign-in
 * code, the email-change link and the welcome. Supabase Auth still mints, stores, expires and
 * verifies the codes (`emailCode.ts`); only the sending moved here, from the Send Email hook's edge
 * function (`supabase/functions/auth-send-email`) and the welcome trigger's
 * (`supabase/functions/deep-login-email-sender`), whose templates are ported below.
 */

type Brand = { name: string; from: string; color: string };

const BRANDS = {
  dlogos: { name: "dLogos", from: "dLogos <no-reply@updates.dlogos.xyz>", color: "#8247e5" },
  podcastshaper: { name: "Podcast Shaper", from: "Podcast Shaper <no-reply@updates.dlogos.xyz>", color: "#8247e5" },
} satisfies Record<string, Brand>;

/** The brand a request's host (`brand_origin`) belongs to; dLogos unless it is Podcast Shaper's. */
function brandOf(hostname?: string | null): Brand {
  return hostname && (hostname.includes("podcastshaper.com") || hostname.includes("podcastshaper.local")) ? BRANDS.podcastshaper : BRANDS.dlogos;
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const FONT = "font-family: 'Author', 'Inter', sans-serif;";

/** The card every auth email shares (the hook's layout). */
function card(brand: Brand, title: string, body: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${brand.name} - ${title}</title>
  <style>@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');</style>
</head>
<body style="margin: 0; padding: 0; ${FONT} background-color: #f0f0f4; color: #323232;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#f0f0f4">
    <tr>
      <td align="center" style="padding: 40px 0;">
        <table width="600" border="0" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="border-radius: 20px; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);">
${body}
        </table>
        <table width="600" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td style="padding: 20px 0; font-size: 14px; line-height: 18px; color: #666666; text-align: center;">
              <p style="margin: 0;">${brand.name}, ${new Date().getFullYear()}. All rights reserved.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

const heading = (lead: string, brand: Brand) => `          <tr>
            <td align="center" style="padding: 40px 40px 20px 40px;">
              <h1 style="margin: 0; color: #000000; font-size: 24px; font-weight: 400; ${FONT}">${lead}</h1>
              <h1 style="margin: 10px 0 0 0; color: #000000; font-size: 42px; font-weight: 700; ${FONT}">${brand.name}</h1>
            </td>
          </tr>`;

const note = (text: string) => `<p style="margin: 0 0 30px 0; font-size: 14px; line-height: 22px; color: #777777; text-align: center; ${FONT}">${text}</p>`;

/** The six-digit sign-in code (the hook's OTP template). */
function codeEmail(code: string, brand: Brand): string {
  return card(
    brand,
    "Your OTP Code",
    `${heading("Log in to", brand)}
          <tr>
            <td align="center" style="padding: 20px 40px 30px 40px;">
              <h2 style="margin: 10px 0 40px 0; color: #333333; font-size: 22px; font-weight: 500; ${FONT}">Here's the code you'll need to continue:</h2>
              <div style="margin: 30px 0; text-align: center;">
                <div style="display: inline-block; font-size: 48px; font-weight: 700; color: ${brand.color}; letter-spacing: 0.3em; font-family: 'DM sans', 'Inter', sans-serif;"><span>${escape(code)}</span></div>
              </div>
              <p style="margin: 40px 0 20px 0; font-size: 18px; line-height: 28px; color: #333333; text-align: center; ${FONT}">Just copy it into the field on the screen you just came from, and you're good to go!</p>
              ${note(`This is a one-time code that expires in 10 minutes. If you didn't sign up for a ${brand.name} account, you can simply ignore this email.`)}
            </td>
          </tr>`,
  );
}

/** The new address's confirmation link (the settings page asks the fan to follow it). */
function emailChangeEmail(actionLink: string, brand: Brand): string {
  return card(
    brand,
    "Confirm your new email",
    `${heading("Confirm your new email for", brand)}
          <tr>
            <td align="center" style="padding: 20px 40px 30px 40px;">
              <p style="margin: 10px 0 30px 0; font-size: 18px; line-height: 28px; color: #333333; text-align: center; ${FONT}">Follow this link to make this address your ${brand.name} email:</p>
              <div style="margin: 30px 0; text-align: center;">
                <a href="${escape(actionLink)}" style="display: inline-block; background-color: ${brand.color}; color: #ffffff; ${FONT} font-size: 16px; font-weight: 600; text-decoration: none; padding: 12px 24px; border-radius: 8px;">Confirm email change</a>
              </div>
              ${note("If you didn't ask to change your email, you can simply ignore this email.")}
            </td>
          </tr>`,
  );
}

const P = `margin: 0 0 20px 0; font-size: 18px; line-height: 28px; color: #333333; ${FONT}`;

/** The welcome, sent once a profile is first linked to its Supabase user (the edge function's React template). */
function welcomeEmail(firstName: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');</style>
</head>
<body style="margin: 0; padding: 0; ${FONT} background-color: #f0f0f4; color: #323232;">
  <div style="display: none; max-height: 0; overflow: hidden;">You're in. Now let's shape the podcasts that shape culture.</div>
  <table width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#f0f0f4">
    <tr>
      <td align="center" style="padding: 40px 0;">
        <table width="600" border="0" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="border-radius: 20px; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);">
          <tr>
            <td align="center" style="padding: 40px 40px 20px 40px;">
              <div style="margin: 10px 0 0 0;"><img src="https://dlogos.xyz/dLogos_full_text_black.png" alt="dLogos" width="200" height="58" style="display: block;" /></div>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 40px 30px 40px;">
              <p style="${P}">Hi ${escape(firstName)},</p>
              <p style="${P} margin: 0 0 25px 0;">Welcome to dLogos! You just joined a community of listeners who believe podcasts shouldn't be one-way conversations.</p>
              <p style="${P}">On dLogos, fans don't just listen.<br />They shape what happens next:</p>
              <div style="${P} margin: 0 0 25px 0;">
                <ul style="padding: 0 0 0 20px; margin: 0;">
                  <li style="margin: 0 0 10px 0;">Vote for guests to appear on your favorite podcasts</li>
                  <li style="margin: 0 0 10px 0;">Vote for which podcasts your favorite thinkers should go on</li>
                  <li style="margin: 0 0 10px 0;">Rally others to support the nomination</li>
                  <li style="margin: 0 0 10px 0;">Jumpstart a cultural movement that turns timely conversations into reality</li>
                </ul>
              </div>
              <p style="${P}">Every vote adds weight. Every comment and share on social media is a signal.</p>
              <p style="${P} margin: 0 0 25px 0;">Together, we can open doors for the dialogues that deserve to happen — and make sure they're heard in the right rooms, at the right time.</p>
              <p style="${P}">Your next step?</p>
              <div style="text-align: center; margin: 30px 0;">
                <a href="https://dlogos.xyz/podcasts" style="display: inline-block; background-color: #8247e5; color: #ffffff; ${FONT} font-size: 16px; font-weight: 600; text-decoration: none; padding: 12px 24px; border-radius: 8px;">👉 Explore Live Nominations</a>
              </div>
              <p style="${P}">See who's in the running right now — and add your voice to bring the most important conversations to life.</p>
              <p style="${P}">Thanks for stepping in. You're not just a listener anymore…<br />You're becoming a champion of dialogue.</p>
              <p style="margin: 30px 0 0 0; font-size: 16px; line-height: 24px; color: #333333; ${FONT}">— The dLogos team</p>
            </td>
          </tr>
        </table>
        <table width="600" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td style="padding: 20px 0; font-size: 14px; line-height: 18px; color: #666666; text-align: center;">
              <p style="margin: 0;">dLogos Inc, ${new Date().getFullYear()}. All rights reserved.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

type Email = { from: string; to: string; subject: string; html: string };

/**
 * THE ONE SENDER of the auth emails. Demo mode never reaches Resend (the send is skipped and
 * logged, so a demo sign-in still reaches its code step); a missing key or a Resend refusal is
 * thrown raw for `callService` (or the caller) to report.
 */
async function sendAuthEmail(email: Email): Promise<void> {
  if (isDemoMode()) {
    logEvent("info", "[auth email] demo mode: not sent", { to: email.to, subject: email.subject });
    return;
  }
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not set");
  // Loaded on use: the sign-in actions are on many pages' paths.
  const { Resend } = await import("resend");
  const { error } = await new Resend(apiKey).emails.send(email);
  if (error) throw new Error(`[auth email] Resend refused the email: ${error.name ?? "error"}`, { cause: error });
}

/** The sign-in code to `to`, branded by the request's host. */
export function sendCodeEmail(to: string, code: string, brandOrigin?: string | null): Promise<void> {
  const brand = brandOf(brandOrigin);
  return sendAuthEmail({ from: brand.from, to, subject: `Login to ${brand.name}`, html: codeEmail(code, brand) });
}

/** The email-change confirmation link to the new address `to`. */
export function sendEmailChangeEmail(to: string, actionLink: string, brandOrigin?: string | null): Promise<void> {
  const brand = brandOf(brandOrigin);
  return sendAuthEmail({ from: brand.from, to, subject: `Confirm your new email for ${brand.name}`, html: emailChangeEmail(actionLink, brand) });
}

/**
 * The welcome, once per account: sent by the sign-in actions' effects (in `after()`) when a sign-in
 * first links a profile to its Supabase user (`SignInOutcome.firstLink`). Best-effort: a failure is
 * reported by `callService`, never the sign-in's.
 */
export async function sendWelcomeEmail(_db: Db, input: { email: string; firstName?: string | null }): Promise<void> {
  await sendAuthEmail({
    from: BRANDS.dlogos.from,
    to: input.email,
    subject: "You’re in. Now let’s shape the podcasts that shape culture.",
    html: welcomeEmail(input.firstName?.trim() || "there"),
  });
}
