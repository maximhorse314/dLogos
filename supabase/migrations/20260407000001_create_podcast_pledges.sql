-- ============================================================================
-- Podcast Pledges: Stripe-powered pledging for podcast nominations
-- ============================================================================

-- 1. podcast_pledges table
CREATE TABLE public.podcast_pledges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    podcast_id UUID NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
    x_handle TEXT,
    backer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'usd',
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending', 'confirmed', 'expired', 'failed')),
    stripe_session_id TEXT,
    stripe_payment_intent_id TEXT,
    is_public BOOLEAN NOT NULL DEFAULT true,
    customer_email TEXT,
    customer_name TEXT,
    causes TEXT[] DEFAULT '{}'::text[],
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_podcast_pledges_podcast_id ON public.podcast_pledges(podcast_id);
CREATE INDEX idx_podcast_pledges_backer_id ON public.podcast_pledges(backer_id);
CREATE INDEX idx_podcast_pledges_stripe_session ON public.podcast_pledges(stripe_session_id);
CREATE INDEX idx_podcast_pledges_confirmed ON public.podcast_pledges(status) WHERE status = 'confirmed';

-- 2. pledge_causes table
CREATE TABLE public.pledge_causes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    icon TEXT,
    description TEXT,
    total_raised_cents BIGINT DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed causes
INSERT INTO public.pledge_causes (name, icon, display_order) VALUES
    ('Mental health access', '🧠', 1),
    ('AI safety research', '🤖', 2),
    ('Open source education', '📚', 3),
    ('Free speech advocacy', '🗽', 4),
    ('Climate & clean energy', '🌍', 5),
    ('Scientific research', '🔬', 6);

-- 3. RPC: create_podcast_pledge
CREATE OR REPLACE FUNCTION public.create_podcast_pledge(
    p_podcast_id UUID,
    p_x_handle TEXT DEFAULT NULL,
    p_backer_id UUID DEFAULT NULL,
    p_amount_cents INTEGER DEFAULT 0,
    p_currency TEXT DEFAULT 'usd',
    p_stripe_session_id TEXT DEFAULT NULL,
    p_is_public BOOLEAN DEFAULT true,
    p_customer_email TEXT DEFAULT NULL,
    p_customer_name TEXT DEFAULT NULL,
    p_causes TEXT[] DEFAULT '{}'::text[]
)
RETURNS SETOF public.podcast_pledges
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    -- Verify podcast exists
    IF NOT EXISTS (SELECT 1 FROM public.podcasts WHERE id = p_podcast_id) THEN
        RAISE EXCEPTION 'Podcast not found';
    END IF;

    -- Verify pledge is enabled
    IF NOT COALESCE(
        (SELECT (page_config->>'pledge_enabled')::boolean FROM public.podcasts WHERE id = p_podcast_id),
        false
    ) THEN
        RAISE EXCEPTION 'Pledging is not enabled for this podcast';
    END IF;

    RETURN QUERY
    INSERT INTO public.podcast_pledges (
        podcast_id, x_handle, backer_id, amount_cents, currency,
        status, stripe_session_id, is_public, customer_email, customer_name, causes
    ) VALUES (
        p_podcast_id, p_x_handle, p_backer_id, p_amount_cents, p_currency,
        'pending', p_stripe_session_id, p_is_public, p_customer_email, p_customer_name, p_causes
    )
    RETURNING *;
END;
$$;

-- 4. RPC: confirm_podcast_pledge
CREATE OR REPLACE FUNCTION public.confirm_podcast_pledge(
    p_stripe_session_id TEXT,
    p_payment_intent_id TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_pledge RECORD;
    v_cause_count INTEGER;
    v_base_amount BIGINT;
    v_remainder INTEGER;
    v_i INTEGER;
BEGIN
    -- Get the pending pledge
    SELECT * INTO v_pledge
    FROM public.podcast_pledges
    WHERE stripe_session_id = p_stripe_session_id
      AND status = 'pending'
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN; -- No pending pledge found, idempotent
    END IF;

    -- Update pledge to confirmed
    UPDATE public.podcast_pledges
    SET status = 'confirmed',
        stripe_payment_intent_id = p_payment_intent_id,
        updated_at = NOW()
    WHERE id = v_pledge.id;

    -- Split amount across causes (if any)
    v_cause_count := COALESCE(array_length(v_pledge.causes, 1), 0);

    IF v_cause_count > 0 THEN
        v_base_amount := v_pledge.amount_cents / v_cause_count;
        v_remainder := v_pledge.amount_cents % v_cause_count;

        FOR v_i IN 1..v_cause_count LOOP
            UPDATE public.pledge_causes
            SET total_raised_cents = total_raised_cents + v_base_amount
                + CASE WHEN v_i <= v_remainder THEN 1 ELSE 0 END
            WHERE name = v_pledge.causes[v_i];
        END LOOP;
    END IF;
END;
$$;

-- 5. RPC: get_podcast_pledge_stats
CREATE OR REPLACE FUNCTION public.get_podcast_pledge_stats(
    p_podcast_id UUID,
    p_x_handle TEXT DEFAULT NULL
)
RETURNS TABLE (
    total_amount_cents BIGINT,
    pledge_count BIGINT,
    unique_backers BIGINT
)
LANGUAGE sql
STABLE
AS $$
    SELECT
        COALESCE(SUM(amount_cents), 0)::BIGINT AS total_amount_cents,
        COUNT(*)::BIGINT AS pledge_count,
        COUNT(DISTINCT backer_id)::BIGINT AS unique_backers
    FROM public.podcast_pledges
    WHERE podcast_id = p_podcast_id
      AND status = 'confirmed'
      AND (p_x_handle IS NULL OR x_handle = p_x_handle);
$$;

-- 6. RPC: get_recent_pledges
CREATE OR REPLACE FUNCTION public.get_recent_pledges(
    p_limit INTEGER DEFAULT 10
)
RETURNS JSON
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_rows JSON;
    v_totals JSON;
BEGIN
    -- Recent pledges (privacy-safe)
    SELECT json_agg(r) INTO v_rows
    FROM (
        SELECT
            CASE WHEN pp.is_public AND pp.customer_name IS NOT NULL
                THEN pp.customer_name
                ELSE 'Anonymous'
            END AS display_name,
            CASE WHEN pp.is_public AND pp.customer_name IS NOT NULL
                THEN CONCAT(
                    LEFT(split_part(pp.customer_name, ' ', 1), 1),
                    LEFT(COALESCE(split_part(pp.customer_name, ' ', 2), ''), 1)
                )
                ELSE '?'
            END AS initials,
            pp.amount_cents,
            pp.created_at,
            pp.causes
        FROM public.podcast_pledges pp
        WHERE pp.status = 'confirmed'
        ORDER BY pp.created_at DESC
        LIMIT p_limit
    ) r;

    -- Platform-wide totals
    SELECT json_build_object(
        'total_fans', COUNT(DISTINCT backer_id),
        'total_amount_cents', COALESCE(SUM(amount_cents), 0)
    ) INTO v_totals
    FROM public.podcast_pledges
    WHERE status = 'confirmed';

    RETURN json_build_object(
        'pledges', COALESCE(v_rows, '[]'::json),
        'totals', v_totals
    );
END;
$$;

-- 7. Grants
GRANT SELECT ON public.podcast_pledges TO anon, authenticated;
GRANT INSERT, UPDATE ON public.podcast_pledges TO authenticated, service_role;
GRANT SELECT ON public.pledge_causes TO anon, authenticated;
GRANT UPDATE ON public.pledge_causes TO service_role;
GRANT EXECUTE ON FUNCTION public.create_podcast_pledge TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_podcast_pledge TO service_role;
GRANT EXECUTE ON FUNCTION public.get_podcast_pledge_stats TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_recent_pledges TO anon, authenticated;
