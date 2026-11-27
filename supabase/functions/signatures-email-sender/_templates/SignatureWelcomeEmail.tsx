import * as React from "react";
import {
  Body,
  Head,
  Html,
  Preview,
} from "@react-email/components";

interface SignatureWelcomeEmailProps {
  firstName: string;
  petitionTitle: string;
  verificationLink: string;
  petitionUrl: string;
  supabaseUserId?: string;
}

const SignatureWelcomeEmail: React.FC<SignatureWelcomeEmailProps> = ({
  firstName,
  petitionTitle,
  verificationLink,
  petitionUrl,
  supabaseUserId,
}: SignatureWelcomeEmailProps) => {
  const previewText = `You successfully signed a petition on dLogos for “${petitionTitle}”`;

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
                {/* Header */}
                <tr>
                  <td align="center" style={{ padding: "40px 40px 20px 40px" }}>
                    <div style={{ margin: "10px 0 0 0" }}>
                      <img src="https://dlogos.xyz/dLogos_full_text_black.png" alt="dLogos" width="200" height="58" style={{ display: "block" }} />
                    </div>
                  </td>
                </tr>

                {/* Content */}
                <tr>
                  <td style={{ padding: "20px 40px 30px 40px" }}>
                    <p style={{ margin: "0 0 20px 0", fontSize: "18px", lineHeight: "28px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      <strong>Hi {firstName}</strong> 👋,
                    </p>

                    <p style={{ margin: "0 0 20px 0", fontSize: "18px", lineHeight: "28px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      You just signed <strong><a href={petitionUrl} style={{ color: "#8247e5", textDecoration: "none" }}>"{petitionTitle}"</a></strong> on dLogos and sent a powerful signal: <em>this conversation matters.</em>
                    </p>

                    {!supabaseUserId && (
                      <>
                        <p style={{ margin: "0 0 20px 0", fontSize: "18px", lineHeight: "28px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                          ✅ Before we can count your signature, we just need you to verify your account:
                        </p>

                        {/* Verification Button */}
                        <div style={{ textAlign: "center", margin: "30px 0" }}>
                          <a href={verificationLink} style={{
                            display: "inline-block",
                            backgroundColor: "#8247e5",
                            color: "#ffffff",
                            fontFamily: "'Author', 'Inter', sans-serif",
                            fontSize: "16px",
                            fontWeight: "600",
                            textDecoration: "none",
                            padding: "12px 24px",
                            borderRadius: "8px",
                          }}>
                            Complete Verification
                          </a>
                        </div>
                      </>
                    )}

                    <h3 style={{ margin: "30px 0 15px 0", color: "#000000", fontSize: "20px", fontWeight: "600", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      What happens next?
                    </h3>

                    <p style={{ margin: "0 0 15px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      <strong>Momentum builds.</strong> Every new signature pushes the petition closer to the spotlight.
                    </p>

                    <p style={{ margin: "0 0 15px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      <strong>Voices get louder.</strong> Key hosts and thought leaders track the rising energy—and decide which conversations to champion.
                    </p>

                    <p style={{ margin: "0 0 30px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      <strong>Value is created—together.</strong> From richer ideas to funds for aligned causes, dLogos turns collective curiosity into real-world change.
                    </p>

                    <h3 style={{ margin: "30px 0 15px 0", color: "#000000", fontSize: "20px", fontWeight: "600", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      Keep the flywheel turning
                    </h3>

                    <table width="100%" border={0} cellSpacing={0} cellPadding={0} style={{ backgroundColor: "#f9fafb", borderRadius: "10px", marginTop: "20px", marginBottom: "30px" }}>
                      <tr>
                        <td style={{ padding: "25px" }}>
                          <p style={{ margin: "0 0 15px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                            Share with your friends who may enjoy this conversation:
                          </p>
                          <div style={{ textAlign: "center", margin: "15px 0" }}>
                            <a href={`${petitionUrl}/share`} style={{
                              display: "inline-block",
                              backgroundColor: "#ffffff",
                              color: "#8247e5",
                              fontFamily: "'Author', 'Inter', sans-serif",
                              fontSize: "16px",
                              fontWeight: "600",
                              textDecoration: "none",
                              padding: "12px 24px",
                              borderRadius: "8px",
                              border: "2px solid #8247e5"
                            }}>
                              Share With Friends
                            </a>
                          </div>

                          <p style={{ margin: "15px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                            Drop a comment or question you most want answered:
                          </p>
                          <div style={{ textAlign: "center", margin: "15px 0" }}>
                            <a href={`${petitionUrl}/comment`} style={{
                              display: "inline-block",
                              backgroundColor: "#ffffff",
                              color: "#8247e5",
                              fontFamily: "'Author', 'Inter', sans-serif",
                              fontSize: "16px",
                              fontWeight: "600",
                              textDecoration: "none",
                              padding: "12px 24px",
                              borderRadius: "8px",
                              border: "2px solid #8247e5"
                            }}>
                              Add Your Voice
                            </a>
                          </div>

                          <p style={{ margin: "15px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                            Or explore other petitions that resonate with you:
                          </p>
                          <div style={{ textAlign: "center", margin: "15px 0" }}>
                            <a href="https://dlogos.xyz" style={{
                              display: "inline-block",
                              backgroundColor: "#ffffff",
                              color: "#8247e5",
                              fontFamily: "'Author', 'Inter', sans-serif",
                              fontSize: "16px",
                              fontWeight: "600",
                              textDecoration: "none",
                              padding: "12px 24px",
                              borderRadius: "8px",
                              border: "2px solid #8247e5"
                            }}>
                              Explore More Petitions
                            </a>
                          </div>
                        </td>
                      </tr>
                    </table>

                    <p style={{ margin: "30px 0 15px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      We're just getting started, and we're thrilled you're part of it.
                    </p>

                    <p style={{ margin: "30px 0 0 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      Let's shape the conversation,<br />
                      —The dLogos Team
                    </p>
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
            </td>
          </tr>
        </table>
      </Body>
    </Html>
  );
};

// Main style
const main = {
  margin: "0",
  padding: "0",
  fontFamily: "'Author', 'Inter', sans-serif",
  backgroundColor: "#f0f0f4",
  color: "#323232"
};

export default SignatureWelcomeEmail; 
