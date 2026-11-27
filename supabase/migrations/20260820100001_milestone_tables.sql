-- Admin Hub phase 3b: the milestone posting tables (spec §6).
--
-- Five tables + one config flag. Rule identity is constants/milestone_registry.ts
-- (13 rules); the seed below is GENERATED from it by
-- scripts/milestones/generate-seed-sql.ts and pinned by
-- constants/__tests__/milestoneSeedParity.test.ts, so a rule added in TypeScript
-- and not here fails the suite instead of silently never firing.
--
-- A 14TH RULE NEEDS A NEW MIGRATION, not an edit to this one: this file is in
-- schema_migrations on the shared DBs and never runs again, so a row appended
-- here would never land and the detector's first event for it would fail the FK.
-- `npx tsx scripts/milestones/generate-seed-sql.ts --missing` prints what to paste.
--
-- Every table follows the 3a shape: typed refs (entity_type + podcast_id +
-- profile_id) with a per-kind CHECK, service-role-only grants, and
-- update_updated_at_column() on updated_at.

-- 1. Rules: one row per registry rule, holding the ADMIN-EDITABLE parts
-- (enabled, ladder, cadence). Everything else about a rule (label, metric,
-- variables, card family) stays in the registry, because it is code.
CREATE TABLE IF NOT EXISTS public.milestone_rules (
  rule_key    text PRIMARY KEY,
  entity_type text NOT NULL CHECK (entity_type IN ('podcast','speaker','nomination')),
  enabled     boolean NOT NULL DEFAULT true,
  -- NULL for event and cadence rules; a cadence rule carries `cadence` instead.
  ladder      int[],
  cadence     text CHECK (cadence IS NULL OR cadence IN ('day','week')),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS milestone_rules_updated_at ON public.milestone_rules;
CREATE TRIGGER milestone_rules_updated_at
  BEFORE UPDATE ON public.milestone_rules
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 2. Templates: the post text per rule. One default per rule (seeded from
-- DEFAULT_MILESTONE_TEMPLATES); an admin may add alternates on top.
CREATE TABLE IF NOT EXISTS public.milestone_templates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_key   text NOT NULL REFERENCES public.milestone_rules(rule_key) ON DELETE CASCADE,
  name       text NOT NULL,
  template   text NOT NULL CHECK (length(btrim(template)) BETWEEN 1 AND 2000),
  is_default boolean NOT NULL DEFAULT false,
  enabled    boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Exactly one default per rule: the poster falls back to the default, so two of
-- them would make which text posts a matter of row order.
CREATE UNIQUE INDEX IF NOT EXISTS milestone_templates_one_default_uidx
  ON public.milestone_templates (rule_key) WHERE is_default;

CREATE INDEX IF NOT EXISTS milestone_templates_rule_idx
  ON public.milestone_templates (rule_key);

DROP TRIGGER IF EXISTS milestone_templates_updated_at ON public.milestone_templates;
CREATE TRIGGER milestone_templates_updated_at
  BEFORE UPDATE ON public.milestone_templates
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 3. Per-entity overrides: mute a rule for one page, or give it its own text.
CREATE TABLE IF NOT EXISTS public.milestone_entity_overrides (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_key          text NOT NULL REFERENCES public.milestone_rules(rule_key) ON DELETE CASCADE,
  entity_type       text NOT NULL CHECK (entity_type IN ('podcast','speaker','nomination')),
  podcast_id        uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  profile_id        uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  template_override text,
  muted             boolean NOT NULL DEFAULT false,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  updated_by        text,
  CONSTRAINT milestone_entity_overrides_refs_match_type CHECK (
    (entity_type = 'podcast'    AND podcast_id IS NOT NULL AND profile_id IS NULL) OR
    (entity_type = 'speaker'    AND podcast_id IS NULL     AND profile_id IS NOT NULL) OR
    (entity_type = 'nomination' AND podcast_id IS NOT NULL AND profile_id IS NOT NULL)
  )
);

-- One override per (rule, entity). NULL refs are distinct in a plain UNIQUE, so
-- key on COALESCEd uuids (custom_share_templates does the same).
-- NOTE: PostgREST's onConflict cannot name an expression index, so callers
-- upsert by reading then writing, not with ON CONFLICT.
CREATE UNIQUE INDEX IF NOT EXISTS milestone_entity_overrides_entity_rule_uidx
  ON public.milestone_entity_overrides (
    rule_key,
    entity_type,
    COALESCE(podcast_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(profile_id, '00000000-0000-0000-0000-000000000000'::uuid));

DROP TRIGGER IF EXISTS milestone_entity_overrides_updated_at ON public.milestone_entity_overrides;
CREATE TRIGGER milestone_entity_overrides_updated_at
  BEFORE UPDATE ON public.milestone_entity_overrides
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 4. Events: one row per milestone the detector observed. `baseline` is what a
-- brand-new entity's already-passed thresholds are written as, so turning the
-- system on does not post a year of history at once.
CREATE TABLE IF NOT EXISTS public.milestone_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_key     text NOT NULL REFERENCES public.milestone_rules(rule_key) ON DELETE CASCADE,
  entity_type  text NOT NULL CHECK (entity_type IN ('podcast','speaker','nomination')),
  podcast_id   uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  profile_id   uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  threshold    int,
  metric_value numeric,
  -- The leaderboard rule posts a SET, not a number: set_hash is the hash of the
  -- last posted top-3 so an unchanged board does not post again. metric_value
  -- cannot hold it.
  set_hash     text,
  -- Failed attempts, so the retry sweep can give up instead of looping forever.
  attempts     int NOT NULL DEFAULT 0,
  dedupe_key   text NOT NULL UNIQUE,
  status       text NOT NULL CHECK (status IN ('baseline','pending','claimed','done','failed')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  claimed_at   timestamptz,
  done_at      timestamptz,
  error        text,
  CONSTRAINT milestone_events_refs_match_type CHECK (
    (entity_type = 'podcast'    AND podcast_id IS NOT NULL AND profile_id IS NULL) OR
    (entity_type = 'speaker'    AND podcast_id IS NULL     AND profile_id IS NOT NULL) OR
    (entity_type = 'nomination' AND podcast_id IS NOT NULL AND profile_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS milestone_events_status_idx
  ON public.milestone_events (status, created_at DESC);
CREATE INDEX IF NOT EXISTS milestone_events_entity_idx
  ON public.milestone_events (entity_type, podcast_id, profile_id, rule_key);

COMMENT ON COLUMN public.milestone_events.dedupe_key IS
  'rule_key || '':'' || entity key || '':'' || COALESCE(threshold::text, to_char(created_at, ''IYYY-IW'')). Ladder rules dedupe on the threshold, cadence rules on the ISO week. Written by the caller: to_char over a timestamptz is not IMMUTABLE, so this cannot be a generated column.';

-- 5. Posts: what actually went to X (or would have, in test mode).
CREATE TABLE IF NOT EXISTS public.milestone_posts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- NULL for a manual post an admin wrote without a detected milestone behind it.
  event_id     uuid REFERENCES public.milestone_events(id) ON DELETE SET NULL,
  rule_key     text REFERENCES public.milestone_rules(rule_key) ON DELETE SET NULL,
  entity_type  text NOT NULL CHECK (entity_type IN ('podcast','speaker','nomination')),
  podcast_id   uuid REFERENCES public.podcasts(id) ON DELETE CASCADE,
  profile_id   uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  content      text NOT NULL,
  content_hash text NOT NULL,
  card_url     text,
  tweet_id     text,
  -- 'ambiguous' is the honest state for a send whose outcome we never learned:
  -- it may or may not be live on X, and nothing may assume either way.
  status       text NOT NULL CHECK (status IN ('posting','sent','failed','ambiguous','test_mode')),
  is_test      boolean NOT NULL DEFAULT false,
  source       text NOT NULL CHECK (source IN ('auto','manual')),
  posted_by    text,
  error        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT milestone_posts_refs_match_type CHECK (
    (entity_type = 'podcast'    AND podcast_id IS NOT NULL AND profile_id IS NULL) OR
    (entity_type = 'speaker'    AND podcast_id IS NULL     AND profile_id IS NOT NULL) OR
    (entity_type = 'nomination' AND podcast_id IS NOT NULL AND profile_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS milestone_posts_entity_idx
  ON public.milestone_posts (entity_type, podcast_id, profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS milestone_posts_event_idx
  ON public.milestone_posts (event_id);
CREATE INDEX IF NOT EXISTS milestone_posts_created_idx
  ON public.milestone_posts (created_at DESC);

DROP TRIGGER IF EXISTS milestone_posts_updated_at ON public.milestone_posts;
CREATE TRIGGER milestone_posts_updated_at
  BEFORE UPDATE ON public.milestone_posts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 6. The kill switch. Separate from the legacy `enabled`/`test_mode` pair on the
-- same singleton row, so turning the new posting path on is its own decision.
ALTER TABLE public.milestone_tweet_config
  ADD COLUMN IF NOT EXISTS x_posting_enabled boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.milestone_tweet_config.x_posting_enabled IS
  'Admin Hub phase 3b master switch for milestone posting to X. Default false: the system ships dark.';

-- Service-role only, like every other admin-hub table. Reads go through the
-- admin API routes with the service-role client.
REVOKE ALL ON public.milestone_rules              FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.milestone_templates          FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.milestone_entity_overrides   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.milestone_events             FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.milestone_posts              FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.milestone_rules            TO service_role;
GRANT ALL ON public.milestone_templates        TO service_role;
GRANT ALL ON public.milestone_entity_overrides TO service_role;
GRANT ALL ON public.milestone_events           TO service_role;
GRANT ALL ON public.milestone_posts            TO service_role;

COMMENT ON TABLE public.milestone_rules IS
  'Admin-editable half of constants/milestone_registry.ts (enabled, ladder, cadence). Seeded from the registry; parity is test-enforced.';
COMMENT ON TABLE public.milestone_templates IS
  'Post text per milestone rule. Exactly one is_default row per rule.';
COMMENT ON TABLE public.milestone_entity_overrides IS
  'Per-page mute / custom text for a milestone rule. One row per (rule, entity).';
COMMENT ON TABLE public.milestone_events IS
  'One row per detected milestone. dedupe_key is what stops a repeat post; baseline rows record thresholds already passed before the system was switched on.';
COMMENT ON TABLE public.milestone_posts IS
  'What was sent to X (or simulated in test mode), with the exact content and its hash.';

-- Seed. GENERATED by scripts/milestones/generate-seed-sql.ts from
-- constants/milestone_registry.ts. Regenerate rather than hand-edit.
INSERT INTO public.milestone_rules (rule_key, entity_type, enabled, ladder, cadence) VALUES
  ('nomination.votes', 'nomination', true, ARRAY[5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000]::int[], NULL),
  ('nomination.comment_featured', 'nomination', true, NULL, NULL),
  ('nomination.top_question', 'nomination', true, ARRAY[10, 25, 50]::int[], NULL),
  ('nomination.catalyst_joined', 'nomination', true, NULL, NULL),
  ('nomination.pledge_total', 'nomination', false, ARRAY[100000, 1000000, 5000000, 10000000]::int[], NULL),
  ('speaker.votes', 'speaker', true, ARRAY[5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000]::int[], NULL),
  ('speaker.momentum', 'speaker', true, ARRAY[25, 50, 100]::int[], NULL),
  ('speaker.new_show', 'speaker', true, ARRAY[2, 3, 5]::int[], NULL),
  ('podcast.votes', 'podcast', true, ARRAY[5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000]::int[], NULL),
  ('podcast.momentum', 'podcast', true, ARRAY[25, 50, 100]::int[], NULL),
  ('podcast.leaderboard', 'podcast', true, NULL, 'week'),
  ('podcast.new_nomination', 'podcast', true, ARRAY[5]::int[], NULL),
  ('podcast.nominations', 'podcast', true, ARRAY[5, 10, 25, 50]::int[], NULL)
ON CONFLICT (rule_key) DO NOTHING;

INSERT INTO public.milestone_templates (rule_key, name, template, is_default, enabled) VALUES
  ('nomination.votes', 'Votes', '{{vote_count}} fans want {{guest_handle}} on {{podcast_name}}. Add your vote: {{link}}', true, true),
  ('nomination.comment_featured', 'Featured comment', 'A fan on why {{guest_name}} belongs on {{podcast_name}}. Read it and add your vote: {{link}}', true, true),
  ('nomination.top_question', 'Top question', 'The top question fans want {{guest_name}} to answer on {{podcast_name}} has {{vote_count}} upvotes. Add yours: {{link}}', true, true),
  ('nomination.catalyst_joined', 'Catalyst joined', 'A catalyst has joined the call for {{guest_name}} on {{podcast_name}}. Add your vote: {{link}}', true, true),
  ('nomination.pledge_total', 'Pledged total', 'Fans have pledged {{pledged_total}} for {{guest_name}} on {{podcast_name}}. Add your vote: {{link}}', true, true),
  ('speaker.votes', 'Votes across shows', '{{vote_count}} votes across shows for {{speaker_handle}}. See where fans want them: {{link}}', true, true),
  ('speaker.momentum', 'Momentum', '{{vote_count}} votes this week for {{speaker_handle}}. See where fans want them: {{link}}', true, true),
  ('speaker.new_show', 'Wanted on another show', 'Fans now want {{speaker_handle}} on {{shows_count}} shows. See them: {{link}}', true, true),
  ('podcast.votes', 'Votes across nominations', '{{vote_count}} votes for guests fans want on {{podcast_name}}. See the board: {{link}}', true, true),
  ('podcast.momentum', 'Momentum', '{{vote_count}} votes this week for guests on {{podcast_name}}. See the board: {{link}}', true, true),
  ('podcast.leaderboard', 'Top 3 guests', 'This week''s most requested guests for {{podcast_name}}: {{top3}}. Add your vote: {{link}}', true, true),
  ('podcast.new_nomination', 'New nomination', '{{guest_name}} is now nominated for {{podcast_name}} with {{vote_count}} votes. Add yours: {{link}}', true, true),
  ('podcast.nominations', 'Guests nominated', '{{nominations_count}} guests are now nominated for {{podcast_name}}. See who: {{link}}', true, true)
ON CONFLICT DO NOTHING;
