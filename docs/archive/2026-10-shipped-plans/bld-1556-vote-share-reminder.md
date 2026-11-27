# BLD-1556: Vote Share Reminder Email + Email Dashboard

## Overview

Two deliverables:
1. 48-hour reminder email nudging voters to re-share their vote
2. Read-only admin dashboard showing all emails sent via Resend

---

## Part 1: Vote Share Reminder Email

### Architecture

pg_cron sweeper pattern (same as pledge_expiry_sweeper).

```
pg_cron (every 2hr) -> SQL function finds eligible sigs -> net.http_post -> edge function -> Resend
```

### Components

#### 1.1 Migration: `share_reminder_emails` table

Dedup table tracking which reminders have been sent.

```sql
CREATE TABLE share_reminder_emails (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- polymorphic: either nomination_signatures or campaign_signatures
  signature_id UUID NOT NULL,
  signature_type TEXT NOT NULL CHECK (signature_type IN ('nomination', 'campaign')),
  email TEXT NOT NULL,
  status TEXT DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'suppressed')),
  suppression_reason TEXT, -- e.g. 'campaign_completed', 'no_email', 'already_sent'
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (signature_id, signature_type)
);
```

#### 1.2 Migration: SQL function `find_pending_share_reminders()`

Queries both tables for signatures where:
- `created_at` between 46 and 50 hours ago (4hr window matching cron interval)
- `email` is not null/empty
- no row in `share_reminder_emails` for this signature
- nomination is still active (no `nomination_status` of 'appeared') / campaign `status = 'active'`
- campaign hasn't hit its `signature_goal` (for campaigns)

Returns: signature data + context (podcast name, guest name, campaign title, vote count, share URL params).

#### 1.3 Migration: pg_cron job

```sql
SELECT cron.schedule(
  'share_reminder_sweeper',
  '0 */2 * * *',  -- every 2 hours
  $cron$ SELECT send_share_reminder_batch(); $cron$
);
```

The batch function calls `find_pending_share_reminders()`, then for each result calls `net.http_post` to the edge function. Caps at ~50 per run to avoid timeouts.

#### 1.4 Edge function: `share-reminder-email-sender`

Receives signature data, renders email with the copy from the ticket:

- Subject: "Your vote is louder with friends"
- Preview: "One share doubles the signal."
- Body: personalized with first_name, guest_name, podcast_name/campaign_name, current vote count
- CTA: "Share your vote" linking to nomination/campaign page with `?ref=reminder_email`
- Records result in `share_reminder_emails` table

React email template (matches existing pattern in nomination-signatures-email-sender).

#### 1.5 Suppression logic

Before sending, the edge function checks:
- Campaign status != 'completed'/'archived'/'paused'
- For nominations: nomination_status != 'appeared'/'scheduled'
- If suppressed, records reason in share_reminder_emails with status='suppressed'

### Acceptance Criteria Mapping

| Criteria | Implementation |
|----------|---------------|
| 48hr after vote -> reminder queued | pg_cron sweeper finds sigs 46-50hr old |
| No verified email -> no send | SQL WHERE email IS NOT NULL AND email != '' |
| Multiple votes -> one email per campaign | UNIQUE(signature_id, signature_type) dedup |
| Campaign hit goal/closed -> suppress | Check campaign.status and signature_count vs signature_goal |
| Share CTA has tracking param | `?ref=reminder_email` on all links |

---

## Part 2: Email Dashboard (Admin Read-Only)

### Architecture

Proxy Resend's API. No changes to existing email senders.

### Components

#### 2.1 API route: `GET /api/v2/admin/emails`

- Auth: withApiSecurity + isDLogosEmail admin check
- Proxies Resend's `GET /emails` list API
- Query params: page, limit, search (by recipient email)
- Returns: array of { id, from, to, subject, status, created_at }

#### 2.2 Admin tab in `pages/admin/index.tsx`

- New "Emails" tab in the admin dashboard
- Table view: date, recipient, subject, status (delivered/bounced/etc)
- Search by recipient email
- Pagination
- No write operations (read-only)

---

## Implementation Order

1. share_reminder_emails table migration
2. SQL functions (find_pending + batch sender)
3. pg_cron job migration
4. Edge function + email template
5. Admin email API endpoint
6. Admin email dashboard tab

## Testing

- Unit: SQL function returns correct signatures in 46-50hr window
- Unit: dedup prevents double-send
- Unit: suppression works for completed campaigns
- Integration: edge function sends via Resend (testnet)
- Manual: verify email renders correctly
- Manual: admin dashboard shows emails

## Files Changed

New:
- `supabase/migrations/YYYYMMDD_share_reminder_emails.sql`
- `supabase/migrations/YYYYMMDD_share_reminder_cron.sql`
- `supabase/functions/share-reminder-email-sender/index.ts`
- `supabase/functions/share-reminder-email-sender/_templates/ShareReminderEmail.tsx`
- `supabase/functions/share-reminder-email-sender/deno.json`
- `pages/api/v2/admin/emails/index.ts`

Modified:
- `pages/admin/index.tsx` (new Emails tab)
