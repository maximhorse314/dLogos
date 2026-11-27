# Media Shaper: Video/Audio Testimonials

Users can record video or audio messages when nominating podcast guests. Recordings are transcribed via Cloudflare Workers AI Whisper and the transcript pre-fills the "Why would this be great?" text field. Recordings upload to MUX for processing and playback.

## Architecture

```
Browser Recording (MediaRecorder API)
    ↓
useMediaRecorder hook (video/webm or audio/webm)
    ↓
┌─────────────────────────────────────────────┐
│  Two parallel paths after "Add my voice":   │
│                                             │
│  1. Transcription:                          │
│     Blob → /api/v2/transcribe               │
│          → CF Workers AI Whisper            │
│          → transcript text fills textarea   │
│                                             │
│  2. Upload (after vote/signature created):  │
│     POST /api/v2/podcasts/{id}/nominations/ │
│       {xHandle}/videos/upload               │
│          → MUX upload URL                   │
│     Blob → MUX via UpChunk (chunked)        │
│          → MUX webhook → nomination_videos  │
└─────────────────────────────────────────────┘
```

## Key Files

### Hooks

| File | Purpose |
|------|---------|
| `hooks/useMediaRecorder.ts` | Browser MediaRecorder for video/audio. Supports mode switching, 5-min max, Safari fallback (audio/mp4). Returns blob + URL. |
| `hooks/useWhisperTranscription.ts` | Sends blob to `/api/v2/transcribe`, returns transcript text. |
| `hooks/useNominationVideoUpload.ts` | MUX upload for nominations via UpChunk + SWR polling for processing status. |
| `hooks/useNominationVideos.ts` | Fetches approved videos for a nomination. Exposes `media_type`, `approvedVideos`, moderation helpers. |

### API Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/v2/transcribe` | POST | Accepts multipart audio file, sends to CF Workers AI `@cf/openai/whisper`, returns `{ text, word_count }` |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/videos/upload` | POST | Creates MUX upload + `nomination_videos` row. Accepts `{ signature_id, media_type }` |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/videos` | GET | Lists approved videos with `media_type`, pagination, featured filter |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/videos/[videoId]/status` | GET | Polls MUX processing status |
| `/api/v2/mux/webhook` | POST | MUX webhook — updates both `campaign_videos` and `nomination_videos` tables |

### UI Components

| File | Purpose |
|------|---------|
| `components/podcast/v2/RecordingControls.tsx` | Inline recording UI (idle → recording → preview → transcribing → done). Used on nominate page and GuestSuggestionModalV2. |
| `components/podcast/v2/TestimonialCard.tsx` | Reusable card — full mode (thumbnail grid) + compact mode (activity row). Video shows MUX thumbnail, audio shows teal mic card. |
| `components/podcast/v2/TestimonialPlaybackDialog.tsx` | Modal playback — MuxPlayer for video, `<audio>` for audio. Shows voter info + comment. |
| `components/podcast/v2/NominationSupportersSection.tsx` | Supporters section with tabs: Featured, All Voters, Comments, Media. Media tab shows TestimonialCard grid. |

### Pages Using Recording

| Page | How |
|------|-----|
| `/podcasts/nominate` | RecordingControls above "Why would this be great?" textarea. Upload fires after vote in `handleNominationSuccess`. |
| `GuestSuggestionModalV2` | RecordingControls above textarea. Upload fires after signature creation in `submitNomination`. |

### Pages Displaying Testimonials

| Page | How |
|------|-----|
| `/podcasts/[slug]/guests/[xHandle]/` | NominationSupportersSection with Media tab. Fetches via `useNominationVideos`. |
| `/podcasts/[slug]/` (activity feed) | PodcastActivityFeedV2 renders `video_testimonial` entries with teal Video icon. |
| KOL/Fan profiles | Activity feed includes `video_testimonial` type from unified activity API. |

## Database

### `nomination_videos` table

```sql
id              UUID PRIMARY KEY
podcast_id      UUID NOT NULL → podcasts(id)
x_handle        TEXT NOT NULL
signature_id    UUID → nomination_signatures(id)
media_type      TEXT DEFAULT 'video'  -- 'video' | 'audio'
mux_upload_id   TEXT
mux_playback_id TEXT
mux_asset_id    TEXT
duration_seconds INTEGER
status          VARCHAR(50) DEFAULT 'pending'  -- pending | uploading | processing | ready | error
moderation_status VARCHAR(50) DEFAULT 'pending'  -- pending | approved | rejected
is_featured     BOOLEAN DEFAULT false
created_at      TIMESTAMPTZ
updated_at      TIMESTAMPTZ
```

### Privacy Rules

- Media inherits `is_public` from parent `nomination_signature`
- Only `status = 'ready'` AND `moderation_status = 'approved'` shown publicly
- Users see their own media regardless of moderation status
- Admins (`isDLogosEmail`) see all media

## Activity Type: `video_testimonial`

Added to the activity contract across:
- `hooks/usePodcastActivity.ts` — ActivityType union
- `pages/api/v2/podcasts/[id]/activity.ts` — queries `nomination_videos` into activity feed
- `pages/api/v2/profiles/[username]/activity.ts` — handles type in switch (graceful fallback for unknown types)
- `constants.ts` — `USER_ACTIVITY_TYPE_VIDEO_TESTIMONIAL`
- `interfaces/petition.ts` — `VideoTestimonialActivity` interface in UserActivity union
- All UI activity configs (PodcastActivityFeedV2, DwarkeshActivity) include render config

## Environment Variables

```
CF_ACCOUNT_ID=<cloudflare account id>
CF_API_TOKEN=<cloudflare workers AI token>
MUX_TOKEN_ID=<mux token>
MUX_TOKEN_SECRET=<mux secret>
```

Both CF vars needed in `.env.local` and Vercel (production + preview).

## Transcription

- Model: `@cf/openai/whisper` (base model — the `whisper-large-v3-turbo` model has a broken binary input API)
- Input: raw audio/video binary as `application/octet-stream`
- Accepts: webm, mp4, wav, mp3
- Max file size: 100MB (configured in formidable)
- Rate limited: 5 requests per 60 seconds

## Recording Flow (User Perspective)

1. User clicks "Record video" or "Record audio" on nominate page
2. Browser requests camera/mic permission
3. User records (max 5 minutes), clicks stop
4. Preview screen: user reviews recording, clicks "Add my voice"
5. Recording sent to `/api/v2/transcribe` → transcript fills textarea
6. "Audio/Video attached" chip shown above textarea
7. User optionally edits transcript, clicks "Cast Your Vote"
8. Vote/signature created → recording uploads to MUX in background
9. Toast: "Your recording is uploading..."
10. MUX processes → webhook updates `nomination_videos` → appears in Media tab after admin approval

## Auth Flow Resilience

Recording blob persists across auth redirects via module-level storage in `nominate.tsx`:
- `_persistedRecordingBlob` and `_persistedRecordingMediaType` survive component remounts
- `RecordingControls` accepts `initialMediaType` prop to restore "done" state after auth
