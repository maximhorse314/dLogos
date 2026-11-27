-- Create the signature_likes table
CREATE TABLE IF NOT EXISTS "public"."signature_likes" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "signature_id" UUID NOT NULL,
    "profile_id" UUID NOT NULL REFERENCES profiles(id),
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add foreign key to signature_id referencing petition_signatures table
ALTER TABLE "public"."signature_likes" 
ADD CONSTRAINT "signature_likes_signature_id_fkey" 
FOREIGN KEY ("signature_id") REFERENCES "public"."petition_signatures"("id") ON DELETE CASCADE;

-- Create a unique constraint to prevent duplicate likes
CREATE UNIQUE INDEX "idx_signature_likes_signature_profile" 
ON "public"."signature_likes" ("signature_id", "profile_id");

-- Create indexes for faster lookups
CREATE INDEX IF NOT EXISTS "idx_signature_likes_signature_id" ON "public"."signature_likes" ("signature_id");
CREATE INDEX IF NOT EXISTS "idx_signature_likes_profile_id" ON "public"."signature_likes" ("profile_id");

-- Create trigger to update the updated_at column
CREATE TRIGGER "update_signature_likes_updated_at"
BEFORE UPDATE ON "public"."signature_likes"
FOR EACH ROW
EXECUTE FUNCTION "public"."update_updated_at_column"();

-- Add comments explaining the table purpose
COMMENT ON TABLE "public"."signature_likes" IS 'Stores likes on petition signatures';
COMMENT ON COLUMN "public"."signature_likes"."signature_id" IS 'Reference to the petition signature being liked';
COMMENT ON COLUMN "public"."signature_likes"."profile_id" IS 'Reference to the user profile who liked the signature'; 
