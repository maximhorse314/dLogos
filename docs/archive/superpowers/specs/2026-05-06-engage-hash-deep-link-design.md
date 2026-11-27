# Engage Hash Deep-Link Design

Open the global Engage modal at a specific flow step when the URL ends in `#vote`, `#comment`, or `#rally`. Hash names match the registry step ids in `components/engage/registry.tsx`. The flow runs from the named step through the rest of the default flow.

## Behavior

| URL hash | Intent | startStep | Resulting flow (in stepper) |
|---|---|---|---|
| `#vote` | `START_CAMPAIGN` | `"vote"` | vote → comment → rally (recommended hidden) |
| `#comment` | `ADD_VOICE` | `"comment"` | comment → rally (recommended hidden) |
| `#rally` | `SHARE_NOMINATION` | `"rally"` | rally (recommended hidden) |

`recommended` is appended in every case via the registry's default order; it has `hideStepper: true`, so it does not appear as a stepper position but does run after the prior step finishes.

### Per-page rules

**Nomination page** (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`):
- All three hashes are honored.
- Pre-fill `initialPodcast: podcast` and `initialSpeaker: nominee` (built from page-level `nominee` data the same way the existing `openAddYourVoice` builds it).
- Scoped intents (`ADD_VOICE`, `SHARE_NOMINATION`) use `context: "${podcast.id}:${handle}"`. `START_CAMPAIGN` is shared and ignores context.

**V3PodcastPage** (`components/podcast/v3/V3PodcastPage.tsx`):
- Only `#vote` is honored.
- `#rally` and `#comment` are dropped silently (still cleared from the URL — see below).
- Pre-fill `initialPodcast: podcast` only. Speaker is unknown at this surface; the user picks one at the vote step.

### URL hash cleanup

The hash is removed from the URL **before** opening the modal, via `router.replace(asPathWithoutHash, undefined, { shallow: true })`. This means:

- The history entry the engage provider pushes inside `open()` carries a clean URL.
- Refreshing while the modal is open does not re-trigger the hash flow (the engage provider's own localStorage-based reopen still works for in-flow refreshes).
- After the modal closes (which calls `history.back()`), the user lands back on the clean URL.
- The listener fires once per mount on hash present at mount. A second visit means a fresh page load, which is a fresh mount, and re-triggers normally.

### Trigger sequencing

Each page calls a new hook, `useEngageHashTrigger(opts)`, once. The hook:

1. Reads `window.location.hash.slice(1)` on mount.
2. Validates the hash against `HASH_TO_INTENT` (defined in the hook module). Unknown hashes return.
3. Validates page-level prerequisites for that mapping (e.g. nominee required for `#rally`/`#comment`). If missing, return without modifying the URL.
4. Waits until the page's required data has hydrated. The hook accepts `enabled` (boolean) so the page can gate firing on `podcast` / `nominee` being non-null.
5. Calls `router.replace(asPathWithoutHash, undefined, { shallow: true })` to clean the URL.
6. Calls `engage.open({...})` with the resolved intent, `startStep`, `requireAuth: true`, `initialPodcast`, optional `initialSpeaker`, and the scoped `context` (when intent mode is `scoped`).
7. Sets a `useRef` guard so it cannot fire twice in the same mount.

## Architecture

### New file: `components/engage/useEngageHashTrigger.ts`

```ts
import { useEffect, useRef } from "react";
import { useRouter } from "next/router";
import { useEngageGlobal } from "@/components/engage/EngageProvider";
import { ENGAGE_INTENTS, getIntentMode, type EngageIntent } from "@/components/engage/intents";
import type { EngageStepId } from "@/components/engage/registry";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";

const HASH_TO_INTENT: Partial<Record<EngageStepId, EngageIntent>> = {
  vote: ENGAGE_INTENTS.START_CAMPAIGN,
  comment: ENGAGE_INTENTS.ADD_VOICE,
  rally: ENGAGE_INTENTS.SHARE_NOMINATION,
};

export interface UseEngageHashTriggerOptions {
  enabled: boolean;            // gate firing until page data is ready
  podcast: Podcast | null;     // required pre-fill
  nominee?: UserIdentity | null; // optional; required for comment/rally
}

export function useEngageHashTrigger(opts: UseEngageHashTriggerOptions): void {
  // ... reads location.hash, validates, clears hash, calls engage.open
}
```

The hook owns the validation + lookup table so both pages stay thin.

### Edits to `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

Add one hook call near the existing engage wiring (where `engageGlobal` is already in scope). The hook supplies `nominee` so all three hashes work.

### Edits to `components/podcast/v3/V3PodcastPage.tsx`

Add one hook call near the existing engage wiring. `nominee` is omitted (or passed as `null`), so only `#vote` triggers; the hook drops `#rally` / `#comment` and clears the hash.

### No changes to

- The engage registry (`components/engage/registry.tsx`) — `startStep` already produces "step + rest of flow" semantics via `resolveActiveSteps`.
- The engage modal or provider — `engage.open({...})` already supports every option the hook needs.
- `components/engage/intents.ts` — `ADD_VOICE` is already declared; this gives it its first caller.

## Verified behavior

- Loading `/podcasts/foo/guests/bar#rally` opens engage at rally with nominee preselected; hash is cleared.
- Loading `/podcasts/foo/guests/bar#comment` opens engage at comment; flow continues to rally and recommended.
- Loading `/podcasts/foo/guests/bar#vote` opens engage at vote (Start-a-Campaign-style full flow) with podcast and nominee preselected.
- Loading `/podcasts/foo#vote` opens engage at vote with podcast preselected; user picks a speaker at vote step.
- Loading `/podcasts/foo#rally` and `/podcasts/foo#comment` are dropped silently; hash is cleared, no modal opens.
- Closing the modal lands on the URL without a hash. Refreshing the closed page does not re-open.
- Unknown hashes (e.g. `#anything-else`) are left alone; existing scroll-to-id behavior for genuine anchor ids is unaffected because none of the codebase currently uses such hashes for engage steps.

## Out of scope

- Scroll-to-section anchor hashes are not introduced or migrated.
- New intents are not added.
- Auth-redirect flows are unchanged: `requireAuth: true` is passed so the modal already handles unauthenticated users via its existing `AuthenticationDialog`.
