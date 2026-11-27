# Uploads: direct to Storage, through services and Server Actions

Status: built for feedback attachments, transcription audio and Admin Hub images (services sweep,
2026-10-16). **Fails closed until the `uploads-pending` bucket exists**: created by migration
`20261020110000_storage_uploads_config.sql` (§4), applied by the normal deploy (`develop` → staging,
`main` → production). Avatars still upload from the browser (§4, "Still owed"); the Mux mint is the
media service's ([media](../media/architecture.md)).

No upload passes through our functions. A guarded Server Action asks `services/uploads` to mint a
short-lived signed upload URL, the browser PUTs the bytes straight to Supabase Storage, and a second
action asks the feature's service to check and keep what arrived. Vercel caps a function's request
body at 4.5 MB, so multipart through a route or an action cannot scale.

## 1. Design pillars

1. **One private staging bucket** (`uploads-pending`). Unchecked bytes are never served from our
   storage; every orphan lives in one place; confirming is a cross-bucket `move`.
2. **One registry** (`services/uploads/policies.ts` `UPLOAD_POLICIES`: folder, destination bucket,
   `maxBytes`, `maxFiles`, sniffable types). A new upload is an entry plus its feature's two functions.
3. **Types from the bytes, never the claim.** A 16-byte Range read is matched against magic numbers
   (`sniff.ts`); the stored Content-Type must equal it. SVG is never accepted.
4. **Owner-scoped staging paths** `<folder>/<YYYY-MM-DD>/<owner>.<uuid>.<ext>` (owner = profile id or
   `anon`); confirm refuses a path this owner did not mint. Public paths drop the owner.
5. **Fail closed.** Demo mode and a missing staging bucket answer `uploads_unavailable` (503) with a
   surface message; nothing reaches real Storage from demo mode.

## 2. Core components

| Piece | File | Role |
|---|---|---|
| Core | `services/uploads/uploads.ts` | `mintUploads(policy, { owner, files })`, `confirmUploads(policy, { owner, paths })`, `sweepStagedUploads()` |
| Storage door | `services/uploads/storage.ts` | the only Storage access (service role); demo-mode and missing-bucket guards |
| Registry | `services/uploads/policies.ts` | `UPLOAD_STAGING_BUCKET`, `STAGING_TTL_DAYS`, `UPLOAD_POLICIES` |
| Sniffing | `services/uploads/sniff.ts` | magic numbers for png, jpeg, gif, webp, pdf, and audio (webm, ogg, mp4, wav, mpeg) |
| Used once | `services/uploads/uploads.ts` `takeUpload(policy, { owner, path }, consume)` | the confirm's checks, the bytes read once, the object deleted either way (policy `transcriptionAudio`: 25 MB, 1 file, no destination bucket: `KeptUploadPolicy` has one) |
| Transcription | `services/media/transcribe.ts`, `app/_shared/media/actions.ts` | `prepareTranscriptionAction` (5/min, 30/day per IP), `transcribeVoiceAction`; browser `app/_shared/media/transcribe.ts` (an audio-only `MediaRecorder` take beside the video) |
| Feature variant | `services/feedback/writes.ts` | `prepareFeedbackUploads`, `submitFeedback` (confirm, then the row) |
| Actions | `app/(app)/_components/shell/islands/shellActions.ts` | `prepareFeedbackAttachments` (5/min, 20/day per IP), `sendFeedback` (5/min) |
| Browser PUT | `app/_shared/lib/putSignedUpload.ts` | XHR PUT with upload progress |
| Codes | `lib/errors/registry.ts` | `upload_missing` 409, `uploads_unavailable` 503 (+ `payload_too_large`, `unsupported_type`) |

```mermaid
sequenceDiagram
  participant B as Browser (FeedbackDialog)
  participant A as Server Action (guard)
  participant S as services/uploads + services/feedback
  participant P as Storage: uploads-pending (private)
  participant D as Storage: feedback-attachments
  B->>A: prepareFeedbackAttachments({ files: [{size, type}] })
  A->>S: mintUploads(feedbackAttachment, owner)
  S->>P: createSignedUploadUrl (2 h, fixed by Supabase)
  S-->>B: [{ path, signedUrl }]  (or uploads_unavailable: fail closed)
  B->>P: PUT bytes (XHR, progress)
  B->>A: sendFeedback({ comment, attachments: [path] })
  A->>S: submitFeedback: stat + 16-byte sniff per file
  S->>D: move each checked file
  S->>S: feedbacks row (Drizzle)
  A-->>B: envelope; effects: Slack + feedback_v1:submitted (after())
```

## 3. Trade-offs, strengths, weaknesses

- **Strength:** no bytes in our functions; refused files are deleted with their batch; the row is
  written only after every file is checked and moved.
- **Trade-off:** one extra round trip (mint) before the upload. A signed URL accepts up to the staging
  bucket's `file_size_limit` (shared by all policies); the per-policy limit applies on confirm.
- **Weakness:** quotas are per instance (the in-memory limit store). A moved file whose row insert
  then fails sits unreferenced in the destination (logged by `callService`).
- **Feedback types narrowed** to images and PDF (doc, docx and txt cannot be sniffed). Attachments
  stay public (unguessable paths, no listing) so Slack can show images inline.

## 4. Storage configuration (`supabase/migrations/20261020110000_storage_uploads_config.sql`)

One idempotent migration (buckets upserted, policies dropped `IF EXISTS`). Bucket limits mirror
`UPLOAD_POLICIES`; change both together.

| Bucket | Public | `file_size_limit` | `allowed_mime_types` | Policies |
|---|---|---|---|---|
| `uploads-pending` (new) | no | 25 MB (largest policy) | png, jpeg, gif, webp, pdf, audio webm/ogg/mp4/wav/mpeg (`SniffedMime`) | none: only the service role touches it; a signed-URL upload needs no policy |
| `feedback-attachments` | yes | 10 MB | png, jpeg, gif, webp, pdf | the open INSERT and the listing SELECT (`20250925204306`) dropped; public URLs still serve |
| `avatars` | yes | 5 MB | png, jpeg, gif, webp | unchanged (see "Still owed") |

Every path, and what lets it through after the migration:

| Path | Who calls Storage | Allowed by |
|---|---|---|
| Mint (`signStagedUpload`: `createSignedUploadUrl`) | service role | service role bypasses RLS |
| Browser PUT to the signed URL (`putSignedUpload`) | the signed token | the token (no RLS); the bucket's size and MIME limits apply |
| Confirm (`statStaged` `exists`/`info`, `readStagedHead` signed read, `promoteStaged` `move` to the destination bucket) | service role | service role |
| Transcription (`takeUpload`: stat, sniff, `download`, `remove`) | service role | service role |
| Sweep (`listStaged`, `removeStaged`) | service role | service role |
| Feedback attachment public URL (Slack, the row) | anyone | public bucket (`/object/public/…` needs no policy) |
| Admin Hub image into `seo-images` | service role (`move`) | service role; bucket unchanged |
| Avatar upload (`lib/storage/avatarUpload.ts`: profile edit, onboarding, vote-form photo, X sign-in / link callbacks) | the browser's own client (anon or authenticated) | "Avatar insert/update policy" (kept); the X callbacks' `list` needs "Avatar select policy" (kept) |

Order: on staging the feedback flow already uses signed URLs, so dropping the open policies breaks
nothing. On production the migration and the code ship in the same `develop` → `main` merge; the
Supabase workflow usually finishes before Vercel promotes the build, so for those minutes the old
route's anon-key attachment upload is refused and the feedback is saved without its file (the old route
logs and carries on). Text-only feedback is unaffected.

**Engineer steps (not SQL):**

1. **Project upload limit** ≥ 25 MB on every project (dashboard: Storage → Settings, or the Management
   API `PATCH /v1/projects/{ref}/config/storage` `fileSizeLimit`). Default 50 MB; local
   `supabase/config.toml` has 50 MiB. A bucket limit above the project limit is capped by it.
2. **A daily scheduler** for `sweepStagedUploads` (ops-runner job recommended, or a Vercel cron).

**Still owed:** the `avatars` INSERT/UPDATE/DELETE policies (`20250601000027`, open to every role)
drop only after avatar uploads move to signed URLs (an `avatar` policy here plus a server-side copy of
the X avatar); dropping them now would break every avatar upload. Tracked in
[tech-debt.md](../../tech-debt.md) (S1, storage policies).

## 5. Feedback & improvements

- Open storage policies: [tech-debt.md](../../tech-debt.md) (S1, storage policies). Transcription and the
  Mux mint (the S2 upload limits, resolved in the sweep): [media](../media/architecture.md) and its debt.
- Design and the per-upload table (transcription, video, Admin Hub, avatars): the uploads design
  that preceded this doc; each package adds its policy and updates §2.
