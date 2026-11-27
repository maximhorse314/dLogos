BEGIN;
SELECT plan(11);
SELECT has_table('public', 'custom_share_templates', 'table exists');
SELECT has_column('public', 'custom_share_templates', 'carousel_position', 'carousel_position');

SELECT id AS podcast_id FROM public.podcasts ORDER BY created_at LIMIT 1 \gset
SELECT id AS profile_id FROM public.profiles WHERE profile_type = 'reserved' ORDER BY created_at LIMIT 1 \gset

SELECT lives_ok(format($$INSERT INTO public.custom_share_templates (entity_type, podcast_id, slot, image_url) VALUES ('podcast', %L, 1, 'https://x/1.jpg')$$, :'podcast_id'), 'podcast slot inserts');
SELECT throws_ok(format($$INSERT INTO public.custom_share_templates (entity_type, podcast_id, slot, image_url) VALUES ('podcast', %L, 1, 'https://x/dup.jpg')$$, :'podcast_id'), '23505', NULL, 'one row per (entity, slot)');
SELECT throws_ok(format($$INSERT INTO public.custom_share_templates (entity_type, podcast_id, slot, image_url) VALUES ('podcast', %L, 10, 'https://x/10.jpg')$$, :'podcast_id'), '23514', NULL, 'slot 1..9');
SELECT throws_ok(format($$INSERT INTO public.custom_share_templates (entity_type, podcast_id, profile_id, slot, image_url) VALUES ('speaker', %L, %L, 2, 'https://x/2.jpg')$$, :'podcast_id', :'profile_id'), '23514', NULL, 'speaker row must not carry podcast_id');

-- Seed ONE legacy row so the parity assertions below are not vacuously 0 = 0 on a
-- fresh DB. Legacy x_handle is stored bare-lowercase (CHECK, 20260527130002), and
-- hero_order has NO bounds CHECK there — 42 is deliberately out of the new table's
-- 1..9 range, so this row also exercises the backfill's CASE guard.
SELECT id AS handled_profile_id, LOWER(REPLACE(x_handle, '@', '')) AS handled_bare
  FROM public.profiles WHERE x_handle IS NOT NULL ORDER BY created_at LIMIT 1 \gset

DELETE FROM public.nomination_custom_share_templates
 WHERE podcast_id = :'podcast_id' AND x_handle = :'handled_bare' AND slot = 9;
INSERT INTO public.nomination_custom_share_templates (podcast_id, x_handle, slot, image_url, hero_order)
VALUES (:'podcast_id', :'handled_bare', 9, 'https://x/legacy-9.jpg', 42);

-- Re-run the migration's own backfill statement over the row just seeded. With an
-- unguarded hero_order this raises 23514 (ON CONFLICT DO NOTHING does not catch a
-- CHECK violation) and aborts the migration, so this is the regression test.
SELECT lives_ok($$
  INSERT INTO public.custom_share_templates
    (entity_type, podcast_id, profile_id, slot, image_url, width, height, bytes, carousel_position, created_by, created_at, updated_at)
  SELECT 'nomination', l.podcast_id, p.id, l.slot, l.image_url, l.width, l.height, l.bytes,
         CASE WHEN l.hero_order BETWEEN 1 AND 9 THEN l.hero_order END,
         l.created_by, l.created_at, l.updated_at
    FROM public.nomination_custom_share_templates l
    JOIN public.profiles p ON lower(p.x_handle) = '@' || lower(l.x_handle)
  ON CONFLICT DO NOTHING
$$, 'an out-of-range legacy hero_order does not abort the backfill');

SELECT is(
  (SELECT carousel_position FROM public.custom_share_templates
    WHERE entity_type = 'nomination' AND podcast_id = :'podcast_id'
      AND profile_id = :'handled_profile_id' AND slot = 9),
  NULL::smallint,
  'out-of-range hero_order is dropped to NULL; the image is still migrated');

-- backfill parity: every legacy nomination row with a resolvable handle has a twin
SELECT is(
  (SELECT count(*) FROM public.nomination_custom_share_templates l
     JOIN public.profiles p ON lower(p.x_handle) = '@' || lower(l.x_handle)
     LEFT JOIN public.custom_share_templates c
       ON c.entity_type = 'nomination' AND c.podcast_id = l.podcast_id AND c.profile_id = p.id AND c.slot = l.slot
    WHERE c.id IS NULL),
  0::bigint,
  'every legacy nomination slot with a resolvable nominee was backfilled');

-- the mapped/unmapped split: mapped legacy rows == rows in the new table for that set.
-- Unmapped legacy rows (no profile for the handle) are reported by the migration's
-- RAISE NOTICE and are deliberately NOT migrated, so they are absent from both sides.
SELECT is(
  (SELECT count(*) FROM public.nomination_custom_share_templates l
     JOIN public.profiles p ON lower(p.x_handle) = '@' || lower(l.x_handle)
     JOIN public.custom_share_templates c
       ON c.entity_type = 'nomination' AND c.podcast_id = l.podcast_id AND c.profile_id = p.id AND c.slot = l.slot),
  (SELECT count(*) FROM public.nomination_custom_share_templates l
     JOIN public.profiles p ON lower(p.x_handle) = '@' || lower(l.x_handle)),
  'mapped legacy rows == migrated rows');

SELECT cmp_ok(
  (SELECT count(*) FROM public.nomination_custom_share_templates l
     JOIN public.profiles p ON lower(p.x_handle) = '@' || lower(l.x_handle)),
  '>=', 1::bigint,
  'at least one mapped legacy row exists, so the parity assertions are not vacuous');

SELECT * FROM finish();
ROLLBACK;
