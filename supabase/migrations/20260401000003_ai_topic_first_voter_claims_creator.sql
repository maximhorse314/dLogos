-- When the first person upvotes an AI-seeded topic, they become the creator
CREATE OR REPLACE FUNCTION claim_ai_topic_on_first_vote()
RETURNS TRIGGER AS $$
BEGIN
  -- Only act on AI-seeded topics
  IF EXISTS (
    SELECT 1 FROM public.topics
    WHERE id = NEW.topic_id
      AND source = 'ai'
      -- Only if this is the first vote (no other votes exist)
      AND NOT EXISTS (
        SELECT 1 FROM public.topic_votes
        WHERE topic_id = NEW.topic_id
          AND id != NEW.id
      )
  ) THEN
    UPDATE public.topics
    SET creator_id = NEW.voter_id,
        source = 'user'
    WHERE id = NEW.topic_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ai_topic_first_voter_claims_creator
  AFTER INSERT ON public.topic_votes
  FOR EACH ROW
  EXECUTE FUNCTION claim_ai_topic_on_first_vote();
