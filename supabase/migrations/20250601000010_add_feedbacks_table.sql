-- Create the feedbacks table
CREATE TABLE IF NOT EXISTS "public"."feedbacks" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "profile_id" UUID REFERENCES profiles(id),
    "rating" SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    "comment" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index on profile_id for faster lookups
CREATE INDEX IF NOT EXISTS "idx_feedbacks_profile_id" ON "public"."feedbacks" ("profile_id");

-- Create index on rating for analytics
CREATE INDEX IF NOT EXISTS "idx_feedbacks_rating" ON "public"."feedbacks" ("rating");

-- Create trigger to update the updated_at column
CREATE TRIGGER "update_feedbacks_updated_at"
BEFORE UPDATE ON "public"."feedbacks"
FOR EACH ROW
EXECUTE FUNCTION "public"."update_updated_at_column"();

-- Add comment explaining the table purpose
COMMENT ON TABLE "public"."feedbacks" IS 'Stores user feedback about the platform';
COMMENT ON COLUMN "public"."feedbacks"."profile_id" IS 'Reference to the user profile who submitted feedback, can be NULL for anonymous feedback';
COMMENT ON COLUMN "public"."feedbacks"."rating" IS 'Numerical rating from 1-5';
COMMENT ON COLUMN "public"."feedbacks"."comment" IS 'Optional text comment provided with the feedback';
COMMENT ON COLUMN "public"."feedbacks"."metadata" IS 'JSON field storing additional context like page URL, user agent, and other metadata';
