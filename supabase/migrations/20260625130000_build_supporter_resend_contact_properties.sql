-- Universal Resend contact enrichment: one round-trip snapshot for an email/profile.
-- service_role only (called by the ops-runner worker). Read-only / STABLE.
create or replace function public.build_supporter_resend_contact_properties(
  p_email text,
  p_profile_id uuid
)
returns table (
  first_name text,
  last_name text,
  display_name text,
  user_id text,
  total_votes int,
  total_boosts int,
  total_comments int,
  total_shares int,
  total_questions int,
  total_topics_suggested int,
  first_campaign_supported text,
  last_campaign_supported text,
  last_guest_supported text,
  last_podcast_supported text,
  last_activity_at text
)
language sql
stable
security definer
set search_path = public
as $$
  with prof as (
    select p.id, p.first_name, p.last_name, p.username,
           coalesce(
             nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
             p.username
           ) as composed_display_name
    from profiles p
    where (p_profile_id is not null and p.id = p_profile_id)
       or (p_email is not null and lower(p.email) = lower(p_email))
    order by (p.id = p_profile_id) desc
    limit 1
  ),
  acts as (
    select ns.created_at as at,
           coalesce(nullif(trim(concat_ws(' ', gp.first_name, gp.last_name)), ''), gp.x_handle, gp.slug) as guest_name,
           pod.name as podcast_name
    from nomination_signatures ns
    join profiles gp on gp.id = ns.nominee_profile_id
    join podcasts pod on pod.id = ns.podcast_id
    where ns.signer_id = (select id from prof) or lower(ns.email) = lower(p_email)
    union all
    select nb.paid_at,
           coalesce(nullif(trim(concat_ws(' ', gp.first_name, gp.last_name)), ''), gp.x_handle, gp.slug),
           pod.name
    from nomination_boosts nb
    join profiles gp on gp.id = nb.nominee_profile_id
    join podcasts pod on pod.id = nb.podcast_id
    where nb.status = 'paid' and (nb.profile_id = (select id from prof) or lower(nb.email) = lower(p_email))
    union all
    select s.created_at,
           coalesce(nullif(trim(concat_ws(' ', gp.first_name, gp.last_name)), ''), gp.x_handle, gp.slug),
           pod.name
    from nomination_shares s
    join profiles gp on gp.id = s.nominee_profile_id
    join podcasts pod on pod.id = s.podcast_id
    where s.sharer_id = (select id from prof) or lower(s.sharer_email) = lower(p_email)
  )
  select
    (select first_name from prof),
    (select last_name from prof),
    (select composed_display_name from prof),
    (select id::text from prof),
    (select count(*)::int from nomination_signatures ns
       where ns.signer_id = (select id from prof) or lower(ns.email) = lower(p_email)),
    (select count(*)::int from nomination_boosts nb
       where nb.status = 'paid' and (nb.profile_id = (select id from prof) or lower(nb.email) = lower(p_email))),
    (select count(*)::int from nomination_signatures ns
       where (ns.signer_id = (select id from prof) or lower(ns.email) = lower(p_email))
         and coalesce(trim(ns.comment), '') <> ''),
    -- counts share ACTIONS (one row per campaign+platform), not distinct campaigns shared
    (select count(*)::int from nomination_shares s
       where s.sharer_id = (select id from prof) or lower(s.sharer_email) = lower(p_email)),
    (select count(*)::int from topics t where t.creator_id = (select id from prof) and t.type = 'question'),
    (select count(*)::int from topics t where t.creator_id = (select id from prof) and t.type = 'statement'),
    (select concat_ws(' on ', a.guest_name, a.podcast_name) from acts a order by a.at asc  nulls last limit 1),
    (select concat_ws(' on ', a.guest_name, a.podcast_name) from acts a order by a.at desc nulls last limit 1),
    (select a.guest_name   from acts a order by a.at desc nulls last limit 1),
    (select a.podcast_name from acts a order by a.at desc nulls last limit 1),
    (select to_char(a.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') from acts a order by a.at desc nulls last limit 1);
$$;

revoke all on function public.build_supporter_resend_contact_properties(text, uuid) from public, anon, authenticated;
grant execute on function public.build_supporter_resend_contact_properties(text, uuid) to service_role;
