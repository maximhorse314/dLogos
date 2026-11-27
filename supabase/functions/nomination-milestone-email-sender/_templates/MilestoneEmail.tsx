import * as React from "npm:react";
import { Body, Head, Html, Preview } from "npm:@react-email/components";

interface MilestoneEmailProps {
  firstName?: string;
  podcastName?: string;
  guestName?: string;
  guestHandle?: string;
  milestoneCount?: string;
  nextMilestone?: string;
  signaturesToNext?: string;
  shareUrl?: string;
  nominationUrl?: string;
}

const MilestoneEmail: React.FC<MilestoneEmailProps> = ({
  firstName = "there",
  podcastName = "the podcast",
  guestName = "the guest",
  guestHandle = "@guest",
  milestoneCount = "100",
  nextMilestone = "250",
  signaturesToNext = "150",
  shareUrl = "https://dlogos.xyz",
  nominationUrl = "https://dlogos.xyz"
}) => {
  const previewText = `${milestoneCount} signatures reached! Help us get to ${nextMilestone}`;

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
                    <div style={{
                      background: "linear-gradient(135deg, #8247e5 0%, #a855f7 100%)",
                      borderRadius: "12px",
                      padding: "24px",
                      textAlign: "center",
                      margin: "0 0 25px 0"
                    }}>
                      <p style={{ color: "rgba(255, 255, 255, 0.9)", fontSize: "16px", margin: "0 0 8px 0", fontFamily: "'Author', 'Inter', sans-serif", textTransform: "uppercase", letterSpacing: "1px" }}>
                        MILESTONE REACHED
                      </p>
                      <p style={{ color: "#ffffff", fontSize: "48px", fontWeight: "700", margin: "0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        {milestoneCount}
                      </p>
                      <p style={{ color: "rgba(255, 255, 255, 0.8)", fontSize: "16px", margin: "8px 0 0 0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        signatures for {guestName} on {podcastName}
                      </p>
                    </div>

                    <p style={{ ...textStyle, margin: "0 0 10px 0" }}>
                      Hi {firstName},
                    </p>

                    <p style={{ ...textStyle, margin: "0 0 25px 0" }}>
                      Amazing news! Thanks to supporters like you, the petition to get <strong>{guestName}</strong> ({guestHandle}) on <strong>{podcastName}</strong> has reached <strong>{milestoneCount} signatures</strong>!
                    </p>

                    <p style={textStyle}>
                      This is more than just a number—it's a clear signal to {podcastName} that their audience wants this conversation. Every signature represents someone who believes this dialogue matters.
                    </p>

                    <div style={{
                      background: "#f8f4ff",
                      borderRadius: "8px",
                      padding: "20px",
                      margin: "0 0 25px 0",
                      textAlign: "center"
                    }}>
                      <p style={{ fontSize: "14px", color: "#666", margin: "0 0 8px 0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        Next milestone
                      </p>
                      <p style={{ fontSize: "32px", fontWeight: "700", color: "#8247e5", margin: "0 0 8px 0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        {nextMilestone}
                      </p>
                      <p style={{ fontSize: "14px", color: "#666", margin: "0", fontFamily: "'Author', 'Inter', sans-serif" }}>
                        Only <strong>{signaturesToNext} more</strong> signatures needed!
                      </p>
                    </div>

                    <p style={textStyle}>
                      <strong>Help us get there!</strong> Share this nomination with friends, family, and your social network. The more signatures we gather, the louder our message becomes.
                    </p>

                    <div style={{ textAlign: "center", margin: "30px 0" }}>
                      <a
                        href={shareUrl}
                        style={{
                          display: "inline-block",
                          backgroundColor: "#8247e5",
                          color: "#ffffff",
                          fontFamily: "'Author', 'Inter', sans-serif",
                          fontSize: "16px",
                          fontWeight: "600",
                          textDecoration: "none",
                          padding: "14px 28px",
                          borderRadius: "8px"
                        }}
                      >
                        Share Now
                      </a>
                    </div>

                    <p style={textStyle}>
                      Thank you for being part of this movement. Together, we're making conversations happen.
                    </p>

                    <p style={textStyle}>
                      — The dLogos team
                    </p>

                    <div style={{ textAlign: "center", margin: "30px 0 0 0" }}>
                      <a
                        href={nominationUrl}
                        style={{
                          color: "#8247e5",
                          fontFamily: "'Author', 'Inter', sans-serif",
                          fontSize: "14px",
                          textDecoration: "underline"
                        }}
                      >
                        View Nomination Page
                      </a>
                    </div>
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

export default MilestoneEmail;
