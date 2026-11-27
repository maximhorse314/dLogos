# Short links (`/d/<alias>`)

**Status: Built, not yet merged** (branch `feature/nomination-short-links`; the migration
awaits @arnob's review, n13). Design: [2026-09-28-nomination-short-links-design.md](../../archive/superpowers/specs/2026-09-28-nomination-short-links-design.md), plan:
[2026-09-28-nomination-short-links.md](../../archive/superpowers/plans/2026-09-28-nomination-short-links.md) (t202).
Admins already made `/d/<alias>` links per page in the hub (see [admin-hub.md](../admin-hub/architecture.md)).
This feature adds an automatic, readable link for every nomination
(`/d/michael-on-joe-rogan-experience`), shares it, and prints it on the share cards.

## Design pillars

1. **One link per entity, decided in one place.** The view `share_link_aliases` picks the
   share link: the newest enabled admin alias, else the nomination's auto alias. Every
   reader (share route, vote response, card renderers) uses it.
2. **Generated where every vote passes.** A statement-level trigger on
   `nomination_signatures` mints the auto alias on a pair's first vote, whichever writer
   inserted it, and never fails the vote.
3. **The table rules out collisions.** Candidates are tried shortest first with
   `INSERT ... ON CONFLICT DO NOTHING`; the UNIQUE alias index decides.
4. **An alias outlives renames.** It stores a row reference; `/d/` derives the destination
   from current slugs (existing behaviour).
5. **Cards print what is shared.** The label rides on the card's CTA, set at the two seams
   that already resolve per-page overrides, so every surface prints the same link.

## Core components

| Concern | Files |
|---|---|
| Storage + naming + trigger + backfill | `supabase/migrations/20261007110000_nomination_short_links.sql` (`url_aliases.source`, `alias_tokens`, `nomination_alias_speaker` / `_show`, `ensure_nomination_alias`, trigger `nomination_signatures_ensure_alias`, view `share_link_aliases`, table `share_card_regen_queue`); pgTAP `supabase/tests/database/admin-hub/nomination_short_links.test.sql` |
| Redirect | `app/(standalone)/d/[alias]/page.tsx` and `proxy.ts` (a miss is a real 404) over `lib/urlAliases/resolveAlias.ts` (the pure decision) and `services/shareLinks` `findAlias`; `lib/urlAliases/destination.ts` derives the path from the profile slug (never the X handle) |
| Label + URL helpers | `lib/urlAliases/shareLink.ts` (`shareLinkLabel`, `shareLinkKey`, `shortShareUrl`) |
| Lookup | `getShareLinksAction` (`app/_shared/share/shareLinkActions.ts`) over `services/shareLinks` `getShareLinks` (a page by podcast and person id or slug, never an X handle; one read of `url_aliases` with the view's rule); one client cache `lib/urlAliases/shareLinkClient.ts` (batched, 60s TTL) behind `hooks/useShareLink.ts`; `hooks/useShare.ts` rewrites root page URLs and records `link_type`; the App Router's delegated share buttons (`app/_shared/islands/useDelegatedClicks.ts`) do the same through `resolveShareUrl`, reading the cache synchronously so a popup stays inside the click, and warm it with `warmShareLink` on idle |
| Vote response | the vote actions return `shareAlias` (`services/shareLinks` `findNominationShareAlias`, the view's rule read from the table); `app/_shared/votes/voteInBrowser.ts` seeds the client cache |
| Printed label | `CardCta.siteLabel` + `resolveSiteLabel` / `fitSiteLabel` (`lib/share-templates/shared/copy.ts`), drawn by `drawFooter`, `drawStackedFooter`, `draw-podcast-print`; the server reads it in `services/shareCards/resolve.ts` (the entity's `share_link_aliases` row, part of the image's revision, so a link change is a new image), the browser previews pass it to `applyOverridesToCandidate` (Pages `PageShareSection`, App Router `ShareCardPreview`) |
| Card re-render | The server mint (`services/shareCards`, see [share-cards.md](../share-cards/architecture.md)) prints the link on every card it draws; a link change is redrawn by the hub (below). The release-time queue job is removed (2026-10-08); `share_card_regen_queue` is left unused (tech-debt). Pixel check: `scripts/share-cards/parity.ts` |
| Admin | `components/admin/hub/sections/LinksPanel.tsx` (Auto / Shared chips, Turn off / Turn on; after a change the panel fires `regenerateShareImageAction` for the page's light og images through `components/admin/hub/storedCards.ts`, so they are drawn now) over the hub's link actions (`app/_shared/admin/hubActions.ts`) and `services/shareLinks` (`listHubLinks`, `checkHubAlias`, `createHubAlias` (a collision is `alias_taken`), `setHubAliasDisabled`, `removeHubAlias`, scoped to the page) |
| Guest shares | `recordShareAction` (`app/_shared/share/shareLinkActions.ts`, fired by `hooks/useShare.ts`) over `services/shareLinks` `recordShare`: one `nomination_shares` row per sharer, nomination and platform, keyed by the nominee's profile |

```mermaid
flowchart LR
  V[vote insert, any writer] -->|statement trigger| E[ensure_nomination_alias]
  E --> UA[(url_aliases)]
  A[admin hub Links panel] --> UA
  UA --> SV[[share_link_aliases view]]
  SV --> R["getShareLinksAction<br/>(services/shareLinks)"]
  R --> US["useShare: /podcasts/.../guests/... becomes /d/alias"]
  SV --> VR[vote response share_alias]
  R --> M["share-image generator prints dlogos.xyz/d/alias"]
  M --> S[(seo-images storage)]
  L["/d/alias"] -->|307, query kept| P[nomination page]
```

## Trade-offs

| Choice | Why | Cost |
|---|---|---|
| Naming in SQL, not TypeScript | Only a trigger covers every vote writer | Naming rules are tested with pgTAP, not jest |
| Admin link wins over auto | Admins can fix a poor auto name or run a campaign link | The shared link for a page can change; old links keep working |
| Server-side card drawing | Crawlers never run JavaScript; deleting cards to force a redraw breaks og:images | A second environment for the same draw code, guarded by a pixel-parity test |
| Label falls back to `dlogos.xyz` when too long | A shrunk URL is unreadable | Long admin aliases do not print |
| One module-level cache over a batched Server Action | The vote chokepoint seeds it outside React, and every share button rendered in a tick asks once | Server Actions run serially per client; a grid's one batch is a single call |
| No SSR priming of the link (deviation from spec §9) | The batched lookup lands about 100 ms after mount; a miss falls back to the long URL | A share tapped in the first instant sends the long URL |

## Strengths & weaknesses

**Strengths.** No vote writer can skip alias creation; collisions are impossible by
construction; one view decides the shared link everywhere.

**Weaknesses.** Naming heuristics misfire on some show names (`wtf-is`); an admin link is
the fix. Stored cards can lag behind a link change until the hub re-renders them
(or, for the vote cards, their 10-minute refresh does), and caches (bucket, X) can hold the old image for a while.

## Feedback & improvements

What the build taught:

- **A mean pixel difference can pass while a mark is missing.** The first Node render
  dropped the gold "d" of the wordmark (Skia does not draw the PNG the wordmark SVG wraps,
  g192) and still scored 2.47/255. The parity script writes `diff.png` per card; look at it.
  `nodeLoadImage` now draws a public SVG's PNG twin, pinned by a test.
- **Postgres regex greediness is set by the first quantifier.** The show-name cut starts with
  a lazy group so it stops at the FIRST separator (`Theo Von: This Past Weekend w/ ...`).
- **Generation is fire and forget**: "did the card render" is a storage check on its URL (`waitForShareImage`).
- **A redraw must never be worse than the card it replaces.** The server mint fetches every face
  and artwork again. A transient miss (429, 5xx, timeout) fails the draw instead of drawing
  initials over a good stored card; only a 404/410 draws the fallback. Each entity gets one
  loader, so its five tones share one fetch per image (`createImageLoader` in `services/shareCards/draw/render.ts`).
- **The CDN outlived a link change** while the lookup was a cached GET route (`s-maxage=60`,
  `stale-while-revalidate=300`). Since the lookup is a Server Action (2026-10-16) there is no CDN
  copy; `invalidateShareLinkCache` only clears this browser's 60-second cache.

Open follow-ups (in [tech-debt.md](../../tech-debt.md), 2026-09-28): surfaces that still print
`dlogos.xyz` because they build cards outside the seam; auto aliases for podcasts and
speakers; cache control on stored cards. (The public card upload route is retired: every card,
per-fan ones included, is drawn on the server since 2026-10-14.)
