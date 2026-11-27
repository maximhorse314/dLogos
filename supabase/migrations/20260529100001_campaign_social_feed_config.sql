-- Campaign Social Feed: per-campaign milestone settings.
-- Absence of a row ⇒ defaults (first milestone at 200, then every +100).
-- Service-role only, same as campaign_social_moments.

create table if not exists public.campaign_social_feed_config (
  id                 uuid primary key default gen_random_uuid(),
  podcast_id         uuid not null references public.podcasts(id) on delete cascade,
  x_handle           text not null,
  milestone_start    int not null default 200,
  milestone_interval int not null default 100,
  created_by         uuid references public.profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint campaign_social_feed_config_start_check    check (milestone_start >= 1),
  constraint campaign_social_feed_config_interval_check check (milestone_interval >= 1),
  constraint campaign_social_feed_config_key_unique      unique (podcast_id, x_handle)
);

create or replace function public.campaign_social_feed_config_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists campaign_social_feed_config_set_updated_at on public.campaign_social_feed_config;
create trigger campaign_social_feed_config_set_updated_at
  before update on public.campaign_social_feed_config
  for each row execute function public.campaign_social_feed_config_set_updated_at();

alter table public.campaign_social_feed_config enable row level security;
grant select, insert, update, delete on table public.campaign_social_feed_config to service_role;
