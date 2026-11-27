-- Add is_featured column to campaign_signatures for admin featuring functionality
-- This allows @dlogos.xyz admins to feature specific comments/signatures

ALTER TABLE campaign_signatures
ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT false;

-- Create index for efficient filtering of featured signatures
CREATE INDEX IF NOT EXISTS idx_campaign_signatures_featured
ON campaign_signatures(campaign_id, is_featured)
WHERE is_featured = true;

-- Add comment for documentation
COMMENT ON COLUMN campaign_signatures.is_featured IS 'Whether this signature is featured by an admin (shown prominently)';
