-- Add write policies for authenticated users (admin check done in API)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_updates_insert' AND tablename = 'campaign_updates') THEN
        CREATE POLICY "campaign_updates_insert" ON "public"."campaign_updates"
            FOR INSERT WITH CHECK (auth.role() = 'authenticated');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_updates_update' AND tablename = 'campaign_updates') THEN
        CREATE POLICY "campaign_updates_update" ON "public"."campaign_updates"
            FOR UPDATE USING (auth.role() = 'authenticated');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_updates_delete' AND tablename = 'campaign_updates') THEN
        CREATE POLICY "campaign_updates_delete" ON "public"."campaign_updates"
            FOR DELETE USING (auth.role() = 'authenticated');
    END IF;
END
$$;
