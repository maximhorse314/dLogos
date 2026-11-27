-- Per-takeaway moment anchor: the worker's breakdown step grounds each
-- takeaway to the [h:mm:ss] transcript marker it came from, enabling
-- jump-to-moment on the Key takeaways cards. Nullable — legacy rows and
-- ungrounded takeaways simply render without the seek chip.

ALTER TABLE public.episode_takeaways
  ADD COLUMN IF NOT EXISTS start_ms int;
