-- Campaign Social Feed: per-moment overlay + admin-added manual moments.
-- See docs/superpowers/specs/2026-05-29-campaign-social-feed-design.md
--
-- A "moment" is one shareable event for a nomination campaign, keyed by
-- (podcast_id, x_handle). Auto-events (milestones / comments / videos) are
-- computed on read by get_campaign_social_feed(); rows here are created LAZILY
-- only when an admin acts (draft / share / dismiss) or adds a manual moment.
--
-- moment_key is the stable identity that lets the overlay attach to an
-- auto-event: 'milestone:<n>', 'comment:<sigId>', 'video:<id>',
-- 'catalyst:<catalystId>', or 'manual:<uuid>' for admin-authored moments.
--
-- RLS: writes + admin reads go through the service-role client (RLS bypassed).
-- No anon/authenticated policies — nothing public reads this table.

create table if not exists public.campaign_social_moments (
  id               uuid primary key default gen_random_uuid(),
  podcast_id       uuid not null references public.podcasts(id) on delete cascade,
  x_handle         text not null,
  moment_key       text not null,
  moment_type      text not null,
  source           text not null default 'auto',
  status           text not null default 'new',
  payload          jsonb,
  draft_text       text,
  card_template_id uuid references public.share_card_templates(id) on delete set null,
  card_props       jsonb,
  shared_at        timestamptz,
  dismissed_at     timestamptz,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint campaign_social_moments_type_check
    check (moment_type in ('milestone','comment','video','catalyst','generic')),
  constraint campaign_social_moments_source_check
    check (source in ('auto','manual')),
  constraint campaign_social_moments_status_check
    check (status in ('new','drafted','shared','dismissed')),
  constraint campaign_social_moments_key_unique
    unique (podcast_id, x_handle, moment_key)
);

create index if not exists campaign_social_moments_campaign_idx
  on public.campaign_social_moments(podcast_id, x_handle);

create index if not exists campaign_social_moments_status_idx
  on public.campaign_social_moments(podcast_id, x_handle, status);

-- updated_at maintenance
create or replace function public.campaign_social_moments_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists campaign_social_moments_set_updated_at on public.campaign_social_moments;
create trigger campaign_social_moments_set_updated_at
  before update on public.campaign_social_moments
  for each row execute function public.campaign_social_moments_set_updated_at();

-- RLS
alter table public.campaign_social_moments enable row level security;
-- No anon/authenticated policies — service-role bypasses RLS for all access.
grant select, insert, update, delete on table public.campaign_social_moments to service_role;
