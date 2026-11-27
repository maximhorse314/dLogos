-- Update existing email templates with better subject line
UPDATE campaign_email_templates
SET subject = 'You signed a petition for {{campaignTitle}} - Here''s how to help'
WHERE trigger_type = 'signature'
AND subject LIKE '%demanded coverage%';
