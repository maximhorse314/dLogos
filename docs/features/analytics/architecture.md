# Analytics & Event Tracking

How user actions become PostHog events, and the **chokepoint pattern** that keeps
coverage structural instead of something to remember per button.

Companion docs: **[`docs/analytics-events.md`](../../analytics-events.md)** is the event
*index* (every `<feature>_v<n>:<event>` + properties); **[playbook.md](playbook.md) → Analytics &
Event Tracking** is the *rules*; this doc is the *how/why*.

## Design pillars

1. **One canonical event per concept.** A user action maps to exactly one event
   name, fired from one place — never parallel names for the same thing on
   different screens (DRY, the same single-source rule as the rest of the app).
2. **Capture at a chokepoint the action can't bypass.** There are always more
   CTAs/entry points than anyone tracks. Instead of adding capture to each
   trigger, put it where the action *physically happens* — so tracking is
   guaranteed and QA is one unit, not every button.
3. **Describe intent, not mechanics.** Callers say *what* they're doing
   (a `ShareTarget`); the chokepoint picks the event and fills the props.
4. **Enrichment is automatic.** `captureEvent` adds `user_*` identity and drops
   internal test users — never re-done per call site.

## Key considerations

- **Anonymous + authed parity.** Shares fire for signed-out users too; the guest
  recorder also writes a durable `nomination_shares` row (authed → `sharer_id`,
  anon → `sharer_email`/`anon_id`).
- **Never block the action on tracking.** Capture is fire-and-forget; a failed
  event/DB write must never stop the share/vote from happening.
- **`surface`** says *where* an action fired from. Prefer the canonical page-section
  key (the id used for page_config order/hide + scroll-to) so PostHog breakdowns
  align with real sections — see [tech-debt](../../tech-debt.md).

## Core components

| Concern | File | Role |
|--------|------|------|
| Safe capture + identity enrichment | `utils/analytics.ts` | `captureEvent` / `captureServerEvent` |
| **Event-name registry** (single source of keys) | `constants/analyticsEvents.ts` | `ANALYTICS_EVENTS` — every event name, grouped by feature; doc + the values code fires (no inline literals) |
| **Share chokepoint** (everything, one module) | `hooks/useShare.ts` | `ShareTarget` union + `useShare(target,surface,{url,text})` → `{ share, copied, canNativeShare }`. `share(platform)` does the intent/copy/native sheet, fires the `share_v1:*` event (private `recordForTarget` per entity), and writes the durable guest `nomination_shares` row (private `persistGuestShare`) — all together. |
| Enforcement | `.eslintrc.json` (no `navigator.share`), [playbook.md](playbook.md) | keep new code on the chokepoint |
| Metrics allow-list | `components/admin/metrics/metricEvents.ts` | which events the dashboard counts (imports keys from the registry) |
| Event index | `docs/analytics-events.md` | human-facing index, mirrors the registry |

The share taxonomy (`share_v1:guest_share|podcast_share|profile_share|content_share`)
and its full migration map live in the event index; the names themselves are the
`ANALYTICS_EVENTS.share.*` keys.

**`nomination_shares` is an event log** (one row per genuine share — drives the on-page
share count + per-platform breakdown), not a boolean. `persistGuestShare` writes a row on
every share; there is **no spam guard** right now, so frantic tapping floods the table. Adding
one — ideally an authoritative API-side rate-limit/dedup — is tracked in
[tech-debt](../../tech-debt.md) → Analytics.

```mermaid
flowchart TD
  subgraph UI[Any share button / CTA]
    A["share(platform)"]
  end
  A --> H["useShare hook  ← THE chokepoint"]
  H -->|mechanics| M["window.open intent / clipboard / navigator.share"]
  H -->|record| D[recordForTarget · private dispatch]
  D --> G([share_v1:guest_share])
  D --> PD([share_v1:podcast_share])
  D --> PR([share_v1:profile_share])
  D --> C([share_v1:content_share])
  D -. guest only .-> DB[(nomination_shares)]
  G & PD & PR & C --> PH[(PostHog)]
  note["A share cannot reach M without also reaching D"]
```

## Trade-offs

- **Chokepoint centralizes mechanics** → migrating a surface can subtly change its
  share text/endpoint (e.g. `twitter.com/intent/tweet` → `x.com/intent/post`). We
  accept tiny behavior normalization for guaranteed tracking + one QA surface.
- **`useShare` is React-only.** Every share surface today is a component, so the chokepoint
  is a hook. A non-React caller (none yet) would extract the private `runShare` then — YAGNI
  until one exists.
- **Lint guard is partial.** It reliably bans `navigator.share`; templated
  `window.open(intent)` URLs can't be matched by `no-restricted-syntax` without a
  custom rule (tracked in tech-debt). [playbook.md](playbook.md) carries the full ban.

## Strengths & weaknesses

- **Strength:** new share buttons are tracked by construction — you can't open a
  share without firing the event. Adding an entry point is zero analytics work.
- **Strength:** one taxonomy, one index, one dashboard allow-list — no event-name
  sprawl.
- **Weakness:** only *share* is fully centralized today. Vote/comment/boost/pledge
  capture is still per-call-site (scattered across hooks/components), so those can
  still be missed until they move to their mutation hook / API route.
- **Weakness:** some `ShareTarget`s carry `podcastId:"unknown"` (e.g. V3ShareModal,
  whose `ShareContext` has only a slug) — analytics fire but the guest DB write is
  best-effort. Tracked in tech-debt.

## Feedback & improvements

Lessons that produced this design (cross-referenced with [tech-debt.md](../../tech-debt.md)):

- The first share consolidation (BLD-2230) replaced ~30 event names but **still left
  ~6 live untracked surfaces** (V3ShareModal ×14, universal-share, episodes) — proof
  that per-call-site wiring leaks. That drove the chokepoint.
- **Next:** apply the same pattern to vote → comment → boost/pledge (centralize in
  the mutation hook / API route); a proper custom ESLint rule for `window.open`
  share intents; thread real `podcastId` into V3 `ShareContext`; adopt canonical
  section keys as `surface`. All in [tech-debt.md](../../tech-debt.md) → Analytics.
