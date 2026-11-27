import * as React from "npm:react";
import { Body, Head, Html, Preview } from "npm:@react-email/components";

interface ShareReminderEmailProps {
  firstName?: string;
  guestName?: string;
  podcastName?: string;
  campaignName?: string;
  currentVotes?: string;
  shareUrl?: string;
  // 'nomination' or 'campaign'
  signatureType?: string;
}

const ShareReminderEmail: React.FC<ShareReminderEmailProps> = ({
  firstName = "there",
  guestName = "the guest",
  podcastName = "the podcast",
  campaignName,
  currentVotes = "0",
  shareUrl = "https://dlogos.xyz",
  signatureType = "nomination",
}) => {
  const previewText = "One share doubles the signal.";

  // Pick display name for what they voted on
  const targetName = signatureType === "campaign"
    ? campaignName || "the campaign"
    : `${guestName} on ${podcastName}`;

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
                {/* Logo */}
                <tr>
                  <td align="center" style={{ padding: "40px 40px 20px 40px" }}>
                    <div style={{ margin: "10px 0 0 0" }}>
                      <img src="https://dlogos.xyz/dLogos_full_text_black.png" alt="dLogos" width="200" height="58" style={{ display: "block" }} />
                    </div>
                  </td>
                </tr>

                {/* Body */}
                <tr>
                  <td style={{ padding: "20px 40px 30px 40px" }}>
                    <p style={{ ...textStyle, margin: "0 0 20px 0" }}>
                      Hey {firstName},
                    </p>

                    <p style={{ ...textStyle, margin: "0 0 20px 0" }}>
                      Two days ago you voted to get <strong>{targetName}</strong>.
                    </p>

                    <p style={{ ...textStyle, margin: "0 0 20px 0" }}>
                      That vote counts. A vote plus a share counts more.
                    </p>

                    {/* Vote count highlight */}
                    <div style={{
                      background: "linear-gradient(135deg, #8247e5 0%, #a855f7 100%)",
                      borderRadius: "12px",
                      padding: "20px",
                      textAlign: "center",
                      margin: "0 0 25px 0"
                    }}>
                      <p style={{ color: "rgba(255, 255, 255, 0.8)", fontSize: "14px", margin: "0 0 4px 0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        Current verified votes
                      </p>
                      <p style={{ color: "#ffffff", fontSize: "36px", fontWeight: "700", margin: "0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        {currentVotes}
                      </p>
                    </div>

                    <p style={{ ...textStyle, margin: "0 0 25px 0" }}>
                      Every person you bring in moves it closer to landing the conversation.
                    </p>

                    {/* Share CTA */}
                    <div style={{ textAlign: "center", margin: "30px 0" }}>
                      <a
                        href={shareUrl}
                        style={{
                          display: "inline-block",
                          background: "linear-gradient(135deg, #8247e5 0%, #a855f7 100%)",
                          color: "#ffffff",
                          fontFamily: "'Author', 'Inter', sans-serif",
                          fontSize: "18px",
                          fontWeight: "600",
                          textDecoration: "none",
                          padding: "14px 32px",
                          borderRadius: "8px"
                        }}
                      >
                        Share your vote
                      </a>
                    </div>

                    <p style={{ ...textStyle, margin: "0 0 20px 0", fontSize: "16px", color: "#666" }}>
                      If you know one or two people who'd want this episode to exist, would you send it their way?
                    </p>

                    <p style={{ ...textStyle, margin: "30px 0 0 0" }}>
                      Appreciate you,
                    </p>
                    <p style={{ ...textStyle, margin: "0" }}>
                      The dLogos team
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>

        {/* Footer */}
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

export default ShareReminderEmail;
