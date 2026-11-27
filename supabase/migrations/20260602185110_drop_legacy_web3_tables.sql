-- Drop legacy Web3/Logos tables (feature sunset). Guarded with IF EXISTS due to prod schema drift.
-- Remove dependent legacy RPCs/views/types explicitly instead of leaving cleanup
-- to DROP ... CASCADE, so the retired database surface is intentional.
DROP VIEW IF EXISTS public.logo_backers;
DROP FUNCTION IF EXISTS public.get_backers_info_for_logo(integer);
DROP FUNCTION IF EXISTS public.get_logos_by_speaker(uuid);
DROP FUNCTION IF EXISTS public.get_proposer_username_for_logo(integer);
DROP FUNCTION IF EXISTS public.get_speakers_info_for_logo(integer);
DROP FUNCTION IF EXISTS public.invitations(text, text);
-- CASCADE: trigger_update_upvotes on logo_votes depends on this function; that
-- table is dropped below, so cascading the trigger removal here is safe (and
-- robust against prod schema drift where the table/trigger may be absent).
DROP FUNCTION IF EXISTS public.update_upvotes() CASCADE;
DROP TYPE IF EXISTS public.backer_info;
DROP TYPE IF EXISTS public.speaker_info;
ALTER TABLE IF EXISTS public.documents DROP CONSTRAINT IF EXISTS documents_logo_id_fkey;

DROP TABLE IF EXISTS public.logonft_owners CASCADE;
DROP TABLE IF EXISTS public.logo_votes CASCADE;
DROP TABLE IF EXISTS public.backers CASCADE;
DROP TABLE IF EXISTS public.logos CASCADE;
DROP TABLE IF EXISTS public.proposers CASCADE;
DROP TABLE IF EXISTS public.x_pod_conversations CASCADE;
DROP TABLE IF EXISTS public.zeitgeist_automation CASCADE;
