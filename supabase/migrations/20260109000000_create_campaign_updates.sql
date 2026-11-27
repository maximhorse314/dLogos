-- Create campaign_updates table for organizer updates
CREATE TABLE IF NOT EXISTS "public"."campaign_updates" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "campaign_id" UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    "display_name" VARCHAR(100) NOT NULL DEFAULT 'Team dLogos',
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS "idx_campaign_updates_campaign" ON "public"."campaign_updates" ("campaign_id");
CREATE INDEX IF NOT EXISTS "idx_campaign_updates_created" ON "public"."campaign_updates" ("created_at" DESC);

-- Enable RLS
ALTER TABLE "public"."campaign_updates" ENABLE ROW LEVEL SECURITY;

-- RLS policies: Anyone can read, only authenticated admins can write
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_updates_read_all' AND tablename = 'campaign_updates') THEN
        CREATE POLICY "campaign_updates_read_all" ON "public"."campaign_updates"
            FOR SELECT USING (true);
    END IF;
END
$$;

-- Comment on table
COMMENT ON TABLE "public"."campaign_updates" IS 'Organizer updates for campaigns (like GoFundMe updates)';
