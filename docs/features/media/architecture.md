# Media: architecture

A fan's recorded take on their vote (video or voice, played back from Mux), the words of a recording
for the comment box, and embedded media (clips, posts and links a page shows). Everything goes through
`services/media` (architecture revision sweep P2, 2026-10-16). Rules: [services.md](../../playbooks/services.md) §0,
[actions.md](../../playbooks/actions.md) §2; uploads: [uploads](../uploads/architecture.md).

## Design pillars

- **No bytes through our functions.** A take goes from the browser straight to Mux on a direct-upload
  URL (UpChunk); a transcription take goes straight to the private staging bucket on a signed URL.
  The only bytes a function reads are the transcription audio (about 2 MB for five minutes), once,
  then deleted.
- **Recording needs no sign-in; adding it to a vote does.** A signed-out fan can record; "Add your
  voice" asks them to sign in (the comment step's `askToSignIn`). The Mux upload is minted only for the
  identity cookie's viewer (`guard` `auth: "viewer"`), on a signature that is theirs (by profile, or by
  the address they signed with), else `vote_not_yours`.
- **Limits Mux does not have, enforced by us.** At most `DAILY_TAKES` (10) takes a viewer starts a day
  (`media_quota`); an upload URL lives 900 s; one origin (`SITE_URL`, was `*`); 1080p, baseline encoding;
  test assets off production (`MUX_TEST_UPLOADS=1`). Mux has no byte or duration cap on a direct upload,
  so the ready event checks the duration: a take over `MAX_MEDIA_SECONDS` (330; the recorders stop at
  300) is rejected (`status: error`, `moderation_status: rejected`) and its asset deleted.
- **Fail closed.** No Mux credentials or demo mode: `media_unavailable`. Transcription without the
  Cloudflare keys or in demo mode: `media_unavailable`; while the staging bucket does not exist (the
  engineer's Storage migration): `uploads_unavailable`, and the comment box stays typeable.
- **One embedded-media insert.** `insertEmbeddedMedia` is the core (placement, status, attribution, the
  bottom of every list it shows on); `submitEmbeddedMedia` (a fan's highlight: approved, credited to
  them, the speaker an existing profile by slug) and `addEmbeddedMediaAsAdmin` are its variants. A
  person is keyed by `nominee_profile_id` (X-less speakers work); `x_handle` is left to the sync trigger.

## Core components

| Piece | Files |
|---|---|
| Takes | `services/media/videos.ts`: `createMediaUpload`, `confirmMediaUpload`, `getMediaStatus`, `applyMuxEvent`, `featureVideo`, `moderateVideo` (admin) |
| Mux door | `services/media/mux.ts`: `getMux` (lazy SDK, fail-closed), `verifyMuxSignature`, `uploadSettings`, `MAX_MEDIA_SECONDS` |
| Embedded media | `services/media/embedded.ts`: `listEmbeddedMedia`, `insertEmbeddedMedia`, `submitEmbeddedMedia`, `addEmbeddedMediaAsAdmin` |
| Transcription | `services/media/transcribe.ts`: `prepareTranscription`, `transcribeVoice` (over `services/uploads` `mintUploads` / `takeUpload`, policy `transcriptionAudio`) |
| Actions | `app/_shared/media/actions.ts`: `createMediaUploadAction`, `confirmMediaUploadAction` (captures `nomination_video_v1:uploaded`), `prepareTranscriptionAction`, `transcribeVoiceAction`; `app/_shared/islands/dialogs/dialogActions.ts` `submitHighlight`; Admin Hub `app/_shared/admin/mediaActions.ts` `hubEmbeddedMediaAction` |
| Browser | `lib/nominate/voiceUpload.ts` (mint, UpChunk, confirm, poll), `app/_shared/media/transcribe.ts` (`useAudioTake`, `transcribeRecording`, `useTranscription`) |
| Kept routes | `app/api/v2/mux/webhook/route.ts` (signed; `MUX_WEBHOOK_SECRET` fail-closed), `app/api/v2/podcasts/[id]/nominations/[xHandle]/videos/[videoId]/status/route.ts` (the uploader's GET poll) |
| Pages' reads | `app/_shared/sections/voices/load.ts` (`listEmbeddedMedia`); the Featured Videos rows stay in the nomination bundle (`services/nominations/sections.ts`) |

```mermaid
sequenceDiagram
  participant B as Browser (comment step / Spin)
  participant A as Server Actions
  participant S as services/media
  participant M as Mux
  participant W as /api/v2/mux/webhook
  B->>B: record (no sign-in needed) + an audio-only take beside it
  B->>A: prepareTranscriptionAction → PUT audio to staging → transcribeVoiceAction
  A->>S: transcribeVoice: check bytes, Whisper, delete
  B->>A: createMediaUploadAction (signed in; their own vote)
  A->>S: createMediaUpload: ownership, quota, Mux upload, nomination_videos row
  B->>M: UpChunk the take
  B->>A: confirmMediaUploadAction (captured)
  M->>W: video.upload.asset_created / video.asset.ready (signed)
  W->>S: applyMuxEvent (duration over the cap: rejected, asset deleted)
  B->>S: GET status poll (reads Mux where the webhook cannot reach)
```

## Trade-offs, strengths, weaknesses

- **Strength:** the anonymous Mux mint and the 4.5 MB transcription failure (an over-14-second take's
  words never arrived) are gone; every write is the viewer's own, counted and capped.
- **Trade-off:** a second `MediaRecorder` records the audio take; a browser that cannot record audio
  alone gets no transcript (the video still uploads).
- **Weakness:** the daily quota counts `nomination_videos` rows, so it is exact across instances, but
  the per-minute limits are per instance (the in-memory limit store). The Featured Videos read no longer
  self-heals pending rows from Mux (the retired list route did): the webhook is the path, and the
  uploader's poll heals their own take.

## Feedback & improvements

[tech-debt.md](tech-debt.md); the Storage migration: [uploads](../uploads/architecture.md) §4.
