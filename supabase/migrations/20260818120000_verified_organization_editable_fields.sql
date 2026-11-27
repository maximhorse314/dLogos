-- ============================================================================
-- Editable presentation fields for verified_organizations.
--
-- The directory's rows arrive from every.org and were, until now, only editable
-- through the Supabase dashboard: an admin could flip `is_active`, set an EIN and
-- upload a logo, and nothing else. A beneficiary card is a trust surface, so the
-- three things it most needs are the three an admin could not touch — what the
-- organization is CALLED on the page, a longer account of what it does, and where
-- a fan can go to check it out.
--
-- WHY A SECOND NAME RATHER THAN AN EDITABLE ONE. `name` is the legal name off the
-- EIN record ("National Alliance on Mental Illness"), it is UNIQUE, it is what the
-- import path dedupes on, and it is what the consent snapshot froze into every
-- pledge. Letting an admin retitle it in place would rewrite the identity that
-- reconciliation and the consent text are matched against. `display_name` is the
-- retitling, and it is presentation only: every fan-facing surface renders
-- `display_name || name`, and the legal `name` keeps answering for the money.
--
-- Consent snapshots are unaffected either way — `podcast_pledges` stores the
-- organization's name per pledge at consent time, so a later display rename never
-- rewrites what anyone agreed to.
-- ============================================================================

ALTER TABLE public.verified_organizations
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS long_description TEXT,
  -- Same JSONB shape as profiles.social_links: [{ "name": "X", "url": "https://..." }].
  -- One list covers socials AND arbitrary links (annual report, charity rating,
  -- newsroom) because the entry carries its own label — the established convention
  -- on this codebase, and the reason there is no separate `links` column.
  ADD COLUMN IF NOT EXISTS social_links JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.verified_organizations.display_name IS
  'Admin-curated presentation name. NULL means "use name". Never the legal identity: `name` stays the EIN-record name that imports dedupe on and consent snapshots froze. Fan-facing surfaces render display_name || name.';

COMMENT ON COLUMN public.verified_organizations.long_description IS
  'Admin-curated long-form mission copy. Curated-only: every.org enrichment never writes it (display_description is the short line enrichment may fill when empty).';

COMMENT ON COLUMN public.verified_organizations.social_links IS
  'Admin-curated links as [{name, url}] — the profiles.social_links shape. Socials and arbitrary links share the list; each entry is labelled. http(s) only, enforced by the admin PATCH route. Curated-only: enrichment never writes it.';
