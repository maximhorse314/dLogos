-- Migration: Petition-Style Nominations
-- Transforms podcast nominations from vote-based to petition-style signing system
-- See /docs/PRD-petition-style-nominations.md for full specification

-- ============================================================================
-- PART 1: NEW TABLES
-- ============================================================================

-- 1.1 Create nomination_signatures table
-- Stores petition signatures for podcast nominations (replaces votes)
CREATE TABLE IF NOT EXISTS public.nomination_signatures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  signer_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL,
  display_name VARCHAR(200),
  is_public BOOLEAN DEFAULT true,
  comment TEXT,
  ip_hash VARCHAR(64),
  invite_code VARCHAR(10) UNIQUE NOT NULL,
  referrer_code VARCHAR(10),
  is_featured BOOLEAN DEFAULT false,
  shared BOOLEAN DEFAULT false,
  share_platform VARCHAR(50),
  signature_number INTEGER, -- Position in signature order (auto-calculated)
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT nomination_signatures_podcast_handle_email_unique
    UNIQUE (podcast_id, x_handle, email)
);

-- Create indexes for nomination_signatures
CREATE INDEX IF NOT EXISTS idx_nomination_signatures_podcast_id
ON public.nomination_signatures(podcast_id);

CREATE INDEX IF NOT EXISTS idx_nomination_signatures_x_handle
ON public.nomination_signatures(x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_signatures_podcast_x_handle
ON public.nomination_signatures(podcast_id, x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_signatures_signer_id
ON public.nomination_signatures(signer_id);

CREATE INDEX IF NOT EXISTS idx_nomination_signatures_email
ON public.nomination_signatures(email);

CREATE INDEX IF NOT EXISTS idx_nomination_signatures_invite_code
ON public.nomination_signatures(invite_code);

CREATE INDEX IF NOT EXISTS idx_nomination_signatures_referrer_code
ON public.nomination_signatures(referrer_code);

CREATE INDEX IF NOT EXISTS idx_nomination_signatures_created_at
ON public.nomination_signatures(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_nomination_signatures_is_featured
ON public.nomination_signatures(podcast_id, x_handle, is_featured)
WHERE is_featured = true;

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_nomination_signatures_updated_at ON public.nomination_signatures;
CREATE TRIGGER update_nomination_signatures_updated_at
  BEFORE UPDATE ON public.nomination_signatures
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Add table comments
COMMENT ON TABLE public.nomination_signatures IS
'Petition signatures for podcast guest nominations. Each row represents a person signing in support of a guest appearing on a podcast.';

COMMENT ON COLUMN public.nomination_signatures.invite_code IS
'Unique 6-character referral code for tracking who brought new signers';

COMMENT ON COLUMN public.nomination_signatures.referrer_code IS
'invite_code of the person who referred this signer (if any)';

COMMENT ON COLUMN public.nomination_signatures.signature_number IS
'Position in signature order for this nomination (e.g., "You are signature #47")';


-- 1.2 Create nomination_catalysts table
-- Key endorsers/champions for nominations
CREATE TABLE IF NOT EXISTS public.nomination_catalysts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  name VARCHAR(200) NOT NULL,
  image_url TEXT,
  social_url TEXT,
  descriptor TEXT, -- e.g., "Tech Journalist", "Policy Expert"
  display_order INTEGER DEFAULT 0,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT nomination_catalysts_podcast_handle_name_unique
    UNIQUE (podcast_id, x_handle, name)
);

-- Create indexes for nomination_catalysts
CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_podcast_id
ON public.nomination_catalysts(podcast_id);

CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_x_handle
ON public.nomination_catalysts(x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_podcast_x_handle
ON public.nomination_catalysts(podcast_id, x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_catalysts_display_order
ON public.nomination_catalysts(podcast_id, x_handle, display_order);

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_nomination_catalysts_updated_at ON public.nomination_catalysts;
CREATE TRIGGER update_nomination_catalysts_updated_at
  BEFORE UPDATE ON public.nomination_catalysts
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE public.nomination_catalysts IS
'Key endorsers/champions for podcast nominations. These are influential people who support the nomination.';


-- 1.3 Create nomination_videos table
-- User-submitted video testimonials
CREATE TABLE IF NOT EXISTS public.nomination_videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  signature_id UUID REFERENCES nomination_signatures(id) ON DELETE SET NULL,
  mux_upload_id TEXT,
  mux_playback_id TEXT,
  mux_asset_id TEXT,
  duration_seconds INTEGER,
  thumbnail_url TEXT,
  status VARCHAR(50) DEFAULT 'pending',
  moderation_status VARCHAR(50) DEFAULT 'pending',
  rejection_reason TEXT,
  moderated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  moderated_at TIMESTAMPTZ,
  is_featured BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT nomination_videos_status_check
    CHECK (status IN ('pending', 'uploading', 'processing', 'ready', 'error')),
  CONSTRAINT nomination_videos_moderation_check
    CHECK (moderation_status IN ('pending', 'approved', 'rejected'))
);

-- Create indexes for nomination_videos
CREATE INDEX IF NOT EXISTS idx_nomination_videos_podcast_id
ON public.nomination_videos(podcast_id);

CREATE INDEX IF NOT EXISTS idx_nomination_videos_x_handle
ON public.nomination_videos(x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_videos_podcast_x_handle
ON public.nomination_videos(podcast_id, x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_videos_signature_id
ON public.nomination_videos(signature_id);

CREATE INDEX IF NOT EXISTS idx_nomination_videos_status
ON public.nomination_videos(status);

CREATE INDEX IF NOT EXISTS idx_nomination_videos_moderation_status
ON public.nomination_videos(moderation_status);

CREATE INDEX IF NOT EXISTS idx_nomination_videos_approved
ON public.nomination_videos(podcast_id, x_handle, moderation_status)
WHERE moderation_status = 'approved' AND status = 'ready';

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_nomination_videos_updated_at ON public.nomination_videos;
CREATE TRIGGER update_nomination_videos_updated_at
  BEFORE UPDATE ON public.nomination_videos
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE public.nomination_videos IS
'Video testimonials submitted by supporters of podcast nominations. Hosted on Mux.';


-- 1.4 Create nomination_updates table
-- Admin-posted updates for nominations
CREATE TABLE IF NOT EXISTS public.nomination_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  title VARCHAR(200),
  content TEXT NOT NULL,
  author_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for nomination_updates
CREATE INDEX IF NOT EXISTS idx_nomination_updates_podcast_id
ON public.nomination_updates(podcast_id);

CREATE INDEX IF NOT EXISTS idx_nomination_updates_x_handle
ON public.nomination_updates(x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_updates_podcast_x_handle
ON public.nomination_updates(podcast_id, x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_updates_created_at
ON public.nomination_updates(created_at DESC);

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_nomination_updates_updated_at ON public.nomination_updates;
CREATE TRIGGER update_nomination_updates_updated_at
  BEFORE UPDATE ON public.nomination_updates
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE public.nomination_updates IS
'Admin-posted updates for podcast nominations, similar to campaign updates.';


-- 1.5 Create nomination_email_templates table
-- Templates for milestone and custom emails
CREATE TABLE IF NOT EXISTS public.nomination_email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id UUID REFERENCES podcasts(id) ON DELETE CASCADE, -- NULL for global templates
  x_handle TEXT, -- NULL for global templates
  milestone INTEGER, -- NULL for custom emails (100, 250, 500, 1000, etc.)
  template_type VARCHAR(50) DEFAULT 'milestone', -- 'milestone' or 'custom'
  subject VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  is_enabled BOOLEAN DEFAULT true,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT nomination_email_templates_type_check
    CHECK (template_type IN ('milestone', 'custom'))
);

-- Create indexes for nomination_email_templates
CREATE INDEX IF NOT EXISTS idx_nomination_email_templates_podcast_x_handle
ON public.nomination_email_templates(podcast_id, x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_email_templates_milestone
ON public.nomination_email_templates(milestone);

CREATE INDEX IF NOT EXISTS idx_nomination_email_templates_type
ON public.nomination_email_templates(template_type);

-- Add updated_at trigger
DROP TRIGGER IF EXISTS update_nomination_email_templates_updated_at ON public.nomination_email_templates;
CREATE TRIGGER update_nomination_email_templates_updated_at
  BEFORE UPDATE ON public.nomination_email_templates
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE public.nomination_email_templates IS
'Email templates for nomination milestones and custom admin emails.';


-- 1.6 Create nomination_email_history table
-- History of sent emails
CREATE TABLE IF NOT EXISTS public.nomination_email_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID REFERENCES nomination_email_templates(id) ON DELETE SET NULL,
  podcast_id UUID REFERENCES podcasts(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  subject VARCHAR(200) NOT NULL,
  body_preview TEXT, -- First 500 chars of body
  recipient_count INTEGER NOT NULL,
  sent_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  sent_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for nomination_email_history
CREATE INDEX IF NOT EXISTS idx_nomination_email_history_podcast_x_handle
ON public.nomination_email_history(podcast_id, x_handle);

CREATE INDEX IF NOT EXISTS idx_nomination_email_history_sent_at
ON public.nomination_email_history(sent_at DESC);

COMMENT ON TABLE public.nomination_email_history IS
'History of emails sent to nomination signers.';


-- ============================================================================
-- PART 2: EXTEND EXISTING TABLES
-- ============================================================================

-- 2.1 Extend podcast_nomination_metadata table
-- Add hook and sources columns
ALTER TABLE public.podcast_nomination_metadata
ADD COLUMN IF NOT EXISTS hook TEXT,
ADD COLUMN IF NOT EXISTS sources JSONB DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.podcast_nomination_metadata.hook IS
'Headline pitch for the nomination (1-2 sentences)';

COMMENT ON COLUMN public.podcast_nomination_metadata.sources IS
'Array of source citations: [{"title": "...", "url": "...", "source": "NBC News"}]';


-- 2.2 Extend podcast_nomination_media table
-- Add media_type, platform, rejection_reason, is_featured columns
--
-- Note: Guarded behind a table-exists check because migration
-- 20251217180633_create_podcast_embedded_media_table.sql (applied later in
-- chronological order than this file's number would suggest on some envs)
-- renames podcast_nomination_media → podcast_embedded_media. On any env
-- where the rename already ran, this block is a no-op. The columns added
-- here were never referenced by application code.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'podcast_nomination_media'
  ) THEN
    ALTER TABLE public.podcast_nomination_media
    ADD COLUMN IF NOT EXISTS media_type VARCHAR(50) DEFAULT 'link',
    ADD COLUMN IF NOT EXISTS platform VARCHAR(50),
    ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
    ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT false;

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'podcast_nomination_media_type_check'
    ) THEN
      ALTER TABLE public.podcast_nomination_media
      ADD CONSTRAINT podcast_nomination_media_type_check
      CHECK (media_type IN ('link', 'tweet', 'youtube', 'tiktok', 'instagram', 'reddit', 'discord', 'article'));
    END IF;

    COMMENT ON COLUMN public.podcast_nomination_media.media_type IS
    'Type of media: link, tweet, youtube, tiktok, instagram, reddit, discord, article';

    COMMENT ON COLUMN public.podcast_nomination_media.platform IS
    'Source platform: twitter, youtube, tiktok, instagram, reddit, discord, news';

    COMMENT ON COLUMN public.podcast_nomination_media.rejection_reason IS
    'Reason for rejection if media was not approved';

    COMMENT ON COLUMN public.podcast_nomination_media.is_featured IS
    'Whether this media item is featured prominently';

    CREATE INDEX IF NOT EXISTS idx_podcast_nomination_media_featured
    ON public.podcast_nomination_media(podcast_id, x_handle, is_featured)
    WHERE is_featured = true;
  END IF;
END $$;


-- ============================================================================
-- PART 3: RPC FUNCTIONS
-- ============================================================================

-- 3.1 Function to generate unique invite code
CREATE OR REPLACE FUNCTION generate_nomination_invite_code()
RETURNS TEXT AS $$
DECLARE
  new_code TEXT;
  code_exists BOOLEAN;
BEGIN
  LOOP
    -- Generate 6-character uppercase alphanumeric code
    new_code := upper(substring(md5(random()::text || clock_timestamp()::text) from 1 for 6));

    -- Check if code already exists
    SELECT EXISTS(
      SELECT 1 FROM nomination_signatures WHERE invite_code = new_code
    ) INTO code_exists;

    EXIT WHEN NOT code_exists;
  END LOOP;

  RETURN new_code;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION generate_nomination_invite_code() IS
'Generates a unique 6-character invite code for nomination signatures';


-- 3.2 Function to create nomination signature with auto-generated invite code
CREATE OR REPLACE FUNCTION create_nomination_signature(
  p_podcast_id UUID,
  p_x_handle TEXT,
  p_signer_id UUID,
  p_first_name VARCHAR(100),
  p_last_name VARCHAR(100),
  p_email VARCHAR(255),
  p_display_name VARCHAR(200) DEFAULT NULL,
  p_is_public BOOLEAN DEFAULT true,
  p_comment TEXT DEFAULT NULL,
  p_ip_hash VARCHAR(64) DEFAULT NULL,
  p_referrer_code VARCHAR(10) DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  invite_code VARCHAR(10),
  signature_number INTEGER,
  is_new BOOLEAN
) AS $$
DECLARE
  v_id UUID;
  v_invite_code VARCHAR(10);
  v_signature_number INTEGER;
  v_existing_id UUID;
BEGIN
  -- Check if signature already exists for this email + nomination
  SELECT ns.id INTO v_existing_id
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id
    AND ns.x_handle = p_x_handle
    AND ns.email = p_email;

  IF v_existing_id IS NOT NULL THEN
    -- Return existing signature
    RETURN QUERY
    SELECT
      ns.id,
      ns.invite_code,
      ns.signature_number,
      false AS is_new
    FROM nomination_signatures ns
    WHERE ns.id = v_existing_id;
    RETURN;
  END IF;

  -- Generate unique invite code
  v_invite_code := generate_nomination_invite_code();

  -- Calculate signature number (position in order)
  SELECT COALESCE(MAX(ns.signature_number), 0) + 1 INTO v_signature_number
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id AND ns.x_handle = p_x_handle;

  -- Insert new signature
  INSERT INTO nomination_signatures (
    podcast_id,
    x_handle,
    signer_id,
    first_name,
    last_name,
    email,
    display_name,
    is_public,
    comment,
    ip_hash,
    invite_code,
    referrer_code,
    signature_number
  ) VALUES (
    p_podcast_id,
    p_x_handle,
    p_signer_id,
    p_first_name,
    p_last_name,
    p_email,
    p_display_name,
    p_is_public,
    p_comment,
    p_ip_hash,
    v_invite_code,
    p_referrer_code,
    v_signature_number
  )
  RETURNING nomination_signatures.id INTO v_id;

  RETURN QUERY
  SELECT
    v_id,
    v_invite_code,
    v_signature_number,
    true AS is_new;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION create_nomination_signature IS
'Creates a new nomination signature with auto-generated invite code and signature number. Returns existing signature if email already signed.';


-- 3.3 Function to get nomination signature stats for returning signer
CREATE OR REPLACE FUNCTION get_nomination_signer_stats(
  p_podcast_id UUID,
  p_x_handle TEXT,
  p_email VARCHAR(255)
)
RETURNS TABLE (
  signature_id UUID,
  signature_number INTEGER,
  total_signatures INTEGER,
  signatures_since_you INTEGER,
  invite_code VARCHAR(10),
  share_views INTEGER,
  signed_at TIMESTAMPTZ,
  next_milestone INTEGER,
  signatures_to_milestone INTEGER
) AS $$
DECLARE
  v_signature RECORD;
  v_total INTEGER;
  v_since_you INTEGER;
  v_share_views INTEGER;
  v_next_milestone INTEGER;
  v_milestones INTEGER[] := ARRAY[100, 250, 500, 1000, 2500, 5000, 10000];
BEGIN
  -- Get the signer's signature
  SELECT * INTO v_signature
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id
    AND ns.x_handle = p_x_handle
    AND ns.email = p_email;

  IF v_signature IS NULL THEN
    RETURN;
  END IF;

  -- Get total signatures
  SELECT COUNT(*) INTO v_total
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id AND ns.x_handle = p_x_handle;

  -- Get signatures since this person signed
  SELECT COUNT(*) INTO v_since_you
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id
    AND ns.x_handle = p_x_handle
    AND ns.created_at > v_signature.created_at;

  -- Get share views (count of signatures with this person's referrer code)
  SELECT COUNT(*) INTO v_share_views
  FROM nomination_signatures ns
  WHERE ns.referrer_code = v_signature.invite_code;

  -- Calculate next milestone
  v_next_milestone := NULL;
  FOR i IN 1..array_length(v_milestones, 1) LOOP
    IF v_total < v_milestones[i] THEN
      v_next_milestone := v_milestones[i];
      EXIT;
    END IF;
  END LOOP;

  RETURN QUERY
  SELECT
    v_signature.id,
    v_signature.signature_number,
    v_total,
    v_since_you,
    v_signature.invite_code,
    v_share_views,
    v_signature.created_at,
    v_next_milestone,
    CASE WHEN v_next_milestone IS NOT NULL THEN v_next_milestone - v_total ELSE NULL END;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION get_nomination_signer_stats IS
'Gets stats for a returning signer: their position, signatures since they signed, share performance, etc.';


-- 3.4 Function to get nomination signature count
CREATE OR REPLACE FUNCTION get_nomination_signature_count(
  p_podcast_id UUID,
  p_x_handle TEXT
)
RETURNS INTEGER AS $$
BEGIN
  RETURN (
    SELECT COUNT(*)::INTEGER
    FROM nomination_signatures
    WHERE podcast_id = p_podcast_id AND x_handle = p_x_handle
  );
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION get_nomination_signature_count IS
'Gets the total number of signatures for a nomination';


-- ============================================================================
-- PART 4: DEFAULT DATA
-- ============================================================================

-- Insert default milestone email templates (global)
INSERT INTO nomination_email_templates (podcast_id, x_handle, milestone, template_type, subject, body, is_enabled)
VALUES
  (NULL, NULL, 100, 'milestone',
   '100 people want {{guest_name}} on {{podcast_name}}!',
   E'UPDATE: 100 people want {{guest_name}} on {{podcast_name}}\n\nThanks to early supporters like {{early_supporters}} who helped get this started.\n\nNext milestone: 250 signatures.\n\nAdd yours: {{nomination_url}}',
   true),
  (NULL, NULL, 250, 'milestone',
   'MOMENTUM: 250 signatures for {{guest_name}} on {{podcast_name}}',
   E'MOMENTUM: 250 signatures in {{days_since_first}} days\n\n{{guest_name}} → {{podcast_host}}, your audience has spoken.\n\nThis conversation needs to happen.\n\nNext: 500. Join us: {{nomination_url}}',
   true),
  (NULL, NULL, 500, 'milestone',
   'MILESTONE: 500 people want {{guest_name}} on {{podcast_name}}',
   E'MILESTONE: 500 people want {{guest_name}} on {{podcast_name}}\n\nThat''s 500 potential listeners telling {{podcast_host}} this is the conversation they want.\n\nCan we hit 1,000?\n\nSign: {{nomination_url}}',
   true),
  (NULL, NULL, 1000, 'milestone',
   '1,000 SIGNATURES: {{guest_name}} on {{podcast_name}}',
   E'1,000 SIGNATURES!\n\n{{guest_name}} on {{podcast_name}} has reached a major milestone.\n\nThe people have spoken. This conversation needs to happen.\n\nKeep the momentum going: {{nomination_url}}',
   true)
ON CONFLICT DO NOTHING;


-- ============================================================================
-- PART 5: ROW LEVEL SECURITY
-- ============================================================================

-- Enable RLS on new tables
ALTER TABLE public.nomination_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nomination_catalysts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nomination_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nomination_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nomination_email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nomination_email_history ENABLE ROW LEVEL SECURITY;

-- nomination_signatures policies
CREATE POLICY "Public read access for public signatures"
ON public.nomination_signatures FOR SELECT
USING (is_public = true);

CREATE POLICY "Users can read their own signatures"
ON public.nomination_signatures FOR SELECT
TO authenticated
USING (signer_id = auth.uid() OR email = (SELECT email FROM profiles WHERE id = auth.uid()));

CREATE POLICY "Users can insert signatures"
ON public.nomination_signatures FOR INSERT
WITH CHECK (true);

CREATE POLICY "Users can update their own signatures"
ON public.nomination_signatures FOR UPDATE
TO authenticated
USING (signer_id = auth.uid());

-- nomination_catalysts policies (public read, admin write)
CREATE POLICY "Public read access for catalysts"
ON public.nomination_catalysts FOR SELECT
USING (true);

CREATE POLICY "Admin insert for catalysts"
ON public.nomination_catalysts FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

CREATE POLICY "Admin update for catalysts"
ON public.nomination_catalysts FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

CREATE POLICY "Admin delete for catalysts"
ON public.nomination_catalysts FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

-- nomination_videos policies
CREATE POLICY "Public read for approved videos"
ON public.nomination_videos FOR SELECT
USING (moderation_status = 'approved' AND status = 'ready');

CREATE POLICY "Users can read their own videos"
ON public.nomination_videos FOR SELECT
TO authenticated
USING (
  signature_id IN (
    SELECT id FROM nomination_signatures WHERE signer_id = auth.uid()
  )
);

CREATE POLICY "Admin read all videos"
ON public.nomination_videos FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

CREATE POLICY "Users can insert videos"
ON public.nomination_videos FOR INSERT
TO authenticated
WITH CHECK (true);

CREATE POLICY "Admin update for videos"
ON public.nomination_videos FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

-- nomination_updates policies (public read, admin write)
CREATE POLICY "Public read access for updates"
ON public.nomination_updates FOR SELECT
USING (true);

CREATE POLICY "Admin insert for updates"
ON public.nomination_updates FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

CREATE POLICY "Admin update for updates"
ON public.nomination_updates FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

CREATE POLICY "Admin delete for updates"
ON public.nomination_updates FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

-- nomination_email_templates policies (admin only)
CREATE POLICY "Admin read for email templates"
ON public.nomination_email_templates FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

CREATE POLICY "Admin insert for email templates"
ON public.nomination_email_templates FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

CREATE POLICY "Admin update for email templates"
ON public.nomination_email_templates FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

-- nomination_email_history policies (admin only)
CREATE POLICY "Admin read for email history"
ON public.nomination_email_history FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);

CREATE POLICY "Admin insert for email history"
ON public.nomination_email_history FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND email LIKE '%@dlogos.xyz'
  )
);
