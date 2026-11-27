-- Modify the check constraint for the status column in the petitions table
ALTER TABLE "public"."petitions" DROP CONSTRAINT IF EXISTS "petitions_status_check";
ALTER TABLE "public"."petitions" ADD CONSTRAINT "petitions_status_check" 
  CHECK (("status")::text = ANY (ARRAY['active'::character varying, 'funded'::character varying, 'expired'::character varying, 'hidden'::character varying]::text[]));

-- Add comment
COMMENT ON CONSTRAINT "petitions_status_check" ON "public"."petitions" 
  IS 'Status can be one of: active, funded, expired, or hidden'; 