import * as React from "react";
import { Body, Head, Html, Preview } from "@react-email/components";

interface PodcastMomentApprovedEmailProps {
  firstName?: string;
  podcastName?: string;
  clipUrl?: string;
}

const PodcastMomentApprovedEmail: React.FC<PodcastMomentApprovedEmailProps> = ({
  firstName = "there",
  podcastName = "the podcast",
  clipUrl = "https://dlogos.xyz/podcasts"
}) => {
  const previewText = `Your clip was approved!`;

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
                    <p style={textStyle}>
                      <strong>Hi {firstName}</strong> 👋,
                    </p>
                    <p style={textStyle}>
                      Great news! Your submitted clip has been approved by the dLogos team and is currently live on the page.
                    </p>
                    <div style={{ textAlign: "center", margin: "30px 0" }}>
                      <a
                        href={clipUrl}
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
                        View Your Clip
                      </a>
                    </div>
                    <p style={textStyle}>
                      This is your chance to amplify your voice and have a bigger impact—share your approved clip with your network to drive more thoughtful discourse and to inspire others to engage with the moments that matter.
                    </p>
                    <p style={textStyle}>
                      Thank you for elevating the conversation,
                    </p>
                    <p style={textStyle}>
                      — The dLogos Team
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

export default PodcastMomentApprovedEmail;
