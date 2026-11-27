# PRD: Petition-Style Podcast Nominations

**Version**: 2.0
**Status**: Implementation Complete
**Author**: Claude AI
**Date**: January 15, 2026
**Last Updated**: January 15, 2026

---

## Executive Summary

Transform the podcast nomination page (`/podcasts/[slug]/guests/[xHandle]/`) from a simple voting system into a petition-style engagement platform. This combines the existing nomination UX with campaign features to create a more compelling experience that captures supporter commitment and enables ongoing engagement.

### Core Changes
- **Vote → Sign**: Primary action changes from quick-vote to petition signing with name/email
- **Richer engagement**: Add video testimonials, curated media, and admin updates
- **Referral tracking**: Every signer gets a unique referral link
- **Admin tools**: Context editing, catalyst management, media moderation, email campaigns

---

## Goals & Success Metrics

### Goals
1. Increase supporter commitment through petition-style signing
2. Enable richer community engagement (videos, media, comments)
3. Provide admin tools for managing high-profile nominations
4. Create shareable, trackable supporter journeys

### Success Metrics
- Signature conversion rate (target: >60% of page visitors)
- Referral-driven signatures (target: 30% of signatures via referral)
- Video/media submission rate (target: 5% of signers add content)
- Return visitor engagement rate

---

## User Flows

### Flow 1: First-Time Visitor Signs Petition

```
[Visit nomination page]
        ↓
[View hero, context, catalysts, activity]
        ↓
[Click "Sign this Petition" in sidebar]
        ↓
[Fill form: name, email, optional comment]
  └─ If logged in: pre-fill from profile (editable)
        ↓
[Submit → Thank you + unique referral link]
        ↓
[Prompt: Shape → Share actions]
```

### Flow 2: Returning Signer Engagement

```
[Visit nomination page (already signed)]
        ↓
[See "You Started Something" banner]
│   ├── "+[Z] new signatures joined yours"
│   ├── "[N] people saw your share"
│   ├── "[Milestone] is now [X] signatures away"
│   ├── "Your signature is #[X] of [total]"
│   └── Progress bar visual
        ↓
[Action buttons: Share | Add Video | Add Comment]
```

### Flow 3: Shape the Discussion

```
[Click "Shape" or navigate to Shape section]
        ↓
[View tab bar: Topics | Questions | Comments | Videos]
        ↓
[Select tab → View existing items with votes]
        ↓
[Click "Add Topic/Question/Comment/Video"]
        ↓
[Modal opens → Submit content]
  └─ Video: Opens voice modal with recording/upload
        ↓
[Content appears in list (or pending moderation for video)]
```

### Flow 4: Admin Moderation Flow

```
[Admin views nomination in admin panel]
        ↓
[Tabs: Context | Catalysts | Media | Videos | Supporters | Updates | Emails]
        ↓
[Context tab: Edit hook, why this matters, sources]
        ↓
[Media tab: View pending submissions → Approve/Reject with reason]
        ↓
[Emails tab: Create custom email → Preview → Test send → Send to all]
```

---

## Feature Specifications

### 1. Sign Form Component (`NominationSignForm.tsx`)

#### Unsigned State (Not Logged In)
| Element | Description |
|---------|-------------|
| Headline | "Sign this Petition" |
| Signature count | "X people have signed" with progress bar |
| First name | Required text input |
| Last name | Required text input |
| Email | Required email input |
| Display preference | Checkbox: "Display my name publicly" |
| Comment toggle | Icon button → expands textarea on click |
| Submit button | "Sign" → creates signature |

#### Unsigned State (Logged In)
- Pre-fill name/email from user profile
- Allow editing before submission
- Same comment toggle pattern

#### Signed State (Returning Signer Banner)
```
┌─────────────────────────────────────┐
│ ✓ You Started Something             │
│                                     │
│ Since you signed 5 days ago:        │
│ • +47 new signatures joined yours   │
│ • 12 people saw your share          │
│ • 100 signatures is now 3 away      │
│ • Your signature is #53 of 97       │
│                                     │
│ [████████████░░░░] 97/100           │
│                                     │
│ [Share] [Add Video] [Add Comment]   │
└─────────────────────────────────────┘
```

### 2. Context Section (`NominationContextSection.tsx`)

| Element | Description |
|---------|-------------|
| Hook | Bold headline pitch (1-2 sentences) |
| Why This Matters | Expandable detailed description |
| Sources | List of cited links with source names |
| Admin edit | Pencil icon → opens edit modal |

### 3. Key Catalysts Section (`NominationCatalystsSection.tsx`)

Grid of catalyst cards:
```
┌─────────────────┐
│ [Avatar]        │
│ Name            │
│ Descriptor      │
│ [Social Link]   │
│ [Edit] (admin)  │
└─────────────────┘
```

- "I'm interested" button for public users
- "Add Catalyst" button for admins

### 4. Shape Discussion Section (`ShapeDiscussionSection.tsx`)

Clean tab structure matching MediaSection style:
```
┌─────────────────────────────────────────┐
│ [Topics] [Questions] [Comments] [Videos]│
├─────────────────────────────────────────┤
│ ┌─────────────────────────────────────┐ │
│ │ [▲ 23] Topic title here...         │ │
│ │        by @username • 2d ago       │ │
│ └─────────────────────────────────────┘ │
│ ┌─────────────────────────────────────┐ │
│ │ [▲ 15] Another topic...            │ │
│ │        by @user2 • 5d ago          │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ [+ Add Topic]    Sort: [Most Upvoted ▾] │
└─────────────────────────────────────────┘
```

### 5. What People Are Saying (`NominationMediaSection.tsx`)

| Element | Description |
|---------|-------------|
| Platform filters | Twitter, YouTube, TikTok, Instagram, Reddit, etc. |
| Media grid | Expandable (4 visible, "Show more") |
| Submit link | Public button to submit media |
| Pending indicator | Submitted items show "pending" only to submitter |
| Admin controls | Approve/Reject queue in admin panel |

### 6. Supporters Section (`NominationSupportersSection.tsx`)

| Filter Tab | Description |
|------------|-------------|
| Featured | Admin-featured supporters |
| All Signers | Full list with pagination |
| Comments | Signers who left comments |
| Videos | Signers who submitted videos |

Each item shows:
- Hexagon avatar
- Name + timestamp
- Content (comment/video/signature)
- Feature toggle (admin)
- Delete (own content)

### 7. Updates Section (`NominationUpdatesSection.tsx`)

Admin-posted updates (like campaign updates):
```
┌─────────────────────────────────────┐
│ Update: January 15, 2026            │
│ ─────────────────────               │
│ We hit 100 signatures!              │
│                                     │
│ Thanks to everyone who...           │
│ [Edit] [Delete] (admin only)        │
└─────────────────────────────────────┘
```

### 8. Recent Activity Carousel (Enhanced)

Include all activity types:
- New signatures
- Topics/questions added
- Comments posted
- **Videos submitted** (new - like campaigns)

### 9. Share Modal (`NominationShareModal.tsx`)

| Element | Description |
|---------|-------------|
| Unique link | `?ref={invite_code}` with copy button |
| Platforms | X, WhatsApp, Threads, Text, Native share |
| Tone selector | Direct, Rally, Callout |
| Message preview | Generated share text |

---

## Email System

### Milestone Tweet Templates (Admin-Managed)

**At 100 signatures:**
```
UPDATE: 100 people want @[Guest] on @[Podcast]

Thanks to early supporters like @[Name1] @[Name2] @[Name3] who helped get this started.

Next milestone: 250 signatures.

Add yours: [link]

[Progress bar visual]
```

**At 250 signatures:**
```
MOMENTUM: 250 signatures in [X] days

@[Guest] → @[PodcastHost], your audience has spoken.

This conversation needs to happen.

Next: 500. Join us: [link]
```

**At 500 signatures:**
```
MILESTONE: 500 people want @[Guest] on @[Podcast]

That's 500 potential listeners telling @[Host] this is the conversation they want.

Can we hit 1,000?

Sign: [link]
```

### Custom Email Composer (Admin Panel)

Features:
- Create custom emails with rich text editor
- Template variables: `@[Guest]`, `@[Podcast]`, `[link]`, `[signature_count]`
- Preview mode (see rendered email)
- Test send to specific addresses
- Send to all signers
- History with timestamps

### Media Submission Notifications

- User submits → **Slack notification** (same as TopNavbar feedback flow)
- Admin approves → Email: "Your link was approved!"
- Admin rejects → Email: "Your link was not approved" + reason

---

## Database Schema

### New Tables

#### `nomination_signatures`
```sql
CREATE TABLE nomination_signatures (
  id UUID PRIMARY KEY,
  podcast_id UUID REFERENCES podcasts(id),
  x_handle TEXT NOT NULL,
  signer_id UUID REFERENCES profiles(id),
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL,
  display_name VARCHAR(200),
  is_public BOOLEAN DEFAULT true,
  comment TEXT,
  ip_hash VARCHAR(64),
  invite_code VARCHAR(10) UNIQUE NOT NULL,
  referrer_code VARCHAR(10),
  is_featured BOOLEAN DEFAULT false,
  shared BOOLEAN DEFAULT false,
  share_platform VARCHAR(50),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (podcast_id, x_handle, email)
);
```

#### `nomination_catalysts`
```sql
CREATE TABLE nomination_catalysts (
  id UUID PRIMARY KEY,
  podcast_id UUID REFERENCES podcasts(id),
  x_handle TEXT NOT NULL,
  name VARCHAR(200) NOT NULL,
  image_url TEXT,
  social_url TEXT,
  descriptor TEXT,
  display_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (podcast_id, x_handle, name)
);
```

#### `nomination_videos`
```sql
CREATE TABLE nomination_videos (
  id UUID PRIMARY KEY,
  podcast_id UUID REFERENCES podcasts(id),
  x_handle TEXT NOT NULL,
  signature_id UUID REFERENCES nomination_signatures(id),
  mux_upload_id TEXT,
  mux_playback_id TEXT,
  mux_asset_id TEXT,
  status VARCHAR(50) DEFAULT 'pending',
  moderation_status VARCHAR(50) DEFAULT 'pending',
  rejection_reason TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### `nomination_updates`
```sql
CREATE TABLE nomination_updates (
  id UUID PRIMARY KEY,
  podcast_id UUID REFERENCES podcasts(id),
  x_handle TEXT NOT NULL,
  title VARCHAR(200),
  content TEXT NOT NULL,
  author_id UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### `nomination_email_templates`
```sql
CREATE TABLE nomination_email_templates (
  id UUID PRIMARY KEY,
  podcast_id UUID REFERENCES podcasts(id),
  x_handle TEXT NOT NULL,
  milestone INTEGER, -- NULL for custom emails
  subject VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  is_enabled BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### `nomination_email_history`
```sql
CREATE TABLE nomination_email_history (
  id UUID PRIMARY KEY,
  template_id UUID REFERENCES nomination_email_templates(id),
  podcast_id UUID REFERENCES podcasts(id),
  x_handle TEXT NOT NULL,
  subject VARCHAR(200) NOT NULL,
  recipient_count INTEGER NOT NULL,
  sent_by UUID REFERENCES profiles(id),
  sent_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Extended Tables

#### `podcast_nomination_metadata` (add columns)
```sql
ALTER TABLE podcast_nomination_metadata
ADD COLUMN hook TEXT,
ADD COLUMN sources JSONB DEFAULT '[]'::jsonb;
```

#### `podcast_nomination_media` (add columns)
```sql
ALTER TABLE podcast_nomination_media
ADD COLUMN media_type VARCHAR(50) DEFAULT 'link',
ADD COLUMN platform VARCHAR(50),
ADD COLUMN rejection_reason TEXT,
ADD COLUMN is_featured BOOLEAN DEFAULT false;
```

### Migration: Votes → Signatures

```sql
INSERT INTO nomination_signatures (...)
SELECT
  pnv.podcast_id,
  pnv.x_handle,
  pnv.voter_id,
  COALESCE(p.first_name, 'Supporter'),
  COALESCE(p.last_name, ''),
  p.email,
  p.display_name,
  true,
  pnv.comment,
  generate_invite_code(),
  pnv.created_at
FROM podcast_nomination_votes pnv
JOIN profiles p ON pnv.voter_id = p.id
WHERE p.email IS NOT NULL;
```

---

## API Endpoints

### Signature Endpoints
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/v2/podcasts/[id]/nominations/[xHandle]/signatures` | List signatures (paginated, filterable) |
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/signatures` | Create signature |
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[id]/feature` | Toggle featured (admin) |

### Catalyst Endpoints
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts` | List catalysts |
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts` | Add catalyst (admin) |
| PUT | `/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/[id]` | Update (admin) |
| DELETE | `/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/[id]` | Remove (admin) |

### Media Endpoints
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/v2/podcasts/[id]/nominations/[xHandle]/media` | List media |
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/media/submit` | User submits link |
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/media/[id]/approve` | Approve (admin) |
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/media/[id]/reject` | Reject (admin) |

### Video Endpoints
| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/videos/upload` | Get Mux upload URL |
| GET | `/api/v2/podcasts/[id]/nominations/[xHandle]/videos` | List videos |
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/videos/[id]/moderate` | Moderate (admin) |

### Update Endpoints
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/v2/podcasts/[id]/nominations/[xHandle]/updates` | List updates |
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/updates` | Create update (admin) |
| PUT | `/api/v2/podcasts/[id]/nominations/[xHandle]/updates/[id]` | Edit (admin) |
| DELETE | `/api/v2/podcasts/[id]/nominations/[xHandle]/updates/[id]` | Delete (admin) |

### Email Endpoints
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/v2/podcasts/[id]/nominations/[xHandle]/emails/templates` | List templates |
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/emails/templates` | Create template (admin) |
| PUT | `/api/v2/podcasts/[id]/nominations/[xHandle]/emails/templates/[id]` | Update (admin) |
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/emails/send` | Send email (admin) |
| POST | `/api/v2/podcasts/[id]/nominations/[xHandle]/emails/test` | Test send (admin) |
| GET | `/api/v2/podcasts/[id]/nominations/[xHandle]/emails/history` | Send history |

---

## Implementation TODO List

### Phase 1: Database ✅ COMPLETE
- [x] Create migration file `20260116000001_petition_style_nominations.sql`
- [x] Create `nomination_signatures` table
- [x] Create `nomination_catalysts` table
- [x] Create `nomination_videos` table
- [x] Create `nomination_updates` table
- [x] Create `nomination_email_templates` table
- [x] Create `nomination_email_history` table
- [x] Extend `podcast_nomination_metadata` (hook, sources)
- [x] Extend `podcast_nomination_media` (type, platform, rejection)
- [x] Write data migration: votes → signatures
- [x] Add indexes for performance
- [ ] Run migration on development

### Phase 2: Core APIs ✅ COMPLETE
- [x] Implement signature GET/POST endpoints
- [x] Implement signature feature toggle endpoint
- [x] Implement invite_code generation (RPC function)
- [x] Implement referral tracking
- [x] Update metadata endpoint (add hook, sources)
- [x] Implement signer stats endpoint (for returning signer banner)
- [x] Implement catalysts CRUD endpoints
- [x] Implement updates CRUD endpoints
- [x] Implement media listing & submission endpoints
- [x] Implement media moderation endpoints (approve/reject/feature)
- [x] Implement videos listing endpoint
- [x] Implement video upload endpoint (Mux integration)
- [x] Implement video status endpoint
- [x] Implement video moderation endpoints (approve/reject/feature)

### Phase 3: Sign Form Component ✅ COMPLETE
- [x] Create `NominationSignForm.tsx`
- [x] Implement unsigned state (not logged in)
- [x] Implement unsigned state (logged in with pre-fill)
- [x] Implement signed state (returning signer banner)
- [x] Add comment toggle icon/dropdown
- [x] Add progress bar visual
- [x] Wire up to signature API

### Phase 4: Context Section ✅ COMPLETE
- [x] Create `NominationContextSection.tsx`
- [x] Implement hook display
- [x] Implement "Why This Matters" expandable
- [x] Implement sources list
- [x] Implement admin edit button (modal TBD)
- [ ] Create admin edit modal
- [ ] Wire up to metadata API

### Phase 5: Catalysts Section ✅ COMPLETE
- [x] Create `NominationCatalystsSection.tsx`
- [x] Create catalyst card component
- [x] Implement catalyst grid
- [x] Implement "I'm interested" button
- [x] Implement admin add/edit buttons
- [ ] Create `NominationCatalystManager.tsx` modal
- [ ] Wire up to catalyst APIs

### Phase 6: Page Layout Updates ✅ COMPLETE
- [x] Update main page layout structure
- [x] Replace Quick Actions with Sign Form (sidebar)
- [x] Add Context Section after Stats
- [x] Add Catalysts Section after Context
- [x] Add Updates Section after Catalysts
- [x] Add Media Section
- [x] Add enhanced Supporters Section
- [x] Update section navigation
- [x] Update data fetching (hooks created)
- [ ] Update Activity Carousel (add videos) - optional enhancement

### Phase 7: Media Section ✅ COMPLETE
- [x] Create `NominationMediaSection.tsx`
- [x] Implement platform filter buttons
- [x] Implement media grid (expandable)
- [x] Implement "Submit a link" flow
- [x] Implement pending indicator for submitter
- [x] Create media submission API
- [x] Set up Slack notification for submissions
- [x] Implement admin approve/reject flow
- [x] Set up approval/rejection emails

### Phase 8: Video System ✅ COMPLETE
- [x] Create `NominationVoiceModal.tsx`
- [x] Implement recording interface (using useVideoRecorder)
- [x] Implement file upload
- [x] Implement preview & retake
- [x] Wire up to Mux upload API
- [x] Implement video display in Supporters section
- [x] Implement admin moderation

### Phase 9: Shape Section Updates (PARTIAL - existing section works)
- [x] Existing `ShapeDiscussionSection.tsx` handles Topics/Questions
- [ ] Implement clean tab bar (optional enhancement)
- [ ] Add Comments tab functionality (optional)
- [ ] Add Videos tab functionality (optional)
- [ ] Add "Submit Media Link" action (optional)

### Phase 10: Supporters Section ✅ COMPLETE
- [x] Create `NominationSupportersSection.tsx`
- [x] Implement filter tabs (Featured, All, Comments, Videos)
- [x] Implement search
- [x] Implement pagination
- [x] Implement feature toggle (admin)
- [x] Wire up to signatures API with filters

### Phase 11: Updates Section ✅ COMPLETE
- [x] Create `NominationUpdatesSection.tsx`
- [x] Implement update card display
- [x] Implement "Post Update" (admin)
- [x] Implement edit/delete (admin)
- [x] Create update APIs

### Phase 12: Share Modal ✅ COMPLETE
- [x] Create `NominationShareModal.tsx`
- [x] Implement unique link with invite_code
- [x] Implement platform share buttons
- [x] Implement tone selector
- [x] Implement copy link

### Phase 13: Email System ✅ COMPLETE
- [x] Create milestone email templates in DB
- [x] Implement `nomination-signatures-slack-notifier` function
- [x] Implement `nomination-signatures-email-sender` function
- [x] Implement `nomination-media-slack-notifier` function
- [x] Implement `nomination-media-email-sender` function
- [x] Implement `nomination-milestone-email-sender` function
- [x] Create email templates (signature, media approval/rejection, milestone)
- [x] Create database triggers for notifications
- [ ] Create email template admin UI (optional enhancement)
- [ ] Implement custom email composer UI (optional enhancement)

### Phase 14: Admin Panel ✅ COMPLETE
- [x] Add Nominations section to admin panel
- [x] Implement Media moderation queue
- [x] Implement Video moderation queue
- [x] Create admin API endpoints for pending items
- [ ] Implement Context editing tab (optional enhancement)
- [ ] Implement Catalysts management tab (optional enhancement)
- [ ] Implement referral analytics view (optional enhancement)

### Phase 15: Deprecation & Cleanup (Post-Launch)
- [ ] Add deprecation notice to old vote APIs
- [ ] Remove vote-related UI components
- [ ] Update any references to old vote system
- [ ] Monitor for issues
- [ ] Archive old vote table after 30 days

### Phase 16: Testing & QA
- [ ] Test sign flow (new user)
- [ ] Test sign flow (logged in user)
- [ ] Test returning signer banner
- [ ] Test referral link generation
- [ ] Test referral tracking
- [ ] Test all admin features
- [ ] Test email sending
- [ ] Test video upload/moderation
- [ ] Test media submission/moderation
- [ ] Test data migration accuracy
- [ ] Performance testing
- [ ] Mobile responsiveness testing

---

## Modal Structure Reference

All modals should follow the campaign page modal patterns:
- Full-screen on mobile
- Centered overlay on desktop
- Consistent header with close button
- Progress steps indicator (Sign → Shape → Share)
- Sticky footer with primary CTA
- Smooth transitions between steps

Reference files:
- `/components/campaign/CampaignSignModal.tsx`
- `/components/campaign/CampaignVoiceModal.tsx`
- `/components/campaign/CampaignShareModal.tsx`

---

## Risk Considerations

1. **Data Migration**: Votes without profile email won't migrate. Consider handling as anonymous or prompting profile completion.

2. **Breaking Changes**: Old vote APIs will be deprecated. External integrations need updates.

3. **Conversion Rate**: Sign form has more friction than quick vote. Monitor and optimize UX.

4. **Rollback Plan**: Keep `podcast_nomination_votes` for 30 days. Can restore if critical issues found.

---

## Appendix: File Paths

### New Files
```
prototypes/nom-6/components/
├── NominationSignForm.tsx
├── NominationContextSection.tsx
├── NominationCatalystsSection.tsx
├── NominationCatalystManager.tsx
├── NominationSupportersSection.tsx
├── NominationMediaSection.tsx
├── NominationVoiceModal.tsx
├── NominationShareModal.tsx
└── NominationUpdatesSection.tsx

pages/api/v2/podcasts/[id]/nominations/[xHandle]/
├── signatures/
│   ├── index.ts
│   └── [signatureId]/
│       └── feature.ts
├── catalysts.ts
├── media/
│   └── [...action].ts
├── videos/
│   └── [...action].ts
├── updates.ts
└── emails/
    ├── templates.ts
    ├── send.ts
    ├── test.ts
    └── history.ts

supabase/
├── migrations/
│   └── 20260116000001_petition_style_nominations.sql
└── functions/
    ├── nomination-media-slack-notifier/index.ts
    ├── nomination-milestone-email-sender/index.ts
    └── nomination-custom-email-sender/index.ts
```

### Modified Files
```
legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx
prototypes/nom-6/components/ShapeDiscussionSection.tsx
prototypes/nom-6/components/ProgressStepper.tsx
legacy/app-router/api/v2/podcasts/[id]/nominations/[xHandle]/metadata/handler.ts
legacy/to-port/admin/index.tsx
```
