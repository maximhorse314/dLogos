BEGIN;
SELECT plan(6);
SELECT has_function('public', 'hub_overview_counts', ARRAY['text','uuid','uuid'], 'rpc exists');
SELECT id AS podcast_id FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
SELECT id AS profile_id FROM public.profiles WHERE profile_type = 'reserved' AND x_handle IS NOT NULL ORDER BY created_at LIMIT 1 \gset
-- three signatures now, one old
-- first_name/last_name (NOT NULL VARCHAR(100)) and invite_code (NOT NULL UNIQUE
-- VARCHAR(10)) are not defaulted or trigger-filled on this table (invite_code is
-- minted by the create_nomination_signature RPC, not a table trigger) — added the
-- minimal values the brief's own note calls for; assertions are unchanged.
INSERT INTO public.nomination_signatures (podcast_id, nominee_profile_id, x_handle, email, display_name, first_name, last_name, invite_code, created_at)
SELECT :'podcast_id', :'profile_id', p.x_handle, 'a' || g || '@example.com', 'A ' || g, 'A', 'G' || g, 'HUBTST' || g, CASE WHEN g = 3 THEN now() - interval '30 days' ELSE now() END
FROM public.profiles p, generate_series(1,3) g WHERE p.id = :'profile_id';
SELECT is((public.hub_overview_counts('nomination', :'podcast_id', :'profile_id')->>'votes')::int, (SELECT count(*)::int FROM public.nomination_signatures WHERE podcast_id = :'podcast_id' AND nominee_profile_id = :'profile_id'), 'nomination votes = signatures');
SELECT is((public.hub_overview_counts('nomination', :'podcast_id', :'profile_id')->>'votes_7d')::int, (SELECT count(*)::int FROM public.nomination_signatures WHERE podcast_id = :'podcast_id' AND nominee_profile_id = :'profile_id' AND created_at > now() - interval '7 days'), 'votes_7d windowed');
SELECT ok((public.hub_overview_counts('podcast', :'podcast_id', NULL)->>'nominations')::int >= 1, 'podcast nominations counts distinct nominees');
SELECT ok((public.hub_overview_counts('speaker', NULL, :'profile_id')->>'shows')::int >= 1, 'speaker shows counts distinct podcasts');
SELECT throws_ok($$SELECT public.hub_overview_counts('bogus', NULL, NULL)$$, 'P0001', NULL, 'unknown kind raises');
SELECT * FROM finish();
ROLLBACK;
