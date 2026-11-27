-- Admin share card templates.
-- See docs/superpowers/specs/2026-05-21-admin-share-cards-design.md
--
-- Storage:
--   * Bindings are an open-set jsonb array of { token, label, type, default, source, required, maxLength }.
--   * Soft-delete via archived_at (null = active). Hard DELETE requires archived first.
--   * is_public defaults false; flipping promotes a template to the public read API.
--
-- RLS:
--   * Anon / authenticated roles may SELECT only public + non-archived rows.
--   * Writes go through service-role admin endpoints (RLS bypassed).
--   * Admin reads (including archived) also use the service-role client.

create table public.share_card_templates (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  description     text,
  html            text not null,
  bindings        jsonb not null default '[]'::jsonb,
  thumbnail_path  text,
  needs_podcast   boolean not null default true,
  needs_guest     boolean not null default true,
  is_public       boolean not null default false,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  archived_at     timestamptz
);

create index share_card_templates_active_idx
  on public.share_card_templates(updated_at desc)
  where archived_at is null;

create index share_card_templates_public_idx
  on public.share_card_templates(id)
  where is_public = true and archived_at is null;

-- updated_at maintenance
create or replace function public.share_card_templates_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger share_card_templates_set_updated_at
  before update on public.share_card_templates
  for each row execute function public.share_card_templates_set_updated_at();

-- RLS
alter table public.share_card_templates enable row level security;

create policy "share_card_templates_public_select"
  on public.share_card_templates
  for select
  to anon, authenticated
  using (is_public = true and archived_at is null);

-- No INSERT/UPDATE/DELETE policies — service-role bypasses RLS for writes.

-- Table-level GRANTs (required in addition to RLS — without these, the
-- role can't even attempt the select). Mirrors the pattern in
-- supabase/migrations/20260407000002_split_podcast_pledges.sql:219.
grant select on table public.share_card_templates to anon, authenticated;
grant select, insert, update, delete on table public.share_card_templates to service_role;
