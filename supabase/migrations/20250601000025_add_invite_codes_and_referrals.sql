-- Add invite_code column to petition_signatures table
ALTER TABLE "public"."petition_signatures" 
ADD COLUMN "invite_code" VARCHAR(6) DEFAULT NULL;

-- Create unique constraint for invite_code within each petition to ensure uniqueness
CREATE UNIQUE INDEX IF NOT EXISTS "idx_petition_signatures_invite_code_unique" 
ON "public"."petition_signatures" ("petition_id", "invite_code") 
WHERE "invite_code" IS NOT NULL;

-- Create index for fast lookups of invite codes
CREATE INDEX IF NOT EXISTS "idx_petition_signatures_invite_code" 
ON "public"."petition_signatures" ("invite_code") 
WHERE "invite_code" IS NOT NULL;

-- Create petition_referrals table
CREATE TABLE IF NOT EXISTS "public"."petition_referrals" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "petition_id" UUID NOT NULL REFERENCES petitions(id) ON DELETE CASCADE,
    "referrer_signature_id" UUID NOT NULL REFERENCES petition_signatures(id) ON DELETE CASCADE,
    "referred_signature_id" UUID NOT NULL REFERENCES petition_signatures(id) ON DELETE CASCADE,
    "referrer_invite_code" VARCHAR(6) NOT NULL,
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for petition_referrals table
CREATE INDEX IF NOT EXISTS "idx_petition_referrals_petition_id" ON "public"."petition_referrals" ("petition_id");
CREATE INDEX IF NOT EXISTS "idx_petition_referrals_referrer_signature_id" ON "public"."petition_referrals" ("referrer_signature_id");
CREATE INDEX IF NOT EXISTS "idx_petition_referrals_referred_signature_id" ON "public"."petition_referrals" ("referred_signature_id");
CREATE INDEX IF NOT EXISTS "idx_petition_referrals_referrer_invite_code" ON "public"."petition_referrals" ("referrer_invite_code");

-- Create unique constraint to prevent duplicate referrals
CREATE UNIQUE INDEX IF NOT EXISTS "idx_petition_referrals_unique" 
ON "public"."petition_referrals" ("petition_id", "referred_signature_id");

-- Create trigger to update the updated_at column for petition_referrals
CREATE TRIGGER "update_petition_referrals_updated_at"
BEFORE UPDATE ON "public"."petition_referrals"
FOR EACH ROW
EXECUTE FUNCTION "public"."update_updated_at_column"();