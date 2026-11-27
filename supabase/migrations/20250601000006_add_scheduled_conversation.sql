-- Add scheduled conversation related fields to petitions table
ALTER TABLE "public"."petitions" 
  ADD COLUMN IF NOT EXISTS "scheduled_at" TIMESTAMP WITH TIME ZONE DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS "location" TEXT DEFAULT NULL;

-- Add comment for scheduled conversation fields
COMMENT ON COLUMN "public"."petitions"."scheduled_at" IS 'Date and time when the conversation is scheduled';
COMMENT ON COLUMN "public"."petitions"."location" IS 'URL or location of the scheduled conversation';

-- Add notify_event field to petition_signatures
ALTER TABLE "public"."petition_signatures"
  ADD COLUMN IF NOT EXISTS "notify_event" BOOLEAN DEFAULT TRUE;

-- Add comment for notify_event field
COMMENT ON COLUMN "public"."petition_signatures"."notify_event" IS 'Whether to notify the signer of scheduled conversations';
