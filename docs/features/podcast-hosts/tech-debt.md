# Tech debt: podcast-hosts

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S3][cleanup] Podcast hosts: legacy columns and leftovers (2026-10-07)

BLD-2543 moved hosts to `podcast_hosts` ([podcast-hosts.md](architecture.md)).
Expand/contract — still owed:

- **Drop the legacy columns** once `20261007100000` and the app are deployed:
  `podcasts.host_x_handle`, `profiles.host_podcast_id` (+ its index), and strip
  `page_config.additional_hosts` from stored rows. Before dropping, list shows whose legacy
  handles linked nothing (they show their `podcasts.host` text unlinked until an admin links
  them): `select id, slug, host_x_handle, page_config->'additional_hosts' from podcasts p where
  (host_x_handle is not null or page_config ? 'additional_hosts') and not exists (select 1 from
  podcast_hosts h where h.podcast_id = p.id)`. Old RPCs that still return `host_x_handle`
  (`get_enriched_podcast_data`, `get_podcast_page_bundle`'s podcast row) must be recreated
  without it in the same migration.
- **`podcasts.host` goes stale on a host profile rename** — the trigger fires on link changes
  only. Fix: also fire on `profiles` name updates for profiles that host something.
- **The `podcast.host_and_socials` prompt still asks for hosts** (ignored on save). Trim the
  active `ai_prompts` row in the admin prompt editor; renaming the section/prompt key to
  `socials` needs a migration (prompt row, campaign check) — left as is, like `categories`.
- **Dead after the move:** `hooks/useHostProfiles.ts` (only the retired nomination page),
  `utils/hostHandle.ts` (only its test), `AdminEditButton`'s `onManageHostsOpen` prop/menu item
  and podcast `host_x_handle` prop field, `components/nomination/HeroSection.tsx`'s
  `onAddHostsClick`, and `lib/share/pageShareLogic.ts`'s `dlogos.xyz` special case on
  `hostXHandle`. Delete with the retired `legacy/pages-router/pages/**` code.

---
