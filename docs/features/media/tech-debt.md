# Media: tech debt

## [S2][gap] Transcription waits for the staging bucket (2026-10-16)

What: `services/media` `transcribeVoice` uploads the audio take to `uploads-pending`, which does not exist
until the engineer's Storage migration ([uploads](../uploads/architecture.md) §4, its 25 MB limit and audio
MIME types included). Until then every transcription answers `uploads_unavailable` and the fan types their
words. A real 5-minute take on Cloudflare's `@cf/openai/whisper` is also still to be measured (it documents
no size cap). Fix: migration `20261020110000_storage_uploads_config.sql` (PR into `develop`, 2026-10-16);
once it applies, one walk on testnet. Files: `services/uploads/policies.ts`.

## [S3][gap] Moment and nomination-media notifications dropped, nothing replaces them (2026-10-30)

What: `20261030100100` dropped the Slack-on-submit and email-on-approval triggers on `podcast_moments`,
`kol_moments` and `podcast_nomination_media` (`nomination_media_notification_hook`, also dropped from
`podcast_embedded_media` in case it moved with the rename). Their edge functions now refuse unsigned calls.
Nothing writes the moments tables today. Fix: if moments or media moderation come back, send the
notification from the owning service as an ops-runner effect, never a trigger
([supabase/functions/README.md](../../../supabase/functions/README.md)). Files: `supabase/functions/{podcast,kol}-moments-*`, `supabase/functions/nomination-media-*`.

## [S3][cleanup] `podcast_nomination_media` is deprecated; two /admin routes still query it (2026-10-30)

What: `20251217180633` renamed the table to `podcast_embedded_media`, so the /admin routes that still read
and update `podcast_nomination_media` fail: `legacy/to-port/api/v2/admin/nominations/media/pending.ts` and
`legacy/to-port/api/v2/podcasts/[id]/nominations/[xHandle]/media/[mediaId]/moderate.ts` (served through
their `pages/api` stubs). Fix: drop both routes and stubs when /admin is ported, or point them at
`podcast_embedded_media`.

## [S3][gap] Abandoned takes are never cleaned up (2026-10-16)

What: a take whose upload never arrived stays a `pending` `nomination_videos` row forever (Mux marks the
upload `timed_out` after 900 s). Fix: the daily job that sweeps staging (uploads §4 step 6) also deletes
`pending` rows older than a day with no asset. Files: `services/media/videos.ts`.

## [S3][gap] Video moderation has a service, no screen (2026-10-16)

What: `featureVideo` / `moderateVideo` exist (admin actor), but the hub has no Featured Videos tool; the
retired routes' only caller was `/admin`'s `NominationsAdminSection` (to port). Fix: a hub tool over them
(Admin Hub, the lead's review). Files: `services/media/videos.ts`.

## [S3][cleanup] A take needs the nominee's X handle (2026-10-16)

What: `nomination_videos.x_handle` is `NOT NULL` (legacy, trigger-synced), so an X-less nominee cannot hold
a take (`invalid_input`, before Mux is called). Fix: a migration making it nullable, with the people-identity
schema PR. Files: `services/media/videos.ts`.

## [S4][cleanup] The voices loader still takes a handle it never reads (2026-10-16)

What: `app/_shared/sections/voices/load.ts` keys a person by `profileId` only; its `xHandle` argument
(and `VoicesSubject.xHandle`, `@deprecated`) stays in the cache key until the podcast, nomination and
profile pages stop passing it. Fix: drop it from the three callers and the type. Files:
`app/_shared/sections/voices/{load,types}.ts`.
