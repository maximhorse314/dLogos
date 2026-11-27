-- Create campaign_catalysts table for Key Catalysts section
CREATE TABLE IF NOT EXISTS campaign_catalysts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  name VARCHAR(200) NOT NULL,
  image_url TEXT,
  social_url TEXT,
  descriptor VARCHAR(100),
  display_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_campaign_catalysts_campaign ON campaign_catalysts(campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaign_catalysts_order ON campaign_catalysts(campaign_id, display_order);

-- Enable RLS
ALTER TABLE campaign_catalysts ENABLE ROW LEVEL SECURITY;

-- RLS Policies
DO $$
BEGIN
    -- Public read
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_catalysts_select' AND tablename = 'campaign_catalysts') THEN
        CREATE POLICY "campaign_catalysts_select" ON "public"."campaign_catalysts"
            FOR SELECT USING (true);
    END IF;

    -- Admin write (service role bypasses, frontend checks admin)
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_catalysts_insert' AND tablename = 'campaign_catalysts') THEN
        CREATE POLICY "campaign_catalysts_insert" ON "public"."campaign_catalysts"
            FOR INSERT WITH CHECK (auth.role() = 'authenticated');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_catalysts_update' AND tablename = 'campaign_catalysts') THEN
        CREATE POLICY "campaign_catalysts_update" ON "public"."campaign_catalysts"
            FOR UPDATE USING (auth.role() = 'authenticated');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_catalysts_delete' AND tablename = 'campaign_catalysts') THEN
        CREATE POLICY "campaign_catalysts_delete" ON "public"."campaign_catalysts"
            FOR DELETE USING (auth.role() = 'authenticated');
    END IF;
END
$$;

-- Trigger for updated_at
CREATE OR REPLACE TRIGGER update_campaign_catalysts_updated_at
    BEFORE UPDATE ON campaign_catalysts
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();
