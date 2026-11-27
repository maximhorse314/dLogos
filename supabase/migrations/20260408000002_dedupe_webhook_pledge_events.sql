CREATE UNIQUE INDEX IF NOT EXISTS podcast_pledge_events_webhook_dedupe_idx
  ON public.podcast_pledge_events (
    pledge_id,
    event_type,
    ((payload->>'stripe_event_id'))
  )
  WHERE payload ? 'stripe_event_id';
