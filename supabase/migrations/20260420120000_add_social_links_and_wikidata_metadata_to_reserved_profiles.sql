-- Add social_links and wikidata_metadata to reserved_profiles
-- social_links: array of {name, url} matching the podcasts.social_links convention.
-- wikidata_metadata: nullable jsonb dump of the source row from the Wikidata import,
--   preserves wikidata_id, gender, nationality, birth_year, sitelinks_count,
--   occupations_raw, source, scraped_at for future use.

ALTER TABLE reserved_profiles
  ADD COLUMN IF NOT EXISTS social_links jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS wikidata_metadata jsonb;

CREATE INDEX IF NOT EXISTS idx_reserved_profiles_wikidata_id
  ON reserved_profiles ((wikidata_metadata->>'wikidata_id'))
  WHERE wikidata_metadata IS NOT NULL;
