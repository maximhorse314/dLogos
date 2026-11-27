import React from "react";
import {
  Body,
  Head,
  Html,
  Preview,
} from "@react-email/components";

interface ScheduleEmailProps {
  recipientName: string;
  petitionTitle: string;
  eventDate: string; // ISO string
  formattedDate: string;
  formattedTime: string;
  location: string;
  petitionUrl?: string;
  message?: string;
  senderName?: string;
  previewText?: string;
  emailType: "event_notification" | "thank_you";
}

const ScheduleEmail: React.FC<ScheduleEmailProps> = ({
  recipientName,
  petitionTitle,
  eventDate,
  formattedDate,
  formattedTime,
  location,
  petitionUrl,
  message,
  senderName = "",
  previewText,
  emailType,
}: ScheduleEmailProps) => {
  // Set message, title and description to event_notification format
  const title = `${formattedDate}, ${formattedTime}`;
  const description = "A conversation you signed up for has been scheduled.";

  // Convert ISO date to event end time (default to 1 hour after start)
  const startDate = new Date(eventDate);
  const endDate = new Date(startDate);
  endDate.setHours(endDate.getHours() + 1);

  // Format dates for calendar
  const calendarStartDate = startDate.toISOString();
  const calendarEndDate = endDate.toISOString();

  // Format dates for calendar links
  const startStr = calendarStartDate.replace(/[-:]/g, "").replace(/\.\d+/g, "");
  const endStr = calendarEndDate.replace(/[-:]/g, "").replace(/\.\d+/g, "");

  // Generate Google Calendar link
  const googleCalendarLink = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(petitionTitle)}&dates=${startStr}/${endStr}&details=${encodeURIComponent(`dLogos conversation: ${petitionTitle}`)}&location=${encodeURIComponent(location)}`;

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
      <Preview>{previewText || title}</Preview>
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
                  <td align="center" style={{ padding: "20px 40px 30px 40px" }}>

                    <p style={{ margin: "0 0 20px 0", fontSize: "18px", lineHeight: "28px", color: "#333333", textAlign: "center", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      Hello {recipientName},
                    </p>

                    <p style={{ margin: "0 0 30px 0", fontSize: "18px", lineHeight: "28px", color: "#333333", textAlign: "center", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      {description}
                    </p>

                    {/* Event Details Box */}
                    <table width="100%" border={0} cellSpacing={0} cellPadding={0} style={{ backgroundColor: "#f9fafb", borderRadius: "10px", marginTop: "20px", marginBottom: "30px" }}>
                      <tr>
                        <td style={{ padding: "25px" }}>
                          <h3 style={{ margin: "0 0 20px 0", color: "#000000", fontSize: "20px", fontWeight: "600", fontFamily: "'Author', 'Inter', sans-serif", textAlign: "center" }}>{petitionTitle}</h3>

                          <p style={{ margin: "10px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                            <strong>Date:</strong> {formattedDate}
                          </p>

                          <p style={{ margin: "10px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                            <strong>Time:</strong> {formattedTime}
                          </p>

                          <p style={{ margin: "10px 0 20px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                            <strong>Location:</strong> <a href={location} style={{ color: "#8247e5", textDecoration: "none" }}>{location}</a>
                          </p>

                          {petitionUrl && (
                          <p style={{ margin: "10px 0 20px 0", fontSize: "16px", lineHeight: "24px", color: "#333333", fontFamily: "'Author', 'Inter', sans-serif" }}>
                            <strong>Link to petition:</strong> <a href={petitionUrl} style={{ color: "#8247e5", textDecoration: "none" }}>{petitionUrl}</a>
                          </p>
                          )}

                          {/* Add to Calendar Button */}
                          <div style={{ textAlign: "center", marginTop: "30px" }}>
                            <a href={googleCalendarLink} style={{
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
                              Add to Google Calendar
                            </a>
                          </div>
                        </td>
                      </tr>
                    </table>

                    <p style={{ margin: "30px 0 0 0", fontSize: "14px", lineHeight: "22px", color: "#777777", textAlign: "center", fontFamily: "'Author', 'Inter', sans-serif" }}>
                      You&apos;re receiving this because you signed a petition and opted-in to notifications.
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

export default ScheduleEmail; 
