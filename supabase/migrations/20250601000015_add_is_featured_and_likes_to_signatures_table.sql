-- Add is_featured and likes columns to petition_signatures table
ALTER TABLE "public"."petition_signatures" 
ADD COLUMN "is_featured" boolean DEFAULT false NOT NULL,
ADD COLUMN "likes" integer DEFAULT 0 NOT NULL;

-- Add comment for the new columns
COMMENT ON COLUMN "public"."petition_signatures"."is_featured" IS 'Indicates if the signature (comment) is featured';
COMMENT ON COLUMN "public"."petition_signatures"."likes" IS 'Number of likes the signature (comment) has received';
