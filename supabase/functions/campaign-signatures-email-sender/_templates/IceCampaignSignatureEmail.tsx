import * as React from "react";
import {
  Body,
  Head,
  Html,
  Preview,
} from "@react-email/components";

interface IceCampaignSignatureEmailProps {
  firstName: string;
  signatureCount: string;
  shareUrl: string;
  xShareUrl: string;
  voiceUrl: string;
  nominateUrl: string;
  gofundmeUrl: string;
}

const IceCampaignSignatureEmail: React.FC<IceCampaignSignatureEmailProps> = ({
  firstName,
  signatureCount,
  shareUrl,
  xShareUrl,
  voiceUrl,
  nominateUrl,
  gofundmeUrl,
}: IceCampaignSignatureEmailProps) => {
  const previewText = `You're one of ${signatureCount} people demanding answers for Renee Good.`;

  return (
    <Html>
      <Head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <Preview>{previewText}</Preview>
      <Body style={main}>
        <div style={container}>
          <p style={paragraph}>
            <strong>{firstName},</strong>
          </p>

          <p style={paragraph}>
            You're one of <strong>{signatureCount}</strong> people demanding answers for Renee Good.
          </p>

          <p style={paragraph}>
            Renee was a 37-year-old mother. On Tuesday morning, she was shot and killed by an ICE agent in Minneapolis—while watching out for her neighbors. The federal government is calling it self-defense. The videos show something else.
          </p>

          <p style={paragraph}>
            Her 6-year-old is now without a mother.
          </p>

          <p style={{ ...paragraph, marginTop: "24px" }}>
            <strong>Four ways to make your signature count:</strong>
          </p>

          <p style={paragraph}>
            <strong>1. Share this</strong> — The government is controlling the narrative. Don't let them.<br />
            <a href={xShareUrl} style={link}>SHARE ON X</a> · <a href={shareUrl} style={link}>SHARE ON INSTAGRAM</a> · <a href={shareUrl} style={link}>COPY LINK</a>
          </p>

          <p style={paragraph}>
            <strong>2. Support the family</strong> — Funeral costs, legal fees, a child who needs care.<br />
            <a href={gofundmeUrl} style={link}>CHIP IN →</a>
          </p>

          <p style={paragraph}>
            <strong>3. Record a 60-second video</strong> — Tell the world why you signed.<br />
            <a href={voiceUrl} style={link}>ADD YOUR VOICE →</a>
          </p>

          <p style={paragraph}>
            <strong>4. Tell us where this conversation should spread</strong> — What podcasts do you listen to? Which shows should cover Renee's story? We'll pitch them.<br />
            <a href={nominateUrl} style={link}>SUGGEST A SHOW →</a>
          </p>

          <p style={quote}>
            "This senseless killing of this woman who was in her car... The longer they are in Minnesota, the less safe people are."<br />
            <span style={quoteAttribution}>— Sen. Tina Smith</span>
          </p>

          <p style={paragraph}>
            Here's how dLogos works: You don't just sign and hope. You tell us which shows and voices should amplify this story—and we make it happen. When your podcast picks it up, you'll be the first to know.
          </p>

          <p style={paragraph}>
            We'll keep you updated as this moves. When we hit 50,000 signatures, we deliver them to the Hennepin County Attorney.
          </p>

          <p style={paragraph}>
            You started something. Keep going.
          </p>

          <p style={paragraph}>
            —Team dLogos
          </p>

          <p style={footer}>
            dLogos Inc, {new Date().getFullYear()}
          </p>
        </div>
      </Body>
    </Html>
  );
};

const main = {
  backgroundColor: "#ffffff",
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  fontSize: "16px",
  lineHeight: "1.6",
  color: "#333333",
};

const container = {
  maxWidth: "600px",
  margin: "0 auto",
  padding: "40px 20px",
};

const paragraph = {
  margin: "0 0 16px 0",
  fontSize: "16px",
  lineHeight: "1.6",
  color: "#333333",
};

const link = {
  color: "#0066cc",
  textDecoration: "underline",
};

const quote = {
  margin: "24px 0",
  padding: "16px",
  borderLeft: "3px solid #cccccc",
  fontStyle: "italic",
  color: "#555555",
  fontSize: "15px",
  lineHeight: "1.5",
};

const quoteAttribution = {
  fontStyle: "normal",
  fontSize: "14px",
  color: "#666666",
};

const footer = {
  marginTop: "32px",
  paddingTop: "16px",
  borderTop: "1px solid #eeeeee",
  fontSize: "13px",
  color: "#999999",
};

export default IceCampaignSignatureEmail;
