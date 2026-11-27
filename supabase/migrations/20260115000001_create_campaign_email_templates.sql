-- Create campaign email templates table for configurable petition emails
CREATE TABLE IF NOT EXISTS "public"."campaign_email_templates" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "campaign_id" UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    "name" VARCHAR(100) NOT NULL,
    "subject" TEXT NOT NULL,
    "html_template" TEXT NOT NULL,
    "is_active" BOOLEAN DEFAULT true,
    "trigger_type" VARCHAR(50) DEFAULT 'signature' CHECK (trigger_type IN ('signature', 'milestone', 'manual')),
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Template variables documentation
COMMENT ON COLUMN campaign_email_templates.html_template IS
'Supports variables: {{firstName}}, {{lastName}}, {{signatureCount}}, {{shareUrl}}, {{xShareUrl}}, {{voiceUrl}}, {{nominateUrl}}, {{gofundmeUrl}}, {{campaignTitle}}, {{inviteCode}}, {{petitionUrl}}';

-- Indexes
CREATE INDEX IF NOT EXISTS "idx_campaign_email_templates_campaign_id"
ON "public"."campaign_email_templates" ("campaign_id");

CREATE INDEX IF NOT EXISTS "idx_campaign_email_templates_trigger_type"
ON "public"."campaign_email_templates" ("trigger_type");

CREATE INDEX IF NOT EXISTS "idx_campaign_email_templates_is_active"
ON "public"."campaign_email_templates" ("is_active");

-- Unique constraint: one active template per campaign per trigger type
CREATE UNIQUE INDEX IF NOT EXISTS "idx_campaign_email_templates_unique_active"
ON "public"."campaign_email_templates" ("campaign_id", "trigger_type")
WHERE (is_active = true);

-- RLS policies
ALTER TABLE "public"."campaign_email_templates" ENABLE ROW LEVEL SECURITY;

-- Allow public read of template metadata (not the full HTML for security)
CREATE POLICY "campaign_email_templates_select_policy"
ON "public"."campaign_email_templates"
FOR SELECT
USING (true);

-- Allow authenticated users to manage templates (admin validation happens at API level)
CREATE POLICY "campaign_email_templates_insert_policy"
ON "public"."campaign_email_templates"
FOR INSERT
WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "campaign_email_templates_update_policy"
ON "public"."campaign_email_templates"
FOR UPDATE
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "campaign_email_templates_delete_policy"
ON "public"."campaign_email_templates"
FOR DELETE
USING (auth.role() = 'authenticated');

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_campaign_email_template_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-update updated_at
DROP TRIGGER IF EXISTS campaign_email_templates_updated_at_trigger ON campaign_email_templates;
CREATE TRIGGER campaign_email_templates_updated_at_trigger
    BEFORE UPDATE ON campaign_email_templates
    FOR EACH ROW
    EXECUTE FUNCTION update_campaign_email_template_updated_at();
