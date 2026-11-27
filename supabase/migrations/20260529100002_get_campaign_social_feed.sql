-- Campaign Social Feed: compute-on-read auto-event union for ONE nomination
-- campaign, keyed by (podcast_id, x_handle). Mirrors the union shape of
-- get_user_activity_feed but keyed by campaign instead of user.
--
-- Returns auto-events only (milestone/comment/video/catalyst). The API merges
-- these with the campaign_social_moments overlay + manual moments.
--
-- moment_key values are stable so the overlay can attach:
--   milestone:<threshold> | comment:<signature_id> | video:<video_id> | catalyst:<catalyst_id>

drop function if exists public.get_campaign_social_feed(uuid, text, int, int, int, int);
create function public.get_campaign_social_feed(
  p_podcast_id        uuid,
  p_x_handle          text,
  p_milestone_start   int default 200,
  p_milestone_interval int default 100,
  p_limit             int default 100,
  p_offset            int default 0
)
returns table (
  moment_type text,
  moment_key  text,
  occurred_at timestamptz,
  title       text,
  summary     text,
  payload     jsonb
) language sql stable as $$
  with norm as (
    select lower(replace(p_x_handle, '@', '')) as h
  ),
  sigs as (
    select s.*
    from public.nomination_signatures s, norm
    where s.podcast_id = p_podcast_id
      and lower(replace(s.x_handle, '@', '')) = norm.h
  ),
  vote_count as (
    select count(*)::int as n from sigs
  ),
  -- rank signatures chronologically so milestone N can carry the timestamp of
  -- the signature that actually crossed it (otherwise milestones float to the
  -- top of the feed on every read).
  sigs_ranked as (
    select s.id, s.created_at,
           row_number() over (order by s.created_at asc, s.id asc) as rn
    from sigs s
  ),
  -- one milestone row per crossed threshold (<= current count)
  milestones as (
    select
      'milestone'::text as moment_type,
      'milestone:' || g.threshold as moment_key,
      coalesce(
        (select sr.created_at from sigs_ranked sr where sr.rn = g.threshold),
        (select max(created_at) from sigs)
      ) as occurred_at,
      (g.threshold || ' votes reached') as title,
      ('This campaign has passed ' || g.threshold || ' votes.') as summary,
      jsonb_build_object('threshold', g.threshold, 'current_count', (select n from vote_count)) as payload
    from generate_series(
      p_milestone_start,
      greatest(p_milestone_start, (select n from vote_count)),
      p_milestone_interval
    ) as g(threshold)
    where (select n from vote_count) >= g.threshold
  ),
  comments as (
    select
      'comment'::text as moment_type,
      'comment:' || s.id as moment_key,
      s.created_at as occurred_at,
      (coalesce(nullif(trim(s.display_name), ''), trim(s.first_name || ' ' || s.last_name)) || ' commented') as title,
      s.comment as summary,
      jsonb_build_object(
        'signature_id', s.id,
        'signer_name', coalesce(nullif(trim(s.display_name), ''), trim(s.first_name || ' ' || s.last_name)),
        'signer_x_handle', lower(replace(s.x_handle, '@', '')),
        'comment', s.comment,
        'signature_number', s.signature_number,
        'is_featured', s.is_featured
      ) as payload
    from sigs s
    where s.comment is not null and length(trim(s.comment)) > 0
    order by s.is_featured desc, length(s.comment) desc, s.created_at desc
    limit 50
  ),
  videos as (
    select
      'video'::text as moment_type,
      'video:' || v.id as moment_key,
      v.created_at as occurred_at,
      'New video submission' as title,
      null::text as summary,
      jsonb_build_object(
        'video_id', v.id,
        'mux_playback_id', v.mux_playback_id,
        'thumbnail_url', v.thumbnail_url,
        'signer_name', (
          select coalesce(nullif(trim(s2.display_name), ''), trim(s2.first_name || ' ' || s2.last_name))
          from public.nomination_signatures s2 where s2.id = v.signature_id
        )
      ) as payload
    from public.nomination_videos v, norm
    where v.podcast_id = p_podcast_id
      and lower(replace(v.x_handle, '@', '')) = norm.h
      and v.status = 'ready'
      and v.moderation_status = 'approved'
  ),
  catalysts as (
    select
      'catalyst'::text as moment_type,
      'catalyst:' || c.id as moment_key,
      c.created_at as occurred_at,
      (c.name || ' joined as a catalyst') as title,
      c.descriptor as summary,
      jsonb_build_object(
        'catalyst_id', c.id,
        'name', c.name,
        'x_handle', lower(replace(c.x_handle, '@', '')),
        'descriptor', c.descriptor,
        'image_url', c.image_url,
        'social_url', c.social_url
      ) as payload
    from public.nomination_catalysts c, norm
    where c.podcast_id = p_podcast_id
      and lower(replace(c.x_handle, '@', '')) = norm.h
  ),
  unioned as (
    select * from milestones
    union all select * from comments
    union all select * from videos
    union all select * from catalysts
  )
  select moment_type, moment_key, occurred_at, title, summary, payload
  from unioned
  order by occurred_at desc, moment_key desc
  limit p_limit offset p_offset;
$$;

grant execute on function public.get_campaign_social_feed(uuid, text, int, int, int, int) to service_role;
