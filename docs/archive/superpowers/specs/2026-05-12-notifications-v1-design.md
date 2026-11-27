# In-app notifications v1 (sign confirmation + milestones)

**Date:** 2026-05-12
**Status:** Spec v1.1 — pending implementation plan
**Branch:** `feature/bld-2139`

**Changes vs. v1.0** (review pass, same day):
- Corrected the recipient-ID model: `nomination_signatures.signer_id`
  references `profiles(id)`, **not** `auth.users(id)`. The trigger has to
  map `signer_id → profiles.supabase_user_id` before inserting into
  `notifications.to`.
- Reference the *latest* live trigger function body
  (`20260120000004_fix_nomination_trigger_xhandle_match.sql`), not the
  Jan 16 origin. Implementation must rebase on whatever is on `develop`
  at impl time.
- Moved milestone fan-out off the sign hot path into an edge function via
  `pg_net`, mirroring the existing Slack/email pattern (was: synchronous
  bulk INSERT inside the trigger).
- Added missing indexes (`(to, created_at DESC)`, partial unread, unique
  partial for milestone dedupe) up front rather than deferring them.
- Locked down realtime: explicit `to=eq.<userId>` filter, publication +
  replica identity check, SWR debounce.
- Tightened the API contract: `unread_count` only on first page.
- Fixed `notifications.from` default trap (`SECURITY DEFINER` doesn't
  suppress the column default; must insert NULL explicitly).

## Problem

Today dLogos sends Slack and email notifications when meaningful events happen
(a user signs a nomination, a nomination crosses a milestone, media is
submitted, etc.) but there is no in-app surface for any of this. A signer
receives the welcome email and then never hears from the product again — even
when the nomination they backed gains real traction.

We want a small, focused v1 that:

1. Confirms a signature back to the signer the moment they sign.
2. Tells signers when their nomination crosses a meaningful threshold
   (5, 10, 15, 20, 30, 40, 50, 75, 100, 1,000 signatures, configurable by
   admins).
3. Surfaces both in a topnav bell with an unread count, opening a standalone
   `/notifications` page.

This is deliberately v1. It is the smallest cut that establishes the
infrastructure (table, triggers, API, route, bell) we can layer richer event
types onto later (media added, topic replies, new guests on followed podcasts,
etc.).

## Existing scaffolding to reuse

We are not starting from zero. v1 is mostly *plumbing in-app rows into systems
that already fire*:

- **`public.notifications` table** already exists
  (`supabase/migrations/20250320224025_remote_schema.sql:632`):
  `id bigint, created_at, type varchar, severity varchar (default 'LOW'),
  message varchar, metadata jsonb (default '{}'), from uuid (default
  auth.uid()), to uuid REFERENCES auth.users(id), read bool (default
  false), read_at timestamptz`. The column shape is fine; we add new
  `type` values and new indexes, not new columns. Two defaults to be
  aware of when inserting from a trigger:
  - `from DEFAULT auth.uid()` — `SECURITY DEFINER` does **not** suppress
    column defaults, so the default still evaluates against the calling
    session's `auth.uid()`. v1 inserts must pass `from = NULL` explicitly.
  - `severity DEFAULT 'LOW'` — fine for v1, we set it explicitly anyway.
- **DB trigger on `nomination_signatures` INSERT** already exists. The
  function `call_nomination_signature_notifications()` has been redefined
  by follow-up migrations several times; as of writing the latest body
  lives in
  `supabase/migrations/20260120000004_fix_nomination_trigger_xhandle_match.sql`
  and differs from the Jan 16 origin in material ways: it pulls
  `nominee_data` from `reserved_profiles` (not `x_profiles`), bails early
  if `app_configs.project_id` is missing, normalizes `x_handle` via
  `LOWER(TRIM(LEADING '@' FROM ...))`, and passes explicit
  `headers: '{"Content-Type": "application/json"}'` to `net.http_post`.
  **The implementation must rebase its `CREATE OR REPLACE FUNCTION` on
  whatever body exists on `develop` at impl time, not on the Jan 16
  body.**
- **Milestone email infrastructure** exists
  (`supabase/functions/nomination-milestone-email-sender/`). The threshold
  list and crossing logic are the precedent for v1's in-app milestone
  detection.
- **Recipient-ID mapping is *not* direct.** `nomination_signatures.signer_id`
  is `UUID REFERENCES profiles(id)` (from
  `20260116000001_petition_style_nominations.sql`). `profiles.id` is a
  fresh UUID per row; `profiles.supabase_user_id` is the (unique,
  nullable) link to `auth.users(id)`. `notifications.to` is `UUID
  REFERENCES auth.users(id)`. So:

  ```
  signer_id  ──FK→  profiles.id
                    profiles.supabase_user_id  ──UNIQUE→  auth.users.id  ←FK──  notifications.to
                    profiles.dynamic_user_id   (Dynamic-wallet auth, can be set without supabase_user_id)
  ```

  Every INSERT into `notifications` from the trigger must look up
  `supabase_user_id` from `profiles` keyed on the relevant `signer_id`,
  and skip the insert when `supabase_user_id IS NULL`
  (Dynamic-wallet-only profiles). The same lookup is needed for the
  milestone fan-out. This is also why the existing RLS policy
  `signer_id = auth.uid()` in `20260121000006` looks suspect — flagged
  as a known-issue note in *Open questions*, but outside v1 scope to
  fix.
- **Legacy bell dropdown** at `components/Notifications.tsx` is rendered
  only by the legacy `components/Navbar.tsx`. The current production nav
  is `components/ui/organisms/navbar/Navbar.tsx`, currently a logo-only
  stub. v1 builds a new bell into the current nav and does **not** touch
  the legacy dropdown (it stays dormant until we delete it in cleanup).
- **API helpers**: `withApiSecurity`, `successResponse`, `errorResponse`,
  Supabase server client — same pattern every other v2 route uses.

## Non-goals

Out of scope for v1, deliberately, so the surface stays small:

- **Other event types.** No notifications for media submissions, new topics,
  comment replies, new guests on followed podcasts, or @mentions. These
  belong to v1.5+ and are listed in *Future scope*.
- **Anonymous signer delivery.** Signers without a `signer_id` (anonymous
  petition-style signatures) cannot receive in-app notifications because
  there is no profile / `auth.users.id` to deliver to. They continue to
  receive the existing welcome email.
- **Dynamic-wallet-only signer delivery.** Signers whose `profiles` row
  has `supabase_user_id IS NULL` (Dynamic wallet authentication without
  email OTP) cannot receive in-app notifications either, because
  `notifications.to` requires an `auth.users.id`. They continue to
  receive Slack/email per the existing pipelines. Lifting this is a
  separate workstream — either widen `notifications.to` to accept
  `profiles.id` or backfill `supabase_user_id` for wallet users.
- **Notification preferences UI.** No per-nomination on/off toggle in v1.
  The data model leaves room for it (see *Future scope*) but v1 ships
  unconditional delivery to all eligible signers.
- **Email/Slack changes.** The existing email + Slack notifiers are
  untouched. We add an in-app row alongside them; we do not replace them.
- **Push / browser notifications.** Out of scope.
- **Notification grouping / digests / "and 3 others".** Each event creates
  one row. Grouping is a v2 concern.
- **Deletion / archive.** Notifications can be marked read but not deleted
  in v1.
- **Legacy `components/Notifications.tsx` dropdown.** Not removed in v1; not
  modified either.

## User stories

Receiving notifications

1. **Sign confirmation.** As a logged-in user who signs a nomination, I
   receive an in-app notification confirming my signature; clicking it
   takes me to the nomination page.
2. **Milestone alerts.** As a logged-in user who has signed a nomination,
   I receive a notification when the nomination crosses any of the
   configured signature thresholds (default: 5, 10, 15, 20, 30, 40, 50,
   75, 100, 1,000). Clicking takes me to the nomination page.
3. **Admin-configurable thresholds.** As an admin, I can edit the milestone
   threshold list without a code deploy (stored in `app_configs`).

Browsing notifications

4. **Bell in topnav.** As a logged-in user, I see a bell icon in the topnav
   with an unread count badge that updates in real time. The badge shows
   `99+` for counts above 99.
5. **Standalone `/notifications` route.** As a logged-in user, clicking the
   bell opens `/notifications`, listing my notifications newest-first,
   grouped by "Today" / "This Week" / "This Month" / "Earlier". Each row
   links to the relevant nomination page.
6. **Mark as read.** As a logged-in user, a notification is marked read
   when I click it, and a "Mark all as read" link in the page header
   marks every unread notification of mine as read at once.

## UX

### Topnav bell

Lives in `components/ui/organisms/navbar/Navbar.tsx`. Visible only when
deep-logged-in (`useAuthState().userInfo` present). Layout:

- Bell icon (Radix `BellIcon` to match the legacy dropdown's affordance)
- Numeric badge overlaid on the bell, purple pill (`#7c3aed` default,
  matching the attached topnav screenshot and the existing podcast-
  gradient palette). **Not** `dld-gold*` — gold is reserved for guest
  framing per `CLAUDE.md`.
- Badge hidden when unread count is `0`
- Badge shows `99+` for `> 99`
- Click → `next/link` push to `/notifications`. No dropdown in v1.

Mobile: same bell in the mobile navbar variant; no separate inbox tab.

### `/notifications` page

New route `pages/notifications.tsx`. Uses `AppLayout`. Visual reference:
Meetup's notifications page (one column, grouped by recency, bold title
in the row, timestamp under it, unread dot on the right).

Structure top to bottom:

- `h1` "Notifications", with "Mark all as read" right-aligned (disabled
  when unread count is `0`)
- Optional v1 callout banner: cut from v1 (the Meetup screenshot's
  "Organize your own event" banner is feature-specific to them; we leave
  the equivalent slot empty in v1 and reserve it for future product
  pushes)
- Grouped list:
  - "Today" — `created_at >= start_of_day(now())`
  - "This Week" — within the last 7 days, excluding today
  - "This Month" — within the current month, excluding the last 7 days
  - "Earlier" — everything else
- Each row:
  - Left thumbnail: podcast artwork from the notification's
    `metadata.podcast_id` (use `PodcastImage`, no purple gradient border
    in this dense list to keep it light)
  - Title line: rendered from the notification `type` (see *Copy*)
  - Timestamp: relative ("5 hours ago", "2 days ago") via
    `formatDistanceToNow`
  - Unread dot: small purple circle on the right when `read = false`
  - Whole row is clickable; on click → mark read (optimistic) + navigate
    to the nomination page
- Empty state: lottie at `public/lotties/EmptyNotifications.json` (already
  used by the legacy dropdown) + "No notifications yet — sign a nomination
  to get started."
- Auth gate: if not deep-logged-in, redirect to home (or show the standard
  `AuthProtectedPage` treatment used elsewhere).

### Copy templates (v1)

Rendered client-side from `type` + `metadata`. Plain text, no markdown.

- `NOMINATION_SIGNED`:
  > "You signed for **{guest_name | @x_handle}** on **{podcast_name}**."
- `NOMINATION_MILESTONE`:
  > "**{guest_name | @x_handle}** just hit **{threshold} signatures** on
  > **{podcast_name}**!"

Fallbacks: if `guest_name` is missing, use `@{x_handle}`; if
`podcast_name` is missing, use the podcast slug.

## Data model

### Reuse `public.notifications`

No new columns in v1. We define a stable convention for `type` and `metadata`.

`type` (string, not enforced by enum constraint — keep flexible):

- `NOMINATION_SIGNED`
- `NOMINATION_MILESTONE`

(Legacy values `DLOGO_INFO`, `SPEAKER_ACCEPTED`, `SPEAKER_REJECTED` still
exist in `interfaces/notification.ts` and remain valid reads but are not
written by v1.)

`metadata` (jsonb) — shared shape across both v1 types:

```json
{
  "podcast_id": "uuid",
  "podcast_slug": "string",
  "podcast_name": "string",
  "x_handle": "string",          // canonical: lowercase, no @
  "guest_name": "string | null", // resolved from reserved_profiles when available
  "threshold": 100,              // NOMINATION_MILESTONE only
  "signature_count": 103         // NOMINATION_MILESTONE only — actual count when fired
}
```

`from` is left NULL for v1 (these are system-generated, not user-to-user).
`severity` is `LOW` for both v1 types.

### Admin-configurable milestone thresholds

New row in `app_configs`:

- `key`: `nomination_milestone_thresholds`
- `value` (text holding JSON): `"[5, 10, 15, 20, 30, 40, 50, 75, 100, 1000]"`

Read inside the trigger function with a safe parse + fallback to the
default array if the row is missing or malformed. Admin edits happen via
the existing admin dashboard's config surface (or direct SQL for v1 if
no UI exists yet — confirm in implementation plan).

### TypeScript

Update `interfaces/notification.ts`:

- Add `NOMINATION_SIGNED` and `NOMINATION_MILESTONE` to `NotificationType`.
- Add a typed `metadata` interface for each.

## Triggers + fan-out edge function

The hot path (the user's sign POST) must stay fast. The trigger does two
cheap things: insert a single sign-confirmation row, and — only when a
threshold is crossed — fire off an HTTP call via `pg_net` to a new edge
function that handles the bulk milestone fan-out asynchronously.

This split mirrors how Slack and email already work in the same trigger:
the trigger detects the event and `PERFORM net.http_post(...)`s a payload
to an edge function. v1 adds a third such call.

### Patch `call_nomination_signature_notifications()`

Rebase from the latest body on `develop` (currently
`supabase/migrations/20260120000004_fix_nomination_trigger_xhandle_match.sql`).
Add: (a) recipient lookup, (b) sign-confirmation INSERT, (c) optional
milestone HTTP call. The migration ships as a new file
`supabase/migrations/<ts>_notifications_v1_extend_signature_trigger.sql`
containing the full `CREATE OR REPLACE FUNCTION` body (drop-and-recreate
pattern used elsewhere in this repo).

```sql
-- Inside the function body, after signature_count is computed.

DECLARE
  recipient_auth_id uuid;          -- nullable: NULL for wallet-only profiles
  computed_guest_name text;
  thresholds_arr int[];
BEGIN
  -- ... existing body up through signature_count computation ...

  -- Map signer_id (profiles.id) → auth.users.id via profiles.supabase_user_id.
  IF NEW.signer_id IS NOT NULL THEN
    SELECT pr.supabase_user_id INTO recipient_auth_id
    FROM profiles pr
    WHERE pr.id = NEW.signer_id;
  END IF;

  computed_guest_name := NULLIF(
    TRIM(CONCAT(
      COALESCE(nominee_data->>'first_name', ''), ' ',
      COALESCE(nominee_data->>'last_name', '')
    )), '');

  -- (A) Sign confirmation — single row, only if we can address the signer.
  IF recipient_auth_id IS NOT NULL THEN
    INSERT INTO notifications (type, severity, message, metadata, "from", "to")
    VALUES (
      'NOMINATION_SIGNED',
      'LOW',
      NULL,
      jsonb_build_object(
        'podcast_id',   NEW.podcast_id,
        'podcast_slug', podcast_data->>'slug',
        'podcast_name', podcast_data->>'name',
        'x_handle',     normalized_handle,
        'guest_name',   computed_guest_name
      ),
      NULL,                 -- override the auth.uid() default explicitly
      recipient_auth_id
    );
  END IF;

  -- (B) Milestone crossing — cheap short-circuit, then async fan-out.
  -- Short-circuit: bail before the JSON parse if signature_count is
  -- nowhere near a threshold (lowest is 5, highest is 1000). The
  -- threshold-array parse is itself cheap but this avoids it on the
  -- 99% of inserts that never matter.
  IF signature_count >= 5 AND signature_count <= 1000 THEN
    SELECT array_agg((value)::int) INTO thresholds_arr
    FROM jsonb_array_elements_text(
      COALESCE(
        (SELECT c.value::jsonb FROM app_configs c
           WHERE c.key = 'nomination_milestone_thresholds'),
        '[5,10,15,20,30,40,50,75,100,1000]'::jsonb
      )
    );

    IF signature_count = ANY (thresholds_arr) THEN
      PERFORM net.http_post(
        url     := format(
          'https://%s.supabase.co/functions/v1/nomination-milestone-inapp-fanout',
          project_id),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body    := jsonb_build_object(
          'podcast_id',      NEW.podcast_id,
          'podcast_slug',    podcast_data->>'slug',
          'podcast_name',    podcast_data->>'name',
          'x_handle',        normalized_handle,
          'guest_name',      computed_guest_name,
          'threshold',       signature_count,
          'signature_count', signature_count,
          'environment',     environment
        )
      );
    END IF;
  END IF;

  RETURN NEW;
END;
```

Why the upper bound (`signature_count <= 1000`)? It hard-codes the highest
threshold to keep the short-circuit O(1) and obvious. If admins add a
threshold above 1000 via `app_configs`, they also need to bump this
literal in the next migration. Documented at the top of the migration
file.

### New edge function: `nomination-milestone-inapp-fanout`

Lives at `supabase/functions/nomination-milestone-inapp-fanout/index.ts`.
Same pattern as the existing `nomination-milestone-email-sender`.

Inputs: the payload above.

Behavior:

1. Resolve all current signers of `(podcast_id, x_handle)` with a non-null
   `auth.users.id`:
   ```sql
   SELECT DISTINCT pr.supabase_user_id
   FROM nomination_signatures ns
   JOIN profiles pr ON pr.id = ns.signer_id
   WHERE ns.podcast_id = $1
     AND ns.x_handle   = $2
     AND pr.supabase_user_id IS NOT NULL;
   ```
2. Chunk the recipient list (e.g. 500 per chunk) and INSERT each chunk:
   ```sql
   INSERT INTO notifications (type, severity, message, metadata, "from", "to")
   SELECT
     'NOMINATION_MILESTONE',
     'LOW',
     NULL,
     $3::jsonb,           -- the metadata payload from the trigger
     NULL,
     unnest($4::uuid[])   -- recipient batch
   ON CONFLICT ON CONSTRAINT notifications_milestone_unique DO NOTHING;
   ```
3. Between chunks, `await new Promise(r => setTimeout(r, 50))` to keep the
   realtime cluster from getting a 10k-row burst.

The fan-out runs in O(seconds) for typical milestones (≤100) and
O(low-tens-of-seconds) for the 1,000-signature threshold. The user who
triggered the milestone does not wait for any of this — their sign
returns the moment the trigger commits.

Both the signer and every prior signer will receive two rows from one
event ("you signed" + "this just hit 100") — fine in v1 and arguably
celebratory.

A new migration `supabase/migrations/<ts>_notifications_v1_in_app_inserts.sql`
replaces the function (drop-and-recreate) and ships through CI/CD per
project memory.

### Indexes + idempotency

The current `notifications` table has only `notifications_pkey (id)`.
Three indexes ship with this migration:

```sql
-- Range scan for the /notifications list endpoint.
CREATE INDEX CONCURRENTLY IF NOT EXISTS notifications_to_created_at_idx
  ON public.notifications ("to", created_at DESC);

-- Cheap unread badge count, even as users accumulate read history.
CREATE INDEX CONCURRENTLY IF NOT EXISTS notifications_to_unread_idx
  ON public.notifications ("to")
  WHERE read = false;

-- Dedupe milestone rows under concurrent inserts at the same threshold,
-- and under any future retry of the fan-out edge function. Targeted at
-- the only type where duplicates can realistically arise.
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS notifications_milestone_unique
  ON public.notifications (
    "to",
    (metadata->>'podcast_id'),
    (metadata->>'x_handle'),
    (metadata->>'threshold')
  )
  WHERE type = 'NOMINATION_MILESTONE';
```

`CONCURRENTLY` cannot run inside a transaction, so this lives in a
dedicated migration file with no other DDL. The fan-out edge function
relies on this unique partial index via `ON CONFLICT ... DO NOTHING` (see
*Triggers + fan-out edge function*). Sign-confirmation rows have no
unique constraint — duplicates there would require a true Postgres
trigger replay (rare; not worth a constraint).

## API

All under `pages/api/v2/notifications/`. All use `withApiSecurity` with
`requireAuth: true`. Response shape per house convention:
`{ success, error, data }`.

### `GET /api/v2/notifications`

Query params:
- `limit` (default 50, max 100)
- `cursor` (optional, ISO timestamp — return rows `created_at < cursor`)
- `unread_only` (optional, boolean)

Returns:
```json
{
  "success": true,
  "data": {
    "notifications": [ { id, type, message, metadata, read, created_at } ],
    "unread_count": 12,                 // first page only (cursor omitted); null otherwise
    "next_cursor": "2026-05-11T18:00:00Z" | null
  }
}
```

`unread_count` is **only** computed when `cursor` is absent (i.e. first
page / page refresh). Subsequent pages return `unread_count: null` so the
bell isn't recomputing the total on every scroll. The bell maintains its
count via the realtime subscription + an initial fetch of the first page,
not by polling this endpoint repeatedly.

### `PATCH /api/v2/notifications/:id`

Body: `{ "read": true }`. Marks a single notification read for the current
user. 404 if the notification's `to` does not match the caller.

### `PATCH /api/v2/notifications`

Body: `{ "intent": "mark_all_read" }`. Sets `read = true, read_at = now()`
on every unread notification where `to = auth.uid()`. Returns
`{ updated_count }`.

### RLS

Add policies on `public.notifications`:

```sql
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY notifications_select_self ON public.notifications
  FOR SELECT TO authenticated
  USING ("to" = (SELECT auth.uid()));

CREATE POLICY notifications_update_self ON public.notifications
  FOR UPDATE TO authenticated
  USING ("to" = (SELECT auth.uid()))
  WITH CHECK ("to" = (SELECT auth.uid()));
```

The `(SELECT auth.uid())` wrapper makes Postgres evaluate `auth.uid()`
once per query instead of per row, which matters when listing 50+ rows
per page. INSERT is performed by the trigger / edge function as
`SECURITY DEFINER` (or via the service role on the server), so no client
INSERT policy is needed.

## Realtime

The client subscribes to `INSERT` and `UPDATE` events on
`public.notifications` with a **server-side filter** so each session only
receives its own rows:

```ts
supabase
  .channel(`notifications:${userId}`)
  .on(
    "postgres_changes",
    {
      event: "*",
      schema: "public",
      table: "notifications",
      filter: `to=eq.${userId}`,
    },
    (payload) => debounced(() => mutate()),
  )
  .subscribe();
```

Two operational details that must be confirmed in the migration:

1. **Publication membership.** `public.notifications` must be in the
   `supabase_realtime` publication, otherwise no changes are broadcast.
   Verify and `ALTER PUBLICATION supabase_realtime ADD TABLE
   public.notifications;` if missing.
2. **Replica identity.** For UPDATE payloads (mark-as-read) to carry
   useful row data, the table needs `ALTER TABLE public.notifications
   REPLICA IDENTITY FULL;`. v1 doesn't strictly *need* the UPDATE payload
   (the client already knows what it marked read locally), but setting
   `FULL` keeps the door open for v2.

The `mutate()` call is debounced ~250 ms so a milestone fan-out (which
delivers two rows to the triggering signer almost simultaneously —
`NOMINATION_SIGNED` then `NOMINATION_MILESTONE`) results in a single
refetch, not two. The legacy `components/Notifications.tsx:96` is a
working pattern reference but subscribes *without* a filter — do not
copy that part; explicit `to=eq.` is required.

## Hooks + components

- `hooks/useNotifications.ts` — SWR around `GET /api/v2/notifications`,
  applying the four-option pattern from CLAUDE.md
  (`revalidateOnFocus`, `revalidateOnReconnect`, `revalidateIfStale`,
  `keepPreviousData`) + the realtime subscription.
- `hooks/useNotificationActions.ts` — `markAsRead(id)`, `markAllAsRead()`,
  both optimistic.
- `components/notifications/NotificationBell.tsx` — topnav bell (atom).
- `components/notifications/NotificationsPage.tsx` — page body.
- `components/notifications/NotificationRow.tsx` — single row, renders
  thumbnail / title / timestamp / unread dot based on `type` + `metadata`.
- `components/notifications/EmptyState.tsx` — Lottie + copy.

`pages/notifications.tsx` is a thin shell wiring layout + auth gate +
`NotificationsPage`.

## Future scope (explicitly deferred, not part of v1)

- **Per-nomination preferences.** New table
  `notification_preferences (user_id, scope_type, scope_id, enabled)`
  with `scope_type = 'nomination'` and `scope_id = '{podcast_id}:{x_handle}'`.
  Toggle on the nomination page; default `enabled = true`. Trigger checks
  preferences before milestone INSERT. Skipped from v1 to keep the surface
  small; the data model already accommodates it via metadata.
- **More event types**: media added, topic replies, new topics on signed
  podcasts, new guest announcements on followed podcasts, @mentions.
- **Notification grouping** ("3 people signed alongside you").
- **Email/push fanout from the same row** so one event = one canonical
  notification across channels.
- **Delete / archive.**
- **Replace legacy `components/Notifications.tsx` dropdown** once the new
  surface is stable.

## Open questions

1. **Latest trigger body.** The implementation plan must `git log
   supabase/migrations/ -- '*nomination_signatures*trigger*'` on
   `develop` at impl time and rebase the `CREATE OR REPLACE FUNCTION`
   on whatever is current. As of writing, the head is
   `20260120000004_fix_nomination_trigger_xhandle_match.sql`.
2. **Existing RLS policy on `nomination_signatures` looks wrong.**
   `20260121000006_fix_nomination_signatures_update_policy.sql` enforces
   `signer_id = auth.uid()`, but `signer_id` is `profiles.id` while
   `auth.uid()` is `auth.users.id`. Outside v1 scope to fix, but worth
   flagging as a separate ticket. v1's recipient lookup explicitly
   bridges via `profiles.supabase_user_id`, so the bug doesn't block us.
3. **Where does an admin edit `nomination_milestone_thresholds`?** If
   the admin dashboard has no generic `app_configs` editor today, v1
   ships the row via the migration and admin edits land via SQL until a
   UI exists. Confirm during planning.
4. **Threshold short-circuit upper bound.** The trigger short-circuits
   if `signature_count > 1000`. If admins want a 5,000 or 10,000
   threshold later, they must also bump that literal. Acceptable?
   Alternative: cache the threshold array's max in a session-local
   variable, but more code for negligible gain.
5. **Badge color.** Default: purple (`#7c3aed`) to match the screenshot
   and existing podcast gradient palette, not gold (gold is reserved
   for guest framing). Confirm during design implementation.
6. **`/notifications` for unauthenticated users.** Default: redirect to
   home, matching other deep-only pages. Alternative: an inline
   "sign in to see notifications" state.
7. **`seen` vs `read`.** v1 has one state (`read`). Meetup-style
   "seen in the bell, not yet clicked" is out of scope; revisit if user
   testing shows confusion.
8. **Dynamic-only signer reach.** Roughly what fraction of current
   signers are `supabase_user_id IS NULL`? If non-trivial, accelerate
   the supabase_user_id backfill so they're not silently excluded.
