-- Pre-flight extension for the profiles consolidation migration.
-- unaccent: ASCII-fold non-ASCII characters in generate_profile_slug.

CREATE EXTENSION IF NOT EXISTS unaccent;
