# Campaign System Implementation

This document provides a comprehensive reference for the grassroots activism campaign system implemented for dLogos. Use this document for context in future Claude Code sessions.

## Overview

The campaign system enables grassroots activism campaigns with:
- Public petition signing with **auto-authentication** (creates account on sign)
- Post-sign modal flow (Chip In → Voice → Spread)
- Video testimonial recording via browser MediaRecorder
- MUX video upload and playback
- Podcast nomination with search (3.9M podcasts via Elasticsearch)
- Speaker upvoting (admin-curated speakers)
- Social sharing with referral tracking
- Onboarding bypass for campaign signers

## URL Structure

- **Campaign Page**: `/campaigns/[slug]` (e.g., `/campaigns/justice-for-renee`)
- **API Endpoints**: `/api/v2/campaigns/[slug]/...`

## Database Schema

### Tables

**campaigns** (main campaign table)
```sql
- id: UUID (PK)
- slug: VARCHAR(255) UNIQUE -- URL-friendly identifier
- title: TEXT
- hook: TEXT -- Short compelling description
- description: TEXT -- Full description (HTML supported)
- gofundme_url: TEXT -- External donation link
- hero_image_url: TEXT
- hero_video_url: TEXT
- status: VARCHAR(50) ['active', 'paused', 'completed']
- metadata: JSONB -- Extra data like {urgent: true}
- media: JSONB -- Curated tweet URLs for embeds
- topics: TEXT[] -- For nomination pre-fill
- signature_goal: INTEGER DEFAULT 1000
- video_goal: INTEGER DEFAULT 10
- created_at, updated_at, deleted_at
```

**campaign_signatures** (petition signatures)
```sql
- id: UUID (PK)
- campaign_id: UUID (FK → campaigns)
- signer_id: UUID (FK → profiles, optional)
- first_name, last_name: VARCHAR(100)
- email: VARCHAR(255)
- display_name: VARCHAR(200) -- Public display name
- is_public: BOOLEAN DEFAULT true
- comment: TEXT -- Optional comment
- ip_hash: VARCHAR(64) -- For spam prevention
- invite_code: VARCHAR(10) UNIQUE -- For referral tracking
- referrer_code: VARCHAR(10) -- Who referred this signer
- created_at, updated_at
- UNIQUE (campaign_id, email)
```

**campaign_videos** (video testimonials)
```sql
- id: UUID (PK)
- campaign_id: UUID (FK → campaigns)
- signature_id: UUID (FK → campaign_signatures)
- mux_upload_id: VARCHAR(255)
- mux_asset_id: VARCHAR(255)
- mux_playback_id: VARCHAR(255)
- status: VARCHAR(50) ['pending', 'processing', 'ready', 'error']
- moderation_status: VARCHAR(50) ['pending', 'approved', 'rejected']
- duration_seconds: INTEGER
- is_featured: BOOLEAN DEFAULT false
- created_at, updated_at
```

**campaign_podcast_nominations** (podcast nominations for campaigns)
```sql
- id: UUID (PK)
- campaign_id: UUID (FK → campaigns)
- podcast_id: UUID (FK → podcasts)
- podcast_name: TEXT
- podcast_image_url: TEXT
- podcast_slug: VARCHAR(255)
- nominated_by: UUID (FK → campaign_signatures)
- created_at
- UNIQUE (campaign_id, podcast_id)
```

**campaign_podcast_votes** (votes on podcast nominations)
```sql
- id: UUID (PK)
- nomination_id: UUID (FK → campaign_podcast_nominations)
- signature_id: UUID (FK → campaign_signatures)
- created_at
- UNIQUE (nomination_id, signature_id)
```

**campaign_speakers** (admin-curated speakers)
```sql
- id: UUID (PK)
- campaign_id: UUID (FK → campaigns)
- profile_id: UUID (FK → profiles, optional)
- x_handle: VARCHAR(50)
- display_name: TEXT
- title: TEXT
- bio: TEXT
- image_url: TEXT
- is_featured: BOOLEAN DEFAULT false
- created_by: UUID (FK → profiles) -- admin who added
- created_at
```

**campaign_speaker_votes** (votes on speakers)
```sql
- id: UUID (PK)
- campaign_speaker_id: UUID (FK → campaign_speakers)
- signature_id: UUID (FK → campaign_signatures)
- created_at
- UNIQUE (campaign_speaker_id, signature_id)
```

### RPC Functions

**get_campaign_with_counts(p_slug)**
Returns campaign with signature_count and video_count.

**create_campaign_signature(...)**
Creates signature with auto-generated invite_code.

**get_campaign_podcast_nominations(p_campaign_id)**
Returns podcast nominations with vote counts, ordered by votes DESC.

**get_campaign_speakers(p_campaign_id)**
Returns speakers with vote counts, ordered by is_featured DESC, votes DESC.

## File Structure

```
pages/
  campaigns/
    [slug]/
      index.tsx                    # Main campaign page (ISR)

pages/api/v2/campaigns/
  [slug]/
    index.ts                       # GET campaign details
    signatures/
      index.ts                     # GET/POST signatures
      [signatureId]/
        comment.ts                 # PUT update comment
        link-profile.ts            # PATCH link signature to profile
    videos/
      index.ts                     # GET videos list
      upload.ts                    # POST - get MUX upload URL
      [videoId]/
        status.ts                  # GET video processing status
    podcasts/
      index.ts                     # GET/POST podcast nominations
      [nominationId]/
        vote.ts                    # POST vote on nomination
    speakers/
      index.ts                     # GET speakers, POST (admin only)
      [speakerId]/
        vote.ts                    # POST vote on speaker

components/campaign/
  CampaignProgressSteps.tsx        # 4-step stepper (Sign → Chip In → Voice → Spread)
  CampaignSignForm.tsx             # Sign petition form
  CampaignInlineShare.tsx          # Inline share buttons below sign form
  ChipInModal.tsx                  # GoFundMe step modal
  CampaignVoiceModal.tsx           # Video/comment modal
  CampaignSpreadModal.tsx          # Podcast nomination + speaker voting + share

hooks/
  useCampaignData.ts               # Campaign data fetching (SWR)
  useSignCampaign.ts               # Signature submission + auto-auth
  useVideoRecorder.ts              # MediaRecorder API hook
  useMuxVideoUpload.ts             # MUX upload with UpChunk

interfaces/
  campaign.ts                      # TypeScript interfaces
```

## API Endpoints

### GET `/api/v2/campaigns/[slug]`
Returns campaign details with counts.

**Response:**
```json
{
  "success": true,
  "data": {
    "campaign": {
      "id": "uuid",
      "slug": "justice-for-renee",
      "title": "...",
      "signature_count": 123,
      "video_count": 5,
      ...
    }
  }
}
```

### POST `/api/v2/campaigns/[slug]/signatures`
Create a new signature.

**Request:**
```json
{
  "first_name": "John",
  "last_name": "Doe",
  "email": "john@example.com",
  "display_name": "John D.",  // optional
  "is_public": true,
  "comment": "...",           // optional
  "referrer_code": "ABC123"   // optional
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "campaign_id": "uuid",
    "display_name": "John D.",
    "is_public": true,
    "invite_code": "59BC98",
    "first_name": "John",
    "created_at": "..."
  }
}
```

### GET `/api/v2/campaigns/[slug]/signatures`
List signatures with pagination.

**Query params:** `page`, `limit`, `public_only`, `with_comment`

### PATCH `/api/v2/campaigns/[slug]/signatures/[signatureId]/link-profile`
Link a signature to a user profile (called automatically after auto-auth).

**Request:**
```json
{
  "profile_id": "uuid"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "message": "Profile linked to signature successfully"
  }
}
```

**Notes:**
- Validates that profile email matches signature email
- Idempotent - returns success if already linked
- Only updates if `signer_id` is currently null

### POST `/api/v2/campaigns/[slug]/videos/upload`
Create MUX upload URL for video testimonial.

**Request:**
```json
{
  "signature_id": "uuid"  // optional, links video to signer
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "video_id": "uuid",
    "mux_upload_id": "...",
    "mux_upload_url": "https://storage.googleapis.com/..."
  }
}
```

### GET `/api/v2/campaigns/[slug]/videos`
List approved videos.

### GET `/api/v2/campaigns/[slug]/videos/[videoId]/status`
Poll video processing status.

### GET `/api/v2/campaigns/[slug]/podcasts`
List podcast nominations with vote counts.

**Response:**
```json
{
  "success": true,
  "data": {
    "nominations": [
      {
        "id": "uuid",
        "campaign_id": "uuid",
        "podcast_id": "uuid",
        "podcast_name": "Pod Save America",
        "podcast_image_url": "...",
        "podcast_slug": "pod-save-america",
        "vote_count": 24,
        "nominated_at": "..."
      }
    ]
  }
}
```

### POST `/api/v2/campaigns/[slug]/podcasts`
Nominate a podcast (or vote if already nominated).

**Request:**
```json
{
  "podcast_id": "uuid",
  "signature_id": "uuid"
}
```

### POST `/api/v2/campaigns/[slug]/podcasts/[nominationId]/vote`
Vote for a podcast nomination.

**Request:**
```json
{
  "signature_id": "uuid"
}
```

### GET `/api/v2/campaigns/[slug]/speakers`
List speakers with vote counts.

**Response:**
```json
{
  "success": true,
  "data": {
    "speakers": [
      {
        "id": "uuid",
        "campaign_id": "uuid",
        "display_name": "AOC",
        "title": "U.S. Representative",
        "image_url": "...",
        "is_featured": true,
        "vote_count": 156
      }
    ]
  }
}
```

### POST `/api/v2/campaigns/[slug]/speakers` (Admin only)
Add a speaker to the campaign. Requires @dlogos.xyz email.

**Request:**
```json
{
  "display_name": "Speaker Name",
  "title": "Title/Role",
  "bio": "Short bio...",
  "image_url": "...",
  "x_handle": "@handle",
  "is_featured": true
}
```

### POST `/api/v2/campaigns/[slug]/speakers/[speakerId]/vote`
Vote for a speaker.

**Request:**
```json
{
  "signature_id": "uuid"
}
```

## Post-Sign Flow

After signing, users go through a modal flow:

1. **Sign** (inline on page) → Success triggers modal flow
2. **Chip In** (ChipInModal) → GoFundMe external link
3. **Voice** (CampaignVoiceModal) → Video record/upload OR comment
4. **Spread** (CampaignSpreadModal) → Podcast nomination + speaker voting + social share

### Flow State Management

```typescript
// In pages/campaigns/[slug]/index.tsx
const [flowStep, setFlowStep] = useState<CampaignFlowStep | null>(null);
const [signatureData, setSignatureData] = useState<CreateCampaignSignatureResponse | null>(null);

// Flow types: 'sign' | 'chip-in' | 'voice' | 'spread'
```

### CampaignSpreadModal Features

The Spread step combines three features:

1. **Podcast Nomination** - Search 3.9M podcasts via Elasticsearch, nominate shows to cover the story
2. **Speaker Upvoting** - Vote on admin-curated speakers you want to hear discuss the topic
3. **Social Sharing** - Share campaign with referral code (WhatsApp, X, Threads, SMS, native share)

## Auto-Authentication After Signing

When a user signs a campaign petition, they are automatically authenticated using "shallow login" - no email verification required.

### How It Works

1. User fills out the sign form (first_name, last_name, email)
2. Signature is created via `POST /api/v2/campaigns/[slug]/signatures`
3. If user is not already logged in:
   - `useSignCampaign` hook calls `authenticate()` with the form data
   - This creates a profile using `SHALLOW_LOGIN_EMAIL` auth action
   - A custom JWT session is created for the user
   - `campaignSignerSkipOnboarding` flag is set in localStorage
   - Signature is linked to profile via `PATCH link-profile` endpoint
4. User is now authenticated and can access the rest of the app

### Data Flow

```
User fills CampaignSignForm (first_name, last_name, email)
        ↓
useSignCampaign.signCampaign()
        ↓
POST /api/v2/campaigns/[slug]/signatures → Creates signature
        ↓
If user not signed in:
        ↓
authenticate({ email, first_name, last_name }) → Creates profile + session
        ↓
Set localStorage['campaignSignerSkipOnboarding'] = 'true'
        ↓
PATCH /link-profile → Links signer_id to profile
        ↓
User is now authenticated with profile + signature linked
```

### Onboarding Skip

Campaign signers skip the normal onboarding flow entirely:

- `OnboardingFlow.tsx` checks for `campaignSignerSkipOnboarding` localStorage flag
- If flag is present, it clears the flag and returns early (no onboarding shown)
- This applies even if `?auth=email` URL param would normally trigger onboarding

### Returning Signers

If a user tries to sign again with the same email:
- API returns `already_signed: true` with existing signature data
- User is still authenticated (idempotent)
- No duplicate profile or signature created

### Key Files

- `hooks/useSignCampaign.ts` - Contains auth integration after signature
- `components/auth/OnboardingFlow.tsx` - Contains skip check (line ~367)
- `pages/api/v2/campaigns/[slug]/signatures/[signatureId]/link-profile.ts` - Links signature to profile

### Analytics Events

- `campaign_v1:signature_created` - Fired on signature creation
- `campaign_v1:auto_authenticated` - Fired when user is auto-authenticated after signing

## Video Recording

### Browser MediaRecorder Hook

`useVideoRecorder.ts` manages:
- Camera/mic permissions via `getUserMedia`
- MediaRecorder for video capture
- Countdown before recording
- Recording duration limit (60s default)
- Blob output for upload

### MUX Upload Flow

1. Call `POST /api/v2/campaigns/[slug]/videos/upload` to get upload URL
2. Use UpChunk library to upload video blob to MUX
3. Poll `GET /api/v2/campaigns/[slug]/videos/[videoId]/status` for processing
4. MUX webhook updates database when ready

### MUX Webhook

`/api/v2/mux/webhook.ts` handles:
- `video.upload.asset_created` - Links asset to upload
- `video.asset.ready` - Sets playback_id and status='ready'
- `video.asset.errored` - Sets status='error'

## Environment Variables Required

```bash
# MUX Video (required for video upload)
MUX_TOKEN_ID=your_mux_token_id
MUX_TOKEN_SECRET=your_mux_token_secret
MUX_WEBHOOK_SECRET=your_webhook_secret  # Optional, for verifying webhooks

# Supabase (already configured)
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
```

## Configuration Notes

### next.config.js Rewrite Exclusion

The `/campaigns` route must be excluded from the profile URL rewrite:

```javascript
// In next.config.js async rewrites()
source: '/:username((?!home|podcasts|...campaigns|...).*)',
```

Without this, `/campaigns/*` routes get rewritten to `/profiles/campaigns/*`.

## Migrations

Located in `supabase/migrations/`:

1. `20260107000000_create_campaigns_tables.sql` - Main schema (campaigns, signatures, videos)
2. `20260107192808_fix_campaign_signature_function.sql` - Function fix
3. `20260108000000_add_featured_to_campaign_signatures.sql` - Add is_featured flag
4. `20260108100000_add_campaign_nominations.sql` - Podcast nominations and speaker tables

## Key Components

### CampaignSignForm

- Email-based signing (no auth required)
- First name, last name, email fields
- "Display publicly" checkbox
- Shows signature count and progress

### ChipInModal

- Full-page modal design (Change.org style)
- GoFundMe external link
- Progress stepper
- Social proof of recent donations

### CampaignInlineShare

- Inline social sharing buttons below the sign form
- Platforms: WhatsApp, Text, X, Threads, Instagram, Native share
- Toggle preview of share message before opening share dialog

### CampaignSpreadModal

- Full-page modal for the final "Spread" step
- **Podcast Search**: Uses existing Elasticsearch with 3.9M podcasts
- **Podcast Nominations**: Shows nominated podcasts with upvote counts
- **Speaker Cards**: Admin-curated speakers with upvote functionality
- **Social Sharing**: WhatsApp, Text, X, Threads, native share
- Share URL: `https://dlogos.xyz/campaigns/[slug]?ref=[invite_code]`

### CampaignVoiceModal

- Three options: Record Video, Upload Video, Write Comment
- Video recording with countdown and timer
- MUX upload with progress
- Comment textarea alternative

## Testing

### API Testing

```bash
# Get campaign
curl http://localhost:3000/api/v2/campaigns/justice-for-renee

# Create signature
curl -X POST http://localhost:3000/api/v2/campaigns/justice-for-renee/signatures \
  -H "Content-Type: application/json" \
  -H "User-Agent: Mozilla/5.0" \
  -H "Origin: http://localhost:3000" \
  -d '{"first_name":"Test","last_name":"User","email":"test@example.com"}'

# List signatures
curl http://localhost:3000/api/v2/campaigns/justice-for-renee/signatures
```

### Database Testing

```sql
-- Check campaign exists
SELECT * FROM campaigns WHERE slug = 'justice-for-renee';

-- Check signatures
SELECT * FROM campaign_signatures WHERE campaign_id = '...';

-- Test RPC
SELECT * FROM get_campaign_with_counts('justice-for-renee');
```

## Design System

### Colors (Change.org inspired + dLogos purple)

```css
/* Primary CTA (Yellow/Gold) */
bg-yellow-400 hover:bg-yellow-500 text-gray-900

/* Secondary/Sign button (Purple gradient) */
bg-gradient-to-r from-purple-600 to-indigo-600

/* Progress stepper completed */
bg-purple-600 text-white

/* Hero section */
bg-gradient-to-br from-gray-900 via-purple-900 to-gray-900
```

### Typography

- Headlines: 2xl-4xl bold
- Body: base-lg, gray-600/gray-400
- Persuasive micro-copy: sm italic

## ICE Shooting Campaign Content

**Slug:** `justice-for-renee`

**Title:** "Minneapolis Is Demanding Answers. Stand With Renee's Family."

**Hook:** "On January 7, 2026, Renee was shot by an ICE agent in Minneapolis. Witness videos tell a different story than official claims. Her family deserves answers. We all do."

**Topics:** `['immigration', 'police accountability', 'civil rights', 'Minneapolis', 'ICE', 'Renee']`

## Future Enhancements

- [x] Auto-authentication after signing (shallow login)
- [x] Skip onboarding for campaign signers
- [x] Link signatures to user profiles
- [x] Podcast nomination with Elasticsearch search
- [x] Speaker upvoting (admin-curated)
- [x] Inline social sharing below sign form
- [x] Spread modal with combined nomination + sharing
- [ ] Email notifications to signers
- [ ] Admin dashboard for moderation
- [ ] MediaGrid for curated tweet embeds
- [ ] Real GoFundMe URL (currently placeholder)
- [ ] Video moderation workflow
- [ ] Analytics dashboard

## Troubleshooting

### 404 on Campaign Page
Check that `campaigns` is in the rewrite exclusion list in `next.config.js`.

### "Error creating video upload"
MUX credentials not configured. Add `MUX_TOKEN_ID` and `MUX_TOKEN_SECRET` to `.env.local`.

### Signature creation fails with "ambiguous column"
Run the fix migration: `20260107192808_fix_campaign_signature_function.sql`

### Videos not appearing after upload
Check MUX webhook is configured and receiving events. Video status should be 'ready'.

### User not authenticated after signing
- Check browser console for auth errors
- Verify `useAuthState` is properly detecting the user
- Check localStorage for `campaignSignerSkipOnboarding` flag (should be consumed)
- Verify profile was created in database: `SELECT * FROM profiles WHERE email = '...'`

### Signature not linked to profile
- Check `signer_id` on signature: `SELECT signer_id FROM campaign_signatures WHERE email = '...'`
- Verify email matches between signature and profile (case-insensitive)
- Check API logs for link-profile endpoint errors

### Onboarding still showing after signing
- Verify `campaignSignerSkipOnboarding` flag was set in localStorage
- Check that the flag check in `OnboardingFlow.tsx` is running before other effects
- Clear localStorage and test again

### Podcast search not working
- Check Elasticsearch service is available
- Verify `/api/v2/podcasts?search=` endpoint is returning results
- Check browser console for API errors

### Cannot add speakers (403 Forbidden)
- Speaker creation is admin-only (requires @dlogos.xyz email)
- Verify user is authenticated with admin email
- Check RLS policy on `campaign_speakers` table

### Nomination/vote not saving
- Verify signature_id is valid and belongs to the campaign
- Check for unique constraint violations (already voted)
- Check browser console for API errors
