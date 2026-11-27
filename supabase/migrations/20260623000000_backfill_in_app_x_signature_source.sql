-- BLD-2188: Show dLogos (not X) in the supporters table for in-app votes.
--
-- The "Sign/Vote with X" flow resumes an organic in-app vote after a Twitter
-- OAuth round-trip. The OAuth callbacks used to hard-code source='x' on those
-- signatures, conflating the *auth provider* with the vote's *origin* — so an
-- in-app vote rendered the X badge instead of the dLogos badge. The callbacks
-- are now fixed to leave source defaulting to 'app'; this migration corrects
-- the rows already written by the bug.
--
-- Discriminator: genuinely external X votes only ever reach the table via the
-- admin CSV import path (pages/api/v2/add-voters.ts -> lib/voteProcessing.ts),
-- which derives source='x' from a tweet URL and ALWAYS stores that URL in
-- content_url. Legacy V1 votes are source='migrated'. So the only source='x'
-- rows with a NULL content_url are the mislabeled in-app signatures.
--
-- Safe to run: narrowly scoped to source='x' AND content_url IS NULL; touches
-- no admin-imported X votes (which carry a content_url) and is idempotent.

UPDATE public.nomination_signatures
SET source = 'app'
WHERE source = 'x'
  AND content_url IS NULL;
