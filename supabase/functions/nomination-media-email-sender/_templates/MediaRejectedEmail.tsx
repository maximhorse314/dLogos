import * as React from "npm:react";
import { Body, Head, Html, Preview } from "npm:@react-email/components";

interface MediaRejectedEmailProps {
  firstName?: string;
  podcastName?: string;
  guestName?: string;
  guestHandle?: string;
  mediaUrl?: string;
  rejectionReason?: string;
  nominationUrl?: string;
}

const MediaRejectedEmail: React.FC<MediaRejectedEmailProps> = ({
  firstName = "there",
  podcastName = "the podcast",
  guestName = "the guest",
  guestHandle = "@guest",
  mediaUrl = "https://example.com",
  rejectionReason = "The content did not meet our community guidelines.",
  nominationUrl = "https://dlogos.xyz"
}) => {
  const previewText = `Update on your media submission`;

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
                      Thank you for submitting media for <strong>{guestName}</strong> ({guestHandle}) on <strong>{podcastName}</strong>. After review, we were unable to approve your submission.
                    </p>

                    <div style={{
                      background: "#fef2f2",
                      borderRadius: "8px",
                      padding: "16px",
                      margin: "0 0 25px 0",
                      borderLeft: "4px solid #ef4444"
                    }}>
                      <p style={{ fontSize: "14px", color: "#991b1b", margin: "0 0 8px 0", fontWeight: "600", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        Reason:
                      </p>
                      <p style={{ fontSize: "14px", color: "#7f1d1d", margin: "0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        {rejectionReason}
                      </p>
                    </div>

                    <div style={{
                      background: "#f8f8f8",
                      borderRadius: "8px",
                      padding: "16px",
                      margin: "0 0 25px 0"
                    }}>
                      <p style={{ fontSize: "14px", color: "#666", margin: "0 0 8px 0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        Submitted link:
                      </p>
                      <p style={{ fontSize: "14px", color: "#999", margin: "0", wordBreak: "break-all", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        {mediaUrl}
                      </p>
                    </div>

                    <p style={textStyle}>
                      We encourage you to submit different content that aligns with our guidelines. Your contributions help build momentum for this nomination.
                    </p>

                    <div style={{ textAlign: "center", margin: "30px 0" }}>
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
                        Visit Nomination Page
                      </a>
                    </div>

                    <p style={textStyle}>
                      If you have questions about this decision, please reach out to us.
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

export default MediaRejectedEmail;
