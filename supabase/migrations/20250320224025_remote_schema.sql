

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "documents";


ALTER SCHEMA "documents" OWNER TO "postgres";


CREATE EXTENSION IF NOT EXISTS "pgsodium";








ALTER SCHEMA "public" OWNER TO "postgres";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_graphql" WITH SCHEMA "graphql";






CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgjwt" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "vector" WITH SCHEMA "extensions";






CREATE TYPE "public"."backer_info" AS (
	"user_name" "text",
	"avatar_url" "text",
	"address" "text",
	"total_amount" numeric,
	"last_message" "text"
);


ALTER TYPE "public"."backer_info" OWNER TO "postgres";


CREATE TYPE "public"."speaker_info" AS (
	"user_name" "text",
	"avatar_url" "text",
	"bio" "text"
);


ALTER TYPE "public"."speaker_info" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_backers_info_for_logo"("logo_id" integer) RETURNS SETOF "public"."backer_info"
    LANGUAGE "plpgsql"
    AS $_$
BEGIN
  RETURN QUERY
  SELECT 
  pd.twitter_details->>'user_name' AS user_name,
  pd.twitter_details->>'avatar_url' AS avatar_url,
  b.backer_address,
  SUM(b.amount::numeric) AS total_amount,
  lm.last_message
FROM 
  backers b
JOIN
  logos l
ON
  b.logo_id = l.id
JOIN
  (
    SELECT DISTINCT ON (b.backer_address) 
      pd.*, 
      b.backer_address
    FROM 
      profile_details pd
    JOIN 
      backers b ON EXISTS (
        SELECT 1
        FROM unnest(pd.addresses) addr
        WHERE addr->>'address' = b.backer_address
        LIMIT 1
      )
    
    ORDER BY 
      b.backer_address
  ) pd
ON
  pd.backer_address = b.backer_address
JOIN
  (
    SELECT 
      backer_address,
      message AS last_message
    FROM (
      SELECT 
        backer_address,
        message,
        ROW_NUMBER() OVER (PARTITION BY backer_address ORDER BY created_at DESC) AS row_num
      FROM 
        backers
    ) sub
    WHERE row_num = 1
  ) lm
ON
  lm.backer_address = b.backer_address
WHERE 
  l.logo_id = $1
GROUP BY 
  pd.twitter_details, b.backer_address, lm.last_message;
END;
$_$;


ALTER FUNCTION "public"."get_backers_info_for_logo"("logo_id" integer) OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."logos" (
    "owner" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "title" character varying NOT NULL,
    "description" character varying,
    "discussion" character varying DEFAULT 'https://discord.gg/3D8adhDjRj'::character varying,
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "asset" "json",
    "tx_create" "text",
    "logo_id" integer,
    "owner_address" "text",
    "crowdfund_start" timestamp with time zone,
    "crowdfund_end" timestamp with time zone,
    "num_backers" integer DEFAULT 0,
    "nft_metadata" "text",
    "is_distributed" boolean DEFAULT false NOT NULL,
    "is_minted" boolean DEFAULT false NOT NULL,
    "tx_distribute" "text",
    "transcript" "jsonb",
    "topics" "text"[] DEFAULT '{}'::"text"[],
    "crowdfunding_status" smallint DEFAULT '0'::smallint NOT NULL,
    "goal" "text",
    "tweets" "text"[] DEFAULT '{}'::"text"[],
    "scheduled_date" "date",
    "asset_date" "date",
    "split_id" "text",
    "minimal_pledge_amount" real DEFAULT '0.001'::real,
    "embed_urls" "text"[] DEFAULT '{}'::"text"[],
    "embeded" boolean DEFAULT false,
    "image_url" "text",
    "contract_address" "text" DEFAULT '0xfF4f73485e8060348c9FB0B42D843DFA67AC153C'::"text",
    "backer_contract_address" "text",
    "is_refunded" boolean DEFAULT false,
    "speakers" "jsonb"[],
    "telegram_invite_link" "text",
    "telegram_group_id" bigint,
    "upvotes" integer DEFAULT 0
);


ALTER TABLE "public"."logos" OWNER TO "postgres";


COMMENT ON TABLE "public"."logos" IS 'Conversations';



COMMENT ON COLUMN "public"."logos"."discussion" IS 'Discussion link for conversation.';



COMMENT ON COLUMN "public"."logos"."asset" IS 'Store MUX asset.';



COMMENT ON COLUMN "public"."logos"."logo_id" IS 'Unique Logo ID on blockchain,';



COMMENT ON COLUMN "public"."logos"."owner_address" IS ' The Ethereum address used to create the logo.';



COMMENT ON COLUMN "public"."logos"."crowdfund_start" IS 'Start date and time of crowdfund.';



COMMENT ON COLUMN "public"."logos"."crowdfund_end" IS 'End date and time of crowdfund.';



COMMENT ON COLUMN "public"."logos"."num_backers" IS 'Number of backers.';



COMMENT ON COLUMN "public"."logos"."nft_metadata" IS 'IPFS Metadata URL';



COMMENT ON COLUMN "public"."logos"."is_distributed" IS 'Logo rewards have been distributed.';



COMMENT ON COLUMN "public"."logos"."is_minted" IS 'Logo NFTs have been minted.';



COMMENT ON COLUMN "public"."logos"."tx_distribute" IS 'Transaction hash for reward distribution.';



COMMENT ON COLUMN "public"."logos"."transcript" IS 'AI transcription.';



COMMENT ON COLUMN "public"."logos"."topics" IS 'List of topics';



COMMENT ON COLUMN "public"."logos"."crowdfunding_status" IS '0 = DRAFT, 1 = Active';



COMMENT ON COLUMN "public"."logos"."tweets" IS 'Tweets IDs';



COMMENT ON COLUMN "public"."logos"."scheduled_date" IS 'Schedule Date time';



COMMENT ON COLUMN "public"."logos"."asset_date" IS 'When the asset was uploaded';



COMMENT ON COLUMN "public"."logos"."split_id" IS 'Split of id of the transacation';



COMMENT ON COLUMN "public"."logos"."minimal_pledge_amount" IS 'Minimal Pledge Amount';



COMMENT ON COLUMN "public"."logos"."embeded" IS 'If has been embedded on OPEN AI';



COMMENT ON COLUMN "public"."logos"."image_url" IS 'Image for this Logo';



COMMENT ON COLUMN "public"."logos"."contract_address" IS 'Contract Address to use';



COMMENT ON COLUMN "public"."logos"."backer_contract_address" IS 'Address of the backer contract';



COMMENT ON COLUMN "public"."logos"."speakers" IS 'Speaker handle and accept & decline transaction count';



COMMENT ON COLUMN "public"."logos"."telegram_invite_link" IS 'The invite link of a telegram group';



COMMENT ON COLUMN "public"."logos"."telegram_group_id" IS 'The id (number) of a telegram supergroup';



CREATE OR REPLACE FUNCTION "public"."get_logos_by_speaker"("speaker_id" "uuid") RETURNS SETOF "public"."logos"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  RETURN QUERY
  SELECT *
  FROM logos l
  WHERE EXISTS (
    SELECT 1
    FROM unnest(l.speakers) AS speaker
    WHERE LOWER(speaker->>'handle') = LOWER(
      (
        SELECT pd.twitter_details->>'user_name'
        FROM profile_details pd
        WHERE pd.owner = speaker_id
        ORDER BY pd.created_at DESC
        LIMIT 1
      )
    )
    OR LOWER(speaker->>'handle') = LOWER(
      (
        SELECT pd.twitter_details->>'preferred_username'
        FROM profile_details pd
        WHERE pd.owner = speaker_id
        ORDER BY pd.created_at DESC
        LIMIT 1
      )
    )
  ) AND l.crowdfunding_status > 0
  ORDER BY l.created_at DESC;
END;
$$;


ALTER FUNCTION "public"."get_logos_by_speaker"("speaker_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_proposer_username_for_logo"("logo_id" integer) RETURNS "text"
    LANGUAGE "plpgsql"
    AS $_$
declare
  proposer_username TEXT;
begin  
  SELECT pd.twitter_details->>'user_name' AS user_name
  INTO proposer_username
  FROM profile_details pd
  JOIN logos l ON pd.owner = l.owner
  WHERE l.logo_id = $1
  LIMIT 1;  

  return proposer_username;
end
$_$;


ALTER FUNCTION "public"."get_proposer_username_for_logo"("logo_id" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_speakers_info_for_logo"("logo_id" integer) RETURNS SETOF "public"."speaker_info"
    LANGUAGE "plpgsql"
    AS $_$
BEGIN
  RETURN QUERY
  SELECT DISTINCT 
  twitter_details->>'user_name' AS user_name,
  twitter_details->>'avatar_url' AS avatar_url,
  COALESCE(
    (SELECT bio 
     FROM profile_details pd_sub 
     WHERE pd_sub.twitter_details->>'user_name' = pd.twitter_details->>'user_name' 
       AND bio IS NOT NULL 
       AND bio != ''
     LIMIT 1
    ), 
    ''
  ) AS bio
FROM profile_details pd
JOIN logos l ON EXISTS (
  SELECT 1
  FROM UNNEST(l.speakers) AS speaker
  WHERE LOWER(speaker->>'handle') = LOWER(pd.twitter_details->>'user_name')
)
WHERE l.logo_id = $1;
END;
$_$;


ALTER FUNCTION "public"."get_speakers_info_for_logo"("logo_id" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."invitations"("h1" "text", "h2" "text") RETURNS SETOF "public"."logos"
    LANGUAGE "sql"
    AS $_$
  SELECT *
    FROM logos
    WHERE EXISTS (
      SELECT 1
      FROM unnest(speakers) AS speaker
      WHERE LOWER(speaker->>'handle') = LOWER($1)
        OR LOWER(speaker->>'handle') = LOWER($2)
    )
$_$;


ALTER FUNCTION "public"."invitations"("h1" "text", "h2" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."match_documents"("query_embedding" "extensions"."vector", "match_threshold" double precision, "match_count" integer) RETURNS TABLE("id" bigint, "content" "text", "logo_id" "uuid", "similarity" double precision)
    LANGUAGE "sql" STABLE
    AS $$
  select
    documents.id,
    documents.content,
    documents.logo_id,
    1 - (documents.embedding <=> query_embedding) as similarity
  from documents
  where 1 - (documents.embedding <=> query_embedding) > match_threshold
  order by similarity desc
  limit match_count;
$$;


ALTER FUNCTION "public"."match_documents"("query_embedding" "extensions"."vector", "match_threshold" double precision, "match_count" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_upvotes"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  target_logo_id UUID;
BEGIN
  -- Determine the correct logo_id based on operation type
  IF TG_OP = 'DELETE' THEN
    target_logo_id := OLD.logo_id;
  ELSE
    target_logo_id := NEW.logo_id;
  END IF;

  -- Update the upvotes count
  UPDATE logos 
  SET upvotes = (SELECT COUNT(*) FROM logo_votes WHERE logo_id = target_logo_id)
  WHERE id = target_logo_id;

  RETURN NULL;  -- Triggers of type AFTER should return NULL
END;
$$;


ALTER FUNCTION "public"."update_upvotes"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."backers" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "logo_id" "uuid",
    "backer_address" "text",
    "amount" "text",
    "backer_id" "uuid",
    "transaction_hash" "text",
    "message" "text",
    "status" numeric DEFAULT '0'::numeric,
    "usdPrice" "text" DEFAULT '0'::"text"
);


ALTER TABLE "public"."backers" OWNER TO "postgres";


COMMENT ON TABLE "public"."backers" IS 'Backers of a Logo';



COMMENT ON COLUMN "public"."backers"."transaction_hash" IS 'Transaction hash of pledge.';



COMMENT ON COLUMN "public"."backers"."message" IS 'Backer comment, question, or request';



COMMENT ON COLUMN "public"."backers"."status" IS 'Status of the backer 0 = pledge, 1 = distributed, 2 = withdrawn';



COMMENT ON COLUMN "public"."backers"."usdPrice" IS 'usdPrice at the time of backing';



ALTER TABLE "public"."backers" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."backers_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."documents" (
    "id" bigint NOT NULL,
    "content" "text",
    "embedding" "extensions"."vector"(1536),
    "logo_id" "uuid"
);


ALTER TABLE "public"."documents" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."documents_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER TABLE "public"."documents_id_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."documents_id_seq" OWNED BY "public"."documents"."id";



CREATE OR REPLACE VIEW "public"."logo_backers" AS
 SELECT "backers"."logo_id",
    "backers"."backer_address",
    "count"(*) AS "count",
    "json_agg"("json_build_object"('backer_address', "backers"."backer_address", 'amount', "backers"."amount", 'transaction_hash', "backers"."transaction_hash", 'message', "backers"."message", 'status', "backers"."status", 'usdPrice', "backers"."usdPrice", 'created_at', "backers"."created_at")) AS "amounts"
   FROM "public"."backers"
  GROUP BY "backers"."logo_id", "backers"."backer_address";


ALTER TABLE "public"."logo_backers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."logo_votes" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "logo_id" "uuid" DEFAULT "gen_random_uuid"(),
    "user_id" "uuid" DEFAULT "gen_random_uuid"()
);


ALTER TABLE "public"."logo_votes" OWNER TO "postgres";


COMMENT ON TABLE "public"."logo_votes" IS 'This table contains users'' upvote information';



ALTER TABLE "public"."logo_votes" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."logo_votes_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."logonft_owners" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "logo_id" bigint,
    "owner_address" "text",
    "tg_group_id" bigint,
    "tg_user_id" bigint
);


ALTER TABLE "public"."logonft_owners" OWNER TO "postgres";


COMMENT ON TABLE "public"."logonft_owners" IS 'Information about logo nft id, owner address, telegram userid and telegram supergroup id';



ALTER TABLE "public"."logonft_owners" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."logonft_owners_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "type" character varying,
    "severity" character varying DEFAULT 'LOW'::character varying,
    "message" character varying,
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "from" "uuid" DEFAULT "auth"."uid"(),
    "to" "uuid",
    "read" boolean DEFAULT false,
    "read_at" timestamp with time zone
);


ALTER TABLE "public"."notifications" OWNER TO "postgres";


ALTER TABLE "public"."notifications" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."notifications_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."petition_backers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "petition_id" "uuid" NOT NULL,
    "name" character varying(255) NOT NULL,
    "email" character varying(255) NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "comment" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "x_handle" character varying(255)
);


ALTER TABLE "public"."petition_backers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."petition_beneficiaries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "petition_id" "uuid" NOT NULL,
    "name" character varying(255) NOT NULL,
    "description" "text" NOT NULL,
    "image_url" "text",
    "x_handle" character varying(255)
);


ALTER TABLE "public"."petition_beneficiaries" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."petition_signatures" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "petition_id" "uuid" NOT NULL,
    "signer_id" "uuid" NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "comment" "text",
    "display_name" character varying(255) NOT NULL,
    "is_public" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."petition_signatures" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."petition_speakers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "petition_id" "uuid" NOT NULL,
    "name" character varying(255) NOT NULL,
    "bio" "text" NOT NULL,
    "image_url" "text",
    "background" "text",
    "relevance" "text",
    "x_handle" character varying(255)
);


ALTER TABLE "public"."petition_speakers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."petitions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" character varying(255) NOT NULL,
    "hook" "text" NOT NULL,
    "description" "text" NOT NULL,
    "image_url" "text" NOT NULL,
    "current_amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "goal_amount" numeric(12,2) NOT NULL,
    "creator_id" "uuid" NOT NULL,
    "status" character varying(20) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "deleted_at" timestamp with time zone,
    CONSTRAINT "petitions_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['active'::character varying, 'funded'::character varying, 'expired'::character varying])::"text"[])))
);


ALTER TABLE "public"."petitions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."profile_details" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "primary_address_index" smallint DEFAULT '0'::smallint NOT NULL,
    "addresses" "jsonb"[],
    "username" "text",
    "avatar_url" "text",
    "full_name" "text",
    "bio" "text",
    "website" "text",
    "owner" "uuid",
    "twitter_details" "jsonb" DEFAULT '{}'::"jsonb",
    "language" "text" DEFAULT 'en'::"text",
    "minimum" "text"
);


ALTER TABLE "public"."profile_details" OWNER TO "postgres";


COMMENT ON TABLE "public"."profile_details" IS 'Private data for users';



COMMENT ON COLUMN "public"."profile_details"."primary_address_index" IS 'Index of Primary Address';



COMMENT ON COLUMN "public"."profile_details"."addresses" IS 'List of all associated user wallet addresses';



COMMENT ON COLUMN "public"."profile_details"."minimum" IS 'minimum';



CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "supabase_user_id" "uuid",
    "dynamic_user_id" "uuid",
    "first_name" character varying(255),
    "last_name" character varying(255),
    "x_handle" character varying(255),
    "email" character varying(255),
    "bio" "text",
    "image_url" "text",
    "website" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."proposers" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "x_handle" "text" DEFAULT ''::"text" NOT NULL,
    "email" "text" DEFAULT ''::"text",
    "tg_handle" "text" DEFAULT ''::"text",
    "type" "text" DEFAULT ''::"text",
    "wallet_address" "text" DEFAULT ''::"text"
);


ALTER TABLE "public"."proposers" OWNER TO "postgres";


ALTER TABLE "public"."proposers" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."proposers_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."tweets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tweet_id" character varying(255) NOT NULL,
    "petition_id" "uuid" NOT NULL,
    "username" character varying(255) NOT NULL,
    "content" "text" NOT NULL,
    "created_at" timestamp with time zone NOT NULL
);


ALTER TABLE "public"."tweets" OWNER TO "postgres";


ALTER TABLE ONLY "public"."documents" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."documents_id_seq"'::"regclass");



ALTER TABLE ONLY "public"."backers"
    ADD CONSTRAINT "backers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."logos"
    ADD CONSTRAINT "convos_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."documents"
    ADD CONSTRAINT "documents_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."logo_votes"
    ADD CONSTRAINT "logo_votes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."logonft_owners"
    ADD CONSTRAINT "logonft_owners_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."petition_backers"
    ADD CONSTRAINT "petition_backers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."petition_beneficiaries"
    ADD CONSTRAINT "petition_beneficiaries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."petition_signatures"
    ADD CONSTRAINT "petition_signatures_petition_id_signer_id_key" UNIQUE ("petition_id", "signer_id");



ALTER TABLE ONLY "public"."petition_signatures"
    ADD CONSTRAINT "petition_signatures_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."petition_speakers"
    ADD CONSTRAINT "petition_speakers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."petitions"
    ADD CONSTRAINT "petitions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_dynamic_user_id_key" UNIQUE ("dynamic_user_id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_supabase_user_id_key" UNIQUE ("supabase_user_id");



ALTER TABLE ONLY "public"."proposers"
    ADD CONSTRAINT "proposers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tweets"
    ADD CONSTRAINT "tweets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."logo_votes"
    ADD CONSTRAINT "unique_logo_user" UNIQUE ("logo_id", "user_id");



ALTER TABLE ONLY "public"."profile_details"
    ADD CONSTRAINT "user_details_pkey" PRIMARY KEY ("id");



CREATE INDEX "idx_petition_backers_petition_id" ON "public"."petition_backers" USING "btree" ("petition_id");



CREATE INDEX "idx_petition_beneficiaries_petition_id" ON "public"."petition_beneficiaries" USING "btree" ("petition_id");



CREATE INDEX "idx_petition_signatures_petition_id" ON "public"."petition_signatures" USING "btree" ("petition_id");



CREATE INDEX "idx_petition_signatures_signer_id" ON "public"."petition_signatures" USING "btree" ("signer_id");



CREATE INDEX "idx_petition_speakers_petition_id" ON "public"."petition_speakers" USING "btree" ("petition_id");



CREATE INDEX "idx_petitions_creator_id" ON "public"."petitions" USING "btree" ("creator_id");



CREATE INDEX "idx_profiles_supabase_user_id" ON "public"."profiles" USING "btree" ("supabase_user_id");



CREATE INDEX "idx_tweets_petition_id" ON "public"."tweets" USING "btree" ("petition_id");



CREATE INDEX "owner" ON "public"."profile_details" USING "btree" ("owner");



CREATE OR REPLACE TRIGGER "trigger_update_upvotes" AFTER INSERT OR DELETE ON "public"."logo_votes" FOR EACH ROW EXECUTE FUNCTION "public"."update_upvotes"();



CREATE OR REPLACE TRIGGER "update_petition_signatures_updated_at" BEFORE UPDATE ON "public"."petition_signatures" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_petitions_updated_at" BEFORE UPDATE ON "public"."petitions" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



ALTER TABLE ONLY "public"."backers"
    ADD CONSTRAINT "backers_logo_id_fkey" FOREIGN KEY ("logo_id") REFERENCES "public"."logos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."documents"
    ADD CONSTRAINT "documents_logo_id_fkey" FOREIGN KEY ("logo_id") REFERENCES "public"."logos"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."logo_votes"
    ADD CONSTRAINT "logo_votes_logo_id_fkey" FOREIGN KEY ("logo_id") REFERENCES "public"."logos"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_to_fkey" FOREIGN KEY ("to") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."petition_backers"
    ADD CONSTRAINT "petition_backers_petition_id_fkey" FOREIGN KEY ("petition_id") REFERENCES "public"."petitions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."petition_beneficiaries"
    ADD CONSTRAINT "petition_beneficiaries_petition_id_fkey" FOREIGN KEY ("petition_id") REFERENCES "public"."petitions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."petition_signatures"
    ADD CONSTRAINT "petition_signatures_petition_id_fkey" FOREIGN KEY ("petition_id") REFERENCES "public"."petitions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."petition_signatures"
    ADD CONSTRAINT "petition_signatures_signer_id_fkey" FOREIGN KEY ("signer_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."petition_speakers"
    ADD CONSTRAINT "petition_speakers_petition_id_fkey" FOREIGN KEY ("petition_id") REFERENCES "public"."petitions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."petitions"
    ADD CONSTRAINT "petitions_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."tweets"
    ADD CONSTRAINT "tweets_petition_id_fkey" FOREIGN KEY ("petition_id") REFERENCES "public"."petitions"("id") ON DELETE CASCADE;



CREATE POLICY "Anyone can read profiles" ON "public"."profiles" FOR SELECT USING (true);



CREATE POLICY "Anyone can view non-deleted petitions" ON "public"."petitions" FOR SELECT USING (("deleted_at" IS NULL));



CREATE POLICY "Enable insert for authenticated users only" ON "public"."backers" FOR INSERT WITH CHECK (true);



CREATE POLICY "Enable read access for all users" ON "public"."backers" FOR SELECT USING (true);



CREATE POLICY "Only owners can insert their own convo." ON "public"."logos" FOR INSERT WITH CHECK (true);



CREATE POLICY "Public convos are viewable by everyone." ON "public"."logos" FOR SELECT USING (true);



CREATE POLICY "Update" ON "public"."backers" FOR UPDATE USING (true) WITH CHECK (true);



CREATE POLICY "Update" ON "public"."logos" FOR UPDATE USING (true) WITH CHECK (true);



CREATE POLICY "Users can create petitions linked to their profile" ON "public"."petitions" FOR INSERT WITH CHECK (("creator_id" IN ( SELECT "profiles"."id"
   FROM "public"."profiles"
  WHERE ("profiles"."supabase_user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Users can create their own profile" ON "public"."profiles" FOR INSERT WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "supabase_user_id") OR ("supabase_user_id" IS NULL)));



CREATE POLICY "Users can hard delete their own petitions" ON "public"."petitions" FOR DELETE USING (("creator_id" IN ( SELECT "profiles"."id"
   FROM "public"."profiles"
  WHERE ("profiles"."supabase_user_id" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Users can only delete their own profile or profiles without sup" ON "public"."profiles" FOR DELETE USING ((("supabase_user_id" IS NULL) OR (( SELECT "auth"."uid"() AS "uid") = "supabase_user_id")));



CREATE POLICY "Users can update their own profile or profiles without supabase" ON "public"."profiles" FOR UPDATE USING ((("supabase_user_id" IS NULL) OR (( SELECT "auth"."uid"() AS "uid") = "supabase_user_id"))) WITH CHECK ((("supabase_user_id" IS NULL) OR (( SELECT "auth"."uid"() AS "uid") = "supabase_user_id")));



ALTER TABLE "public"."backers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."logos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "select proposals policy" ON "public"."proposers" FOR SELECT TO "authenticated" USING (true);





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






REVOKE USAGE ON SCHEMA "public" FROM PUBLIC;
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";










































































































































































































































































































































































































































































































































GRANT ALL ON FUNCTION "public"."get_backers_info_for_logo"("logo_id" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_backers_info_for_logo"("logo_id" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_backers_info_for_logo"("logo_id" integer) TO "service_role";



GRANT ALL ON TABLE "public"."logos" TO "anon";
GRANT ALL ON TABLE "public"."logos" TO "authenticated";
GRANT ALL ON TABLE "public"."logos" TO "service_role";



GRANT ALL ON FUNCTION "public"."get_logos_by_speaker"("speaker_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_logos_by_speaker"("speaker_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_logos_by_speaker"("speaker_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_proposer_username_for_logo"("logo_id" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_proposer_username_for_logo"("logo_id" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_proposer_username_for_logo"("logo_id" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."get_speakers_info_for_logo"("logo_id" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_speakers_info_for_logo"("logo_id" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_speakers_info_for_logo"("logo_id" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."invitations"("h1" "text", "h2" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."invitations"("h1" "text", "h2" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."invitations"("h1" "text", "h2" "text") TO "service_role";






GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_upvotes"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_upvotes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_upvotes"() TO "service_role";






























GRANT ALL ON TABLE "public"."backers" TO "anon";
GRANT ALL ON TABLE "public"."backers" TO "authenticated";
GRANT ALL ON TABLE "public"."backers" TO "service_role";



GRANT ALL ON SEQUENCE "public"."backers_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."backers_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."backers_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."documents" TO "anon";
GRANT ALL ON TABLE "public"."documents" TO "authenticated";
GRANT ALL ON TABLE "public"."documents" TO "service_role";



GRANT ALL ON SEQUENCE "public"."documents_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."documents_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."documents_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."logo_backers" TO "anon";
GRANT ALL ON TABLE "public"."logo_backers" TO "authenticated";
GRANT ALL ON TABLE "public"."logo_backers" TO "service_role";



GRANT ALL ON TABLE "public"."logo_votes" TO "anon";
GRANT ALL ON TABLE "public"."logo_votes" TO "authenticated";
GRANT ALL ON TABLE "public"."logo_votes" TO "service_role";



GRANT ALL ON SEQUENCE "public"."logo_votes_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."logo_votes_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."logo_votes_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."logonft_owners" TO "anon";
GRANT ALL ON TABLE "public"."logonft_owners" TO "authenticated";
GRANT ALL ON TABLE "public"."logonft_owners" TO "service_role";



GRANT ALL ON SEQUENCE "public"."logonft_owners_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."logonft_owners_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."logonft_owners_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."notifications" TO "anon";
GRANT ALL ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";



GRANT ALL ON SEQUENCE "public"."notifications_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."notifications_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."notifications_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."petition_backers" TO "anon";
GRANT ALL ON TABLE "public"."petition_backers" TO "authenticated";
GRANT ALL ON TABLE "public"."petition_backers" TO "service_role";



GRANT ALL ON TABLE "public"."petition_beneficiaries" TO "anon";
GRANT ALL ON TABLE "public"."petition_beneficiaries" TO "authenticated";
GRANT ALL ON TABLE "public"."petition_beneficiaries" TO "service_role";



GRANT ALL ON TABLE "public"."petition_signatures" TO "anon";
GRANT ALL ON TABLE "public"."petition_signatures" TO "authenticated";
GRANT ALL ON TABLE "public"."petition_signatures" TO "service_role";



GRANT ALL ON TABLE "public"."petition_speakers" TO "anon";
GRANT ALL ON TABLE "public"."petition_speakers" TO "authenticated";
GRANT ALL ON TABLE "public"."petition_speakers" TO "service_role";



GRANT ALL ON TABLE "public"."petitions" TO "anon";
GRANT ALL ON TABLE "public"."petitions" TO "authenticated";
GRANT ALL ON TABLE "public"."petitions" TO "service_role";



GRANT ALL ON TABLE "public"."profile_details" TO "anon";
GRANT ALL ON TABLE "public"."profile_details" TO "authenticated";
GRANT ALL ON TABLE "public"."profile_details" TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT ALL ON TABLE "public"."proposers" TO "anon";
GRANT ALL ON TABLE "public"."proposers" TO "authenticated";
GRANT ALL ON TABLE "public"."proposers" TO "service_role";



GRANT ALL ON SEQUENCE "public"."proposers_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."proposers_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."proposers_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."tweets" TO "anon";
GRANT ALL ON TABLE "public"."tweets" TO "authenticated";
GRANT ALL ON TABLE "public"."tweets" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES  TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES  TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES  TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES  TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS  TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS  TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS  TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS  TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES  TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES  TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES  TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES  TO "service_role";






























RESET ALL;
