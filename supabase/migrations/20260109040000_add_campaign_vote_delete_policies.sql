-- Add DELETE policies for campaign votes tables
-- This allows users to remove their own votes

-- Speaker votes: allow delete for anyone (RLS will be handled at API level)
-- Since anonymous users don't have auth, we use a permissive policy
CREATE POLICY "campaign_speaker_votes_delete_policy" ON campaign_speaker_votes
    FOR DELETE
    USING (true);

-- Podcast votes: allow delete for anyone (RLS will be handled at API level)
CREATE POLICY "campaign_podcast_votes_delete_policy" ON campaign_podcast_votes
    FOR DELETE
    USING (true);
