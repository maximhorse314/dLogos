-- Half-star episode ratings: 0.5-step values in [0.5, 5].
-- stars was `smallint CHECK (stars BETWEEN 1 AND 5)`; widen to numeric(2,1)
-- and enforce the half-step grid. Existing integer ratings remain valid.

ALTER TABLE public.episode_ratings
  DROP CONSTRAINT IF EXISTS episode_ratings_stars_check;

ALTER TABLE public.episode_ratings
  ALTER COLUMN stars TYPE numeric(2,1) USING stars::numeric(2,1);

ALTER TABLE public.episode_ratings
  ADD CONSTRAINT episode_ratings_stars_check
  CHECK (stars >= 0.5 AND stars <= 5 AND (stars * 2) = floor(stars * 2));
