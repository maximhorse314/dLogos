-- Add x_handle and source columns to campaign_signatures for admin-added signatures
-- This allows tracking signatures added by admins on behalf of X users

-- Add x_handle column (optional, for admin-added signatures)
ALTER TABLE "public"."campaign_signatures"
ADD COLUMN IF NOT EXISTS "x_handle" VARCHAR(50);

-- Add source column to track how the signature was created
ALTER TABLE "public"."campaign_signatures"
ADD COLUMN IF NOT EXISTS "source" VARCHAR(50) DEFAULT 'organic';

-- Add index for x_handle lookups
CREATE INDEX IF NOT EXISTS "idx_campaign_signatures_x_handle"
ON "public"."campaign_signatures" ("x_handle")
WHERE x_handle IS NOT NULL;

-- Add unique constraint to prevent duplicate x_handle signatures per campaign
CREATE UNIQUE INDEX IF NOT EXISTS "idx_campaign_signatures_unique_x_handle"
ON "public"."campaign_signatures" ("campaign_id", "x_handle")
WHERE x_handle IS NOT NULL;

-- Add comment for documentation
COMMENT ON COLUMN "public"."campaign_signatures"."x_handle" IS 'X/Twitter handle for admin-added signatures';
COMMENT ON COLUMN "public"."campaign_signatures"."source" IS 'Source of signature: organic, admin, import';
