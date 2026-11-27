interface ScheduleEmailProps {
  recipientName: string;
  petitionTitle: string;
  eventDate: string;
  formattedDate: string;
  formattedTime: string;
  location: string;
  petitionUrl?: string;
  previewText?: string;
}

export function renderScheduleEmail(props: ScheduleEmailProps): string {
  const {
    recipientName,
    petitionTitle,
    eventDate,
    formattedDate,
    formattedTime,
    location,
    petitionUrl,
    previewText,
  } = props;

  const title = `${formattedDate}, ${formattedTime}`;

  const startDate = new Date(eventDate);
  const endDate = new Date(startDate);
  endDate.setHours(endDate.getHours() + 1);

  const startStr = startDate.toISOString().replace(/[-:]/g, "").replace(/\.\d+/g, "");
  const endStr = endDate.toISOString().replace(/[-:]/g, "").replace(/\.\d+/g, "");

  const googleCalendarLink = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(petitionTitle)}&dates=${startStr}/${endStr}&details=${encodeURIComponent(`dLogos conversation: ${petitionTitle}`)}&location=${encodeURIComponent(location)}`;

  const petitionLinkHtml = petitionUrl
    ? `<p style="margin:10px 0 20px 0;font-size:16px;line-height:24px;color:#333333;font-family:'Inter',sans-serif"><strong>Link to petition:</strong> <a href="${petitionUrl}" style="color:#8247e5;text-decoration:none">${petitionUrl}</a></p>`
    : "";

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
</head>
<body style="margin:0;padding:0;font-family:'Inter',sans-serif;background-color:#f0f0f4;color:#323232">
  <span style="display:none;max-height:0;overflow:hidden">${previewText || title}</span>
  <table width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#f0f0f4">
    <tr>
      <td align="center" style="padding:40px 0">
        <table width="600" border="0" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="border-radius:20px;box-shadow:0 2px 10px rgba(0,0,0,0.05)">
          <tr>
            <td align="center" style="padding:40px 40px 20px 40px">
              <img src="https://dlogos.xyz/dLogos_full_text_black.png" alt="dLogos" width="200" height="58" style="display:block;margin:10px 0 0 0" />
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:20px 40px 30px 40px">
              <p style="margin:0 0 20px 0;font-size:18px;line-height:28px;color:#333333;text-align:center;font-family:'Inter',sans-serif">Hello ${recipientName},</p>
              <p style="margin:0 0 30px 0;font-size:18px;line-height:28px;color:#333333;text-align:center;font-family:'Inter',sans-serif">A conversation you signed up for has been scheduled.</p>
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color:#f9fafb;border-radius:10px;margin-top:20px;margin-bottom:30px">
                <tr>
                  <td style="padding:25px">
                    <h3 style="margin:0 0 20px 0;color:#000000;font-size:20px;font-weight:600;font-family:'Inter',sans-serif;text-align:center">${petitionTitle}</h3>
                    <p style="margin:10px 0;font-size:16px;line-height:24px;color:#333333;font-family:'Inter',sans-serif"><strong>Date:</strong> ${formattedDate}</p>
                    <p style="margin:10px 0;font-size:16px;line-height:24px;color:#333333;font-family:'Inter',sans-serif"><strong>Time:</strong> ${formattedTime}</p>
                    <p style="margin:10px 0 20px 0;font-size:16px;line-height:24px;color:#333333;font-family:'Inter',sans-serif"><strong>Location:</strong> <a href="${location}" style="color:#8247e5;text-decoration:none">${location}</a></p>
                    ${petitionLinkHtml}
                    <div style="text-align:center;margin-top:30px">
                      <a href="${googleCalendarLink}" style="display:inline-block;background-color:#8247e5;color:#ffffff;font-family:'Inter',sans-serif;font-size:16px;font-weight:600;text-decoration:none;padding:12px 24px;border-radius:8px">Add to Google Calendar</a>
                    </div>
                  </td>
                </tr>
              </table>
              <p style="margin:30px 0 0 0;font-size:14px;line-height:22px;color:#777777;text-align:center;font-family:'Inter',sans-serif">You're receiving this because you signed a petition and opted-in to notifications.</p>
            </td>
          </tr>
        </table>
        <table width="600" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td style="padding:20px 0;font-size:14px;line-height:18px;color:#666666;text-align:center">
              <p style="margin:0">dLogos Inc, ${new Date().getFullYear()}. All rights reserved.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
