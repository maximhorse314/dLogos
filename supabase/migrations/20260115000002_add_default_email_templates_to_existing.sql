-- Add default email templates to all existing campaigns that don't have one
-- This ensures all petitions have a signature confirmation email enabled

INSERT INTO campaign_email_templates (campaign_id, name, subject, html_template, trigger_type, is_active)
SELECT
    c.id as campaign_id,
    'Signature Confirmation' as name,
    'You demanded coverage of {{campaignTitle}} - Here''s how to help' as subject,
    '<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Thanks for signing</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <h1 style="color: #111; font-size: 24px; margin-bottom: 16px;">Thanks for signing, {{firstName}}!</h1>

  <p style="font-size: 16px; margin-bottom: 16px;">You''re one of <strong>{{signatureCount}}</strong> people calling for more coverage of this important issue.</p>

  <h2 style="color: #111; font-size: 18px; margin-top: 24px; margin-bottom: 12px;">You can help by:</h2>
  <ol style="font-size: 16px; padding-left: 20px;">
    <li style="margin-bottom: 8px;"><a href="{{petitionUrl}}" style="color: #2563eb;">Voting on who should speak about this</a></li>
    <li style="margin-bottom: 8px;"><a href="{{shareUrl}}" style="color: #2563eb;">Sharing the petition</a> with friends and family</li>
    <li style="margin-bottom: 8px;">Tagging journalists and podcasters who should see this</li>
  </ol>

  <h2 style="color: #111; font-size: 18px; margin-top: 24px; margin-bottom: 12px;">We''ll update you when:</h2>
  <ul style="font-size: 16px; padding-left: 20px; color: #555;">
    <li style="margin-bottom: 8px;">We reach milestone signatures</li>
    <li style="margin-bottom: 8px;">Media outlets start covering it</li>
    <li style="margin-bottom: 8px;">Podcasts book guests to discuss it</li>
  </ul>

  <div style="margin-top: 24px; text-align: center;">
    <a href="{{xShareUrl}}" style="display: inline-block; background: #000; color: #fff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600;">Share on X</a>
  </div>

  <p style="font-size: 14px; color: #666; margin-top: 32px; padding-top: 16px; border-top: 1px solid #eee;">
    — The dLogos Team
  </p>
</body>
</html>' as html_template,
    'signature' as trigger_type,
    true as is_active
FROM campaigns c
WHERE c.deleted_at IS NULL
AND NOT EXISTS (
    SELECT 1 FROM campaign_email_templates cet
    WHERE cet.campaign_id = c.id
    AND cet.trigger_type = 'signature'
    AND cet.is_active = true
);
