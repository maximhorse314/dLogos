-- Add sharing and SEO fields to campaigns table
-- These allow admins to customize social sharing content per campaign

-- SEO/Social image (fallback to hero_image_url if null)
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS seo_image_url TEXT;

-- Spread modal context (replaces hardcoded ICE_CAMPAIGN_CONTEXT)
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS spread_headline TEXT;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS spread_context TEXT;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS spread_cta TEXT;

-- Share messages for different platforms
-- Structure: [{ "platform": "x"|"whatsapp"|"threads"|"sms", "message": "..." }]
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS share_messages JSONB DEFAULT '[]'::jsonb;

-- Add comment for documentation
COMMENT ON COLUMN campaigns.seo_image_url IS 'Custom image for OG/Twitter meta tags. Falls back to hero_image_url if not set.';
COMMENT ON COLUMN campaigns.spread_headline IS 'Headline shown in the spread/share modal';
COMMENT ON COLUMN campaigns.spread_context IS 'Context paragraph shown in the spread/share modal';
COMMENT ON COLUMN campaigns.spread_cta IS 'Call-to-action text shown in the spread/share modal';
COMMENT ON COLUMN campaigns.share_messages IS 'Platform-specific share messages. Array of {platform, message} objects.';
