-- Add warm connection fields to podcast_nomination_votes
ALTER TABLE podcast_nomination_votes
ADD COLUMN has_warm_connection BOOLEAN DEFAULT false;

ALTER TABLE podcast_nomination_votes
ADD COLUMN warm_connection_details TEXT;

-- Index for efficient filtering of warm connections
CREATE INDEX idx_podcast_nomination_votes_warm_connection
ON podcast_nomination_votes(podcast_id, has_warm_connection)
WHERE has_warm_connection = true;

COMMENT ON COLUMN public.podcast_nomination_votes.has_warm_connection IS
'Voter has a personal connection to the nominee and is willing to make an introduction';

COMMENT ON COLUMN public.podcast_nomination_votes.warm_connection_details IS
'Details about how the voter knows the nominee and can facilitate an intro';
