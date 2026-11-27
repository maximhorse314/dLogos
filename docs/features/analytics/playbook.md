# Playbook: analytics (PostHog)

Every user action is captured once, at its chokepoint, with a key from
`constants/analyticsEvents.ts`; the event index is `docs/analytics-events.md`.

**Server capture (CLAUDE.md §3 rule 13; `lib/analytics/server.ts`):** a Server Action captures in its
`callService` `effects`, one line, off the response path:
`after(() => captureServerEvent(ANALYTICS_EVENTS.x.y, props))`, usually only when `r.ok`
([actions.md](../../playbooks/actions.md) §2, §5). It sends through `posthog-node` with the viewer's
PostHog distinct id (the `ph_<key>_posthog` cookie) or profile id, test users filtered. `withCapture`
is `@deprecated` (kept for the actions not yet converted). Business logic never contains a capture.
The browser keeps one lazy `posthog-js` island for `$pageview`, replay and web vitals, and `useShare`
for share intents.

## Analytics & Event Tracking (PostHog)

### MUST FOLLOW: verify user actions are captured

Whenever you build or change a feature tied to a **user action** (vote, share, sign,
submit, follow, comment, claim, …), you **must verify the action is captured in PostHog**
before considering the work done:

1. **Check first.** Confirm the action fires an event via `captureEvent()`
   (`utils/analytics.ts`). If it doesn't, it's an untracked gap — fix it.
2. **Reuse before you add.** Look in **[`docs/analytics-events.md`](../../analytics-events.md)**
   (the canonical event index, grouped by feature set) for an existing event that already
   models this action. Prefer extending it with a `surface`/`type` property over minting a
   near-duplicate. **One conceptual action = one event name, fired from one place** (DRY —
   the same single-canonical-source rule as the rest of the codebase). If the same action is
   tracked under two names in two screens, that's a divergence to collapse, not extend.
3. **If you must add one,** follow the naming convention `<feature>_v<major>:<event_snake_case>`
   and route it through a shared chokepoint where one exists (e.g. all sharing goes through
   `hooks/useShare.ts`).
4. **Name it from the constant, never inline.** Event-name keys live in
   **`constants/analyticsEvents.ts`** (`ANALYTICS_EVENTS`) — the canonical registry that is both
   documentation and the values code fires, so a typo can't mint a phantom event. Add the key
   there and pass `ANALYTICS_EVENTS.<feature>.<event>` to `captureEvent` — do **not** inline a
   `"<feature>_v…:…"` string literal. **Resolve the migration debt as you go:** if you touch a
   `captureEvent` whose event name is **not yet a key in `ANALYTICS_EVENTS`**, add it to the
   constant in that same change rather than leaving the literal (the registry only reaches full
   coverage by being filled in opportunistically — see `docs/tech-debt.md`). Sharing is already
   fully migrated.
5. **Register it.** Add the new (or changed) event to `docs/analytics-events.md` under its
   feature set **in the same change** — an event that isn't in the index doesn't exist for
   the next engineer. If it should appear on the admin metrics dashboard, also add it to the
   relevant set in `components/admin/metrics/metricEvents.ts` (which imports the keys from the
   constant).

`captureEvent` auto-enriches every event with `user_id/user_email/user_x_handle/user_username`
and suppresses internal `@dlogos.xyz` test users — don't re-implement that per call site.

> The aspirational `docs/archive/legacy/features/POSTHOG_ANALYTICS.md` (an `entity.action` dot-convention)
> was never adopted and is **superseded by `docs/analytics-events.md`**.

### MUST FOLLOW: capture at a chokepoint, not per trigger

Per-call-site capture leaks: there are always more CTAs/entry points than anyone tracks, so
some always go untracked. **Centralize the capture at a single chokepoint that an action
*cannot* be performed without** — then coverage is structural, not a thing to remember, and
QA is one unit instead of every button.

- **Sharing is fully centralized — use it.** There is **one** way to share: the **`useShare`
  hook** (`hooks/useShare.ts`). Bind a `ShareTarget` + `surface` + `url`/`text` once; render
  buttons that call `share("x")`, `share("copy_link")`, … (it also returns `copied` /
  `canNativeShare` for button state). `share(platform)` performs the action (open the X/FB/
  WhatsApp intent, copy the link, native sheet) **and** fires the `share_v1:*` event together, so
  a share literally cannot happen without tracking. Describe what's shared with a `ShareTarget`
  (`{kind: "podcast" | "guest" | "profile" | "content", …}`) and the right event is guaranteed —
  you never name an event or pick a recorder.
  - Everything lives in `hooks/useShare.ts`: the `ShareTarget` union, the per-entity
    `share_v1:*` dispatch, the durable guest `nomination_shares` write, and the mechanics — one
    module, one entry point. There is no separate recorders file to import.
  - **Do NOT** hand-roll `window.open("…/intent…")`, `navigator.share(...)`, or
    clipboard-copy-to-share in a component. The ESLint guard (`no-restricted-syntax`) flags
    these; the fix is to call `share(platform)`, never to disable the rule.
- **The same principle applies to other user actions** (vote, comment, boost/pledge, follow,
  …). The goal is one chokepoint per action — ideally the **shared mutation hook or the API
  route** — so that, e.g., vote capture lives where votes are written and every CTA inherits it
  for free. Net-new actions should be built this way; migrating the existing vote/comment/
  boost/pledge captures to their hooks/API is tracked in `docs/tech-debt.md`.
- When a **`surface`** (where the action fired from) is sent to the chokepoint, prefer the
  canonical page-section key (the same id used for page_config order/hide + scroll-to) so
  PostHog breakdowns line up with real page sections — see `docs/tech-debt.md`.
