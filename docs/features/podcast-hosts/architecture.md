# Podcast hosts

**Status: Active** (BLD-2543, 2026-10-07). Who hosts a show, as links between podcasts and
dLogos profiles.

## Design pillars

- **A host is a profile.** `podcast_hosts(podcast_id, profile_id, position)` links a show to
  `profiles` rows (reserved or user). A host needs no X account and no email; a show can have
  many hosts and a person can host many shows. `position` 0 is the primary host.
- **One source.** It replaces `podcasts.host_x_handle`, `page_config.additional_hosts` and
  `profiles.host_podcast_id` (expand/contract: the app no longer reads or writes them; the
  columns are dropped by a follow-up migration, [tech-debt](../../tech-debt.md)).
- **`podcasts.host` is derived.** Search, spin, similar-pods, the sidebar and ~10 podcast RPCs
  read the host *name*, so it stays, rewritten by `tg_podcast_hosts_sync_host` from the linked
  hosts' names on every `podcast_hosts` change. A show with no links keeps its feed/legacy text.
  Nothing else writes it (the PATCH route and the write policy reject it).

## Core components

| Piece | Files |
|---|---|
| Table, backfill, trigger, SQL readers | `supabase/migrations/20261007100000_podcast_hosts.sql` (seeding status/overview `f_hosts`, `get_nomination_page_core.host_profiles`) |
| Read shape (`PodcastHost`) + embed fragment | `interfaces/podcast.ts`, `lib/podcast/hosts.ts` (`PODCAST_HOSTS_EMBED`, `toPodcastHosts`) |
| Podcast reads | `app/(app)/podcasts/[slug]/_lib/loaders.ts` (gate), `services/podcasts` (bundle, Drizzle) |
| Admin: Manage "Podcast Hosts" | `components/admin/sections/registry/podcast/hostsSection.ts`, `components/admin/ui/shared/PodcastHostsReview.tsx` (host cards: search / manual), `hooks/queries/useSpeakerSearch.ts`, `legacy/pages-router/api/v2/admin/hub/host-profile.ts`, `SEED_SECTIONS.podcast_hosts` (`constants/seedSectionRegistry.ts`), `WRITE_TABLE_POLICY.podcast_hosts` (`ops-runner/src/services/writes/policy.ts`), `schemas/admin-ops/podcastHosts.ts` |
| Admin: speaker "Hosted podcasts" | `components/admin/SetHostsPodcastModal.tsx` → `PATCH /api/v2/admin/speakers/[xHandle]/hosts-podcast` → `services/podcastHosts.setHostedPodcasts` |
| Speaker reads | `services/podcasts` `listHostedPodcasts` (App speaker loader, `services/profiles` `getPerson`) |
| Rendering | podcast hero "Hosted by" (`app/(app)/podcasts/[slug]/_components/hero/HeroSection.tsx`), nomination hero avatar stack, speaker hero "Hosts …" |

**Adding a host.** "Add host" appends an unlinked card that opens on a speaker search —
the Cmd+K overlay's request (`GET /api/v2/profiles/search`, Elasticsearch with a database
fallback; `x_handle` for "@…", which fetches an unknown handle from X as the overlay does),
via `useSpeakerSearch`. Every hit with a profile id is listed (a hit with no slug only loses
its subtitle). "Search the web" runs the shared pipeline (`WebPeopleResults`, surface
`admin_hosts` → the `mintWebPersonAction` Server Action, `webPeopleSearch.mintPersonFromPick`), which creates a reserved `kol` speaker
profile, indexed in ES, the moment a result is picked. "Add manually" turns the card into
Name / X handle / Photo fields; "Create speaker" (`createHostProfileAction` →
`services/podcastHosts.createHostProfile`, hub-gated) creates that profile — or links the
existing one for a known handle — and links the card. An untouched card is dropped on save; a
half-filled manual one blocks it. Added cards are "New (unsaved)", never `_tempId` (the
AI-draft marker). The Manage save writes deletes → reorders → inserts in one ops-runner job.

**AI seeding covers socials only.** `host_and_socials` keeps its id/prompt key (they key the
prompt row, campaign auto-seed and its missing-section check) but is labelled "Podcast Socials"
and writes `social_links` only; a generation's `hosts` are dropped. "Podcast Hosts" has no `ai`
slot, so the Seed flow doesn't list it.

```mermaid
flowchart LR
  subgraph Admin
    M["Manage: Podcast Hosts<br/>(search dLogos / web)"] -->|submitManageSaveAction| OR[ops-runner admin-write]
    S["Speaker: Hosted podcasts"] -->|PATCH hosts-podcast| SVC[services/podcastHosts]
  end
  OR --> PH[(podcast_hosts)]
  SVC --> PH
  PH -->|trigger| PN["podcasts.host<br/>(derived names)"]
  PH --> PR[(profiles)]
  PH -->|embedded read| HERO["Podcast hero 'Hosted by'"]
  PH -->|get_nomination_page_core| NOM["Nomination hero avatars"]
  PH -->|listHostedPodcasts| SPK["Speaker hero 'Hosts …'"]
  PN --> LEG["search / spin / similar pods / RPCs"]
```

## Trade-offs

- **Derived `podcasts.host` vs. dropping it.** Keeping a trigger-maintained string spared
  rewriting every name reader (incl. SQL functions and the ES index); the cost is a second
  representation, and it is not refreshed when a host *profile* is renamed (only on link
  changes).
- **Backfill matches by handle/slug only.** A legacy host with no matching profile is not
  linked; its name stays in `podcasts.host` (shown unlinked) until an admin links them.
- **Speaker-side adds append.** Adding a show from the speaker modal makes the person that
  show's last host — it never displaces a primary set on the podcast side.

## Feedback & improvements

- Drop the legacy columns once deployed, and the leftovers listed in
  [tech-debt.md](../../tech-debt.md) ("Podcast hosts: legacy columns and leftovers").
- `get_podcast_page_bundle` (gate fallback) lacks `hosts` — page-rpc-redesign §7.
