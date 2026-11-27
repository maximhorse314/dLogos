import * as React from "npm:react";
import { Body, Head, Html, Preview } from "npm:@react-email/components";

interface NominationSignatureEmailProps {
  firstName?: string;
  podcastName?: string;
  guestName?: string;
  guestHandle?: string;
  signatureNumber?: string;
  totalSignatures?: string;
  shareUrl?: string;
  xShareUrl?: string;
  nominationUrl?: string;
  inviteCode?: string;
  verifyUrl?: string;
}

const NominationSignatureEmail: React.FC<NominationSignatureEmailProps> = ({
  firstName = "there",
  podcastName = "the podcast",
  guestName = "the guest",
  guestHandle = "@guest",
  signatureNumber = "1",
  totalSignatures = "1",
  shareUrl = "https://dlogos.xyz",
  xShareUrl = "https://twitter.com/intent/tweet",
  nominationUrl = "https://dlogos.xyz",
  inviteCode = "ABC123",
  verifyUrl
}) => {
  const previewText = `You're signature #${signatureNumber}! Help get ${guestName} on ${podcastName}`;

  return (
    <Html>
      <Head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>
          {`
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
          `}
        </style>
      </Head>
      <Preview>{previewText}</Preview>
      <Body style={main}>
        <table width="100%" border={0} cellSpacing={0} cellPadding={0} bgcolor="#f0f0f4">
          <tr>
            <td align="center" style={{ padding: "40px 0" }}>
              <table width="600" border={0} cellSpacing={0} cellPadding={0} bgcolor="#ffffff" style={{ borderRadius: "20px", boxShadow: "0 2px 10px rgba(0, 0, 0, 0.05)" }}>
                <tr>
                  <td align="center" style={{ padding: "40px 40px 20px 40px" }}>
                    <div style={{ margin: "10px 0 0 0" }}>
                      <img src="https://dlogos.xyz/dLogos_full_text_black.png" alt="dLogos" width="200" height="58" style={{ display: "block" }} />
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style={{ padding: "20px 40px 30px 40px" }}>
                    <p style={{ ...textStyle, margin: "0 0 10px 0" }}>
                      Hi {firstName},
                    </p>

                    <p style={{ ...textStyle, margin: "0 0 25px 0" }}>
                      You just signed the petition to get <strong>{guestName}</strong> ({guestHandle}) on <strong>{podcastName}</strong>.
                    </p>

                    <div style={{
                      background: "linear-gradient(135deg, #8247e5 0%, #a855f7 100%)",
                      borderRadius: "12px",
                      padding: "20px",
                      textAlign: "center",
                      margin: "0 0 25px 0"
                    }}>
                      <p style={{ color: "#ffffff", fontSize: "16px", margin: "0 0 8px 0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        You are signature
                      </p>
                      <p style={{ color: "#ffffff", fontSize: "36px", fontWeight: "700", margin: "0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        #{signatureNumber}
                      </p>
                      <p style={{ color: "rgba(255, 255, 255, 0.8)", fontSize: "14px", margin: "8px 0 0 0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        of {totalSignatures} total signatures
                      </p>
                    </div>

                    <p style={textStyle}>
                      <strong>What happens next?</strong>
                    </p>

                    <p style={textStyle}>
                      Your signature is more than just a number—it's a signal to {podcastName} that their audience wants this conversation. The more signatures we gather, the louder that signal becomes.
                    </p>

                    <div style={textStyle}>
                      <p style={{ margin: "0 0 10px 0" }}>Here's how you can help make this happen:</p>
                      <ul style={{ margin: "0", paddingLeft: "20px" }}>
                        <li style={{ marginBottom: "8px" }}>Share your unique link with friends who'd love to see this conversation</li>
                        <li style={{ marginBottom: "8px" }}>Post about it on social media to rally more supporters</li>
                        <li style={{ marginBottom: "8px" }}>Add your voice with a video testimonial</li>
                      </ul>
                    </div>

                    <div style={{
                      background: "#f8f4ff",
                      borderRadius: "8px",
                      padding: "16px",
                      margin: "0 0 25px 0"
                    }}>
                      <p style={{ fontSize: "14px", color: "#666", margin: "0 0 8px 0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        Your unique referral link:
                      </p>
                      <p style={{ fontSize: "14px", color: "#8247e5", margin: "0", fontWeight: "600", wordBreak: "break-all", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        {shareUrl}
                      </p>
                    </div>

                    <div style={{ textAlign: "center", margin: "30px 0" }}>
                      <a
                        href={xShareUrl}
                        style={{
                          display: "inline-block",
                          backgroundColor: "#000000",
                          color: "#ffffff",
                          fontFamily: "'Author', 'Inter', sans-serif",
                          fontSize: "16px",
                          fontWeight: "600",
                          textDecoration: "none",
                          padding: "12px 24px",
                          borderRadius: "8px",
                          marginRight: "12px"
                        }}
                      >
                        Share on X
                      </a>
                      <a
                        href={nominationUrl}
                        style={{
                          display: "inline-block",
                          backgroundColor: "#8247e5",
                          color: "#ffffff",
                          fontFamily: "'Author', 'Inter', sans-serif",
                          fontSize: "16px",
                          fontWeight: "600",
                          textDecoration: "none",
                          padding: "12px 24px",
                          borderRadius: "8px"
                        }}
                      >
                        View nomination
                      </a>
                    </div>

                    {/* Email Verification CTA */}
                    {verifyUrl && (
                      <div style={{
                        background: "#fff7ed",
                        border: "1px solid #fed7aa",
                        borderRadius: "12px",
                        padding: "20px",
                        margin: "25px 0",
                        textAlign: "center"
                      }}>
                        <p style={{
                          fontSize: "18px",
                          fontWeight: "600",
                          color: "#9a3412",
                          margin: "0 0 8px 0",
                          fontFamily: "'Author', 'Inter', sans-serif"
                        }}>
                          Verify your email to unlock all features
                        </p>
                        <p style={{
                          fontSize: "14px",
                          color: "#c2410c",
                          margin: "0 0 16px 0",
                          fontFamily: "'Author', 'Inter', sans-serif"
                        }}>
                          Claim your profile, track your impact, and get updates on this petition.
                        </p>
                        <a
                          href={verifyUrl}
                          style={{
                            display: "inline-block",
                            backgroundColor: "#ea580c",
                            color: "#ffffff",
                            fontFamily: "'Author', 'Inter', sans-serif",
                            fontSize: "16px",
                            fontWeight: "600",
                            textDecoration: "none",
                            padding: "12px 28px",
                            borderRadius: "8px"
                          }}
                        >
                          Verify Email
                        </a>
                      </div>
                    )}

                    <p style={textStyle}>
                      Thank you for being part of this movement. Together, we're shaping conversations that matter.
                    </p>

                    <p style={textStyle}>
                      — The dLogos team
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
        <table width="600" border={0} cellSpacing={0} cellPadding={0}>
          <tr>
            <td style={{ padding: "20px 0", fontSize: "14px", lineHeight: "18px", color: "#666666", textAlign: "center" }}>
              <p style={{ margin: "0" }}>
                dLogos Inc, {new Date().getFullYear()}. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </Body>
    </Html>
  );
};

const main = {
  margin: "0",
  padding: "0",
  fontFamily: "'Author', 'Inter', sans-serif",
  backgroundColor: "#f0f0f4",
  color: "#323232"
};

const textStyle = {
  margin: "0 0 20px 0",
  fontSize: "18px",
  lineHeight: "28px",
  color: "#333333",
  fontFamily: "'Author', 'Inter', sans-serif"
};

export default NominationSignatureEmail;
