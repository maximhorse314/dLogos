# Unified Slack Notifications — Design

**Date:** 2026-04-28
**Branch:** `feature/bld-1940`

## Problem

Nomination signatures (votes) are not reaching the `#podcast-votes-and-nominations` Slack channel. The current path — Postgres trigger → Supabase edge function (`nomination-signatures-slack-notifier`) → Slack incoming webhook — has been patched four times (`20260120000001`–`20260120000004`) and is still unreliable.

Beyond this specific bug, the project's Slack story is fragmented:

- 5 Supabase edge functions, each with its own webhook URL env var and inline block-building logic (`signatures-slack-notifier`, `nomination-signatures-slack-notifier`, `nomination-media-slack-notifier`, `podcast-moments-slack-notifier`, `kol-moments-slack-notifier`).
- Several Next.js API routes build Slack blocks inline against `SLACK_FEEDBACK_WEBHOOK` / `NEXT_PUBLIC_SLACK_*_WEBHOOK` env vars (feedbacks, suggestions, petitions, crowdsource-media, catalyst-interest, etc.).
- One n8n route exists (`scrape-speaker-data-by-x-handle`), but it isn't used for Slack today.

Each new notification type means a new webhook secret, a new code path, and bespoke message-building. There is no single place that owns "send a Slack message."

## Goals

1. **Fix the votes-to-Slack bug.** When a `nomination_signatures` row is inserted, a message reaches `#podcast-votes-and-nominations`.
2. **One code-level API for Slack** — a single `sendSlack({ channel, blocks, text })` function that any server-side code in the Next.js app can call, posting to any channel without per-channel webhook plumbing.
3. **One formatting util** — a small set of typed Block Kit primitives plus use-case-specific formatters, so callers stay one-liners and message shapes are canonicalized.

## Non-Goals

- **Do not delete or migrate existing edge functions or inline Slack code.** Old call sites continue to work; new code uses the unified module. Migration is opportunistic, not part of this work.
- **No Next.js HTTP endpoint.** The "API" the user described is a code-level API (a function), not a route. We call `sendSlack` inline from server-side code; nothing external POSTs to us.
- **Only the nomination-signature formatter** ships in this change. Feedback, media, moments, etc. stay on their existing paths until separately migrated.

## Architecture

### Credential model

Switch from incoming-webhook-per-channel to a Slack bot token using the `chat.postMessage` API.

- One env var: `SLACK_BOT_TOKEN`.
- Bot is invited to each channel once (manual Slack admin action, one-time per channel).
- Posting to a new channel becomes zero-config from the codebase's perspective.

The existing webhook-based env vars (`SLACK_FEEDBACK_WEBHOOK`, `NEXT_PUBLIC_SLACK_*`, `SLACK_PODCAST_NOMINATION_VOTES_WEBHOOK_URL`, etc.) are **left in place** for the existing edge functions and inline calls that still use them.

### Notification trigger path

For nomination signatures, we move from the Postgres-trigger path to inline calls from the Next.js routes that insert signatures:

- `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts` — main signing route (POST).
- `pages/api/v2/add-voters.ts` — admin/seed path that bulk-creates signatures.

After a successful insert, both call `sendSlack(...)` fire-and-forget (`.catch(console.error)`) so a Slack failure cannot break the user-facing flow.

The existing `call_nomination_signature_notifications()` Postgres trigger and the `nomination-signatures-slack-notifier` edge function are **left in place untouched**. If they ever start working again, the channel will simply receive duplicates — acceptable trade-off vs. risk of changing the SQL trigger again.

### Module layout

```
lib/slack.ts                          # connection: sendSlack({ channel, blocks, text })
constants/slackChannels.ts            # typed registry: Channel.PODCAST_VOTES → "#podcast-votes-and-nominations"
utils/slackFormatters/
  primitives.ts                       # header, section, fields, divider, context, link
  nominationSignature.ts              # formatNominationSignature(input) → { text, blocks }
  index.ts                            # barrel export
```

## Components

### `lib/slack.ts`

```ts
import type { SlackBlock } from "@/utils/slackFormatters/primitives";

type SlackMessage = {
  channel: string;            // accepts Channel enum values or any "#channel-name"
  text: string;               // fallback / notification preview (required by Slack)
  blocks?: SlackBlock[];
};

export async function sendSlack(msg: SlackMessage): Promise<void>;
```

Behavior:

- Reads `SLACK_BOT_TOKEN` from `process.env`.
- POSTs to `https://slack.com/api/chat.postMessage` with `Authorization: Bearer ${token}` and `Content-Type: application/json; charset=utf-8`.
- Body: `{ channel, text, blocks }`.
- If `SLACK_BOT_TOKEN` is unset: log a warning and return (no-op). This keeps dev/preview environments quiet without throwing.
- If the POST fails or Slack returns `{ ok: false }`: log the error including Slack's `error` field; do not throw. Callers fire-and-forget.
- No retries in this iteration. Slack downtime is rare and the edge function never retried either.

### `constants/slackChannels.ts`

```ts
export const Channel = {
  PODCAST_VOTES: "#podcast-votes-and-nominations",
} as const;

export type Channel = typeof Channel[keyof typeof Channel];
```

Only one channel is registered now. New channels are added as new use cases are migrated. Free-form `"#name"` strings remain accepted by `sendSlack` for ad-hoc usage.

### `utils/slackFormatters/primitives.ts`

Typed helpers mirroring Slack Block Kit. Block types are defined locally (Slack does not publish a TypeScript SDK we currently depend on, and the existing edge functions already define equivalent types).

```ts
export type HeaderBlock = { type: "header"; text: { type: "plain_text"; text: string; emoji?: boolean } };
export type SectionBlock = {
  type: "section";
  text?: { type: "mrkdwn" | "plain_text"; text: string; emoji?: boolean };
  fields?: Array<{ type: "mrkdwn" | "plain_text"; text: string }>;
};
export type DividerBlock = { type: "divider" };
export type ContextBlock = { type: "context"; elements: Array<{ type: "mrkdwn"; text: string }> };
export type SlackBlock = HeaderBlock | SectionBlock | DividerBlock | ContextBlock;

export const header = (text: string): HeaderBlock => ...;
export const section = (markdown: string): SectionBlock => ...;
export const fields = (pairs: Array<[label: string, value: string]>): SectionBlock => ...;
export const divider = (): DividerBlock => ...;
export const context = (markdown: string): ContextBlock => ...;
export const link = (url: string, label?: string): string => `<${url}|${label ?? url}>`;
```

These map 1:1 to what the existing edge functions hand-build, so future migrations are mechanical.

### `utils/slackFormatters/nominationSignature.ts`

Recreates the message shape produced by `supabase/functions/nomination-signatures-slack-notifier/index.ts` so the new path is visually indistinguishable from the old one.

```ts
type Input = {
  record: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    display_name: string | null;
    is_public: boolean;
    comment: string | null;
    invite_code: string;
    referrer_code: string | null;
    signature_number: number;
    created_at: string;
  };
  podcast: { name: string; slug: string };
  nominee: { x_handle: string; first_name: string | null; last_name: string | null };
  signatureCount: number;
  referrerName: string | null;
  baseUrl: string;            // e.g. process.env.NEXT_PUBLIC_BASE_URL
};

export function formatNominationSignature(input: Input): { text: string; blocks: SlackBlock[] };
```

Output mirrors the existing edge function: header (different copy for first signature vs. additional), podcast + nominee fields, signature # + timestamp, signer + email, optional referrer block, optional comment block, link to nomination page, context with signature ID + invite code, divider.

Timestamps formatted in `America/Los_Angeles` (matches existing edge function).

### Wiring up vote notifications

In `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts`, after the successful insert path(s) (the file has multiple insert branches — anonymous, authenticated, etc.), add:

```ts
import { sendSlack } from "@/lib/slack";
import { Channel } from "@/constants/slackChannels";
import { formatNominationSignature } from "@/utils/slackFormatters";

// after a successful insert
sendSlack({
  channel: Channel.PODCAST_VOTES,
  ...formatNominationSignature({
    record: insertedSignature,
    podcast: { name: podcast.name, slug: podcast.slug },
    nominee: { x_handle, first_name: nominee?.first_name ?? null, last_name: nominee?.last_name ?? null },
    signatureCount: countAfterInsert,
    referrerName: referrerName ?? null,
    baseUrl: process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000",
  }),
}).catch((err) => console.error("Slack notify (nomination signature) failed:", err));
```

Same call added to `pages/api/v2/add-voters.ts` for the admin/seed path. If `add-voters` inserts in a loop, one Slack message per row (matches the trigger semantics — one notification per signature).

The supporting data (`podcast`, `nominee`, `signatureCount`, `referrerName`) must be queried in the route. The signing route already loads `podcast` and `nominee` for its main flow; `signatureCount` is a `select count(*)` on `nomination_signatures` filtered by podcast + xHandle; `referrerName` is a lookup on `invite_code = referrer_code`.

## Data Flow

```
POST /api/v2/podcasts/[id]/nominations/[xHandle]/signatures
  ├─ insert into nomination_signatures           (existing)
  ├─ Postgres trigger fires                      (existing, still broken — ignored)
  └─ sendSlack(formatNominationSignature(...))   (new, fire-and-forget)
        └─ POST https://slack.com/api/chat.postMessage
              channel: "#podcast-votes-and-nominations"
              blocks:  [...]
```

## Error Handling

- `sendSlack` never throws to its caller. All failures (missing token, network error, Slack `ok: false`) are logged via `console.error` and swallowed.
- Caller wraps the call in `.catch(console.error)` defensively (in case a future change makes `sendSlack` ever reject).
- If `SLACK_BOT_TOKEN` is unset (local dev, preview deploys without secrets), `sendSlack` no-ops with a single `console.warn` per call.

## Testing

- Unit: `formatNominationSignature` — snapshot-style tests covering first-signature header, additional-signature header, anonymous signer, named signer, with/without comment, with/without referrer.
- Unit: `lib/slack.ts` — fetch mock; verify URL, auth header, body shape, no-op on missing token, swallow on `ok: false`.
- Manual: insert a `nomination_signatures` row via the signing route in staging; confirm message appears in `#podcast-votes-and-nominations` and matches the existing edge-function output.

## Setup Tasks (out of code scope but called out)

These are ops/admin tasks needed for the change to actually deliver messages:

1. Create or update a Slack app with `chat:write` scope.
2. Install to workspace; record the `xoxb-...` bot token.
3. Invite the bot to `#podcast-votes-and-nominations` (and any future channels).
4. Add `SLACK_BOT_TOKEN` to:
   - Local `.env.local` (and `.env.local.example` as a documented var).
   - Vercel env (preview + production).
5. No Supabase secrets needed — the bot token never touches Supabase.

## Migration Path (out of scope, documented for future)

Existing edge functions and inline webhook calls can be migrated to `sendSlack` + a new formatter file each, one at a time, as motivation arises. No coordinated cutover is needed because old and new paths post to different destinations (webhook vs. bot token) — they cannot conflict mid-migration.

## Open Questions

None. All decisions confirmed with user 2026-04-28:

- Bot token over webhooks ✓
- Code-level API, no Next.js endpoint ✓
- Fix the bug by inline calls from API routes (option B), not by patching the trigger ✓
- Primitives + use-case formatters (option C) ✓
- Module locations as proposed ✓
- Fire-and-forget error handling ✓
- Only the nomination-signature formatter ships in this change ✓
