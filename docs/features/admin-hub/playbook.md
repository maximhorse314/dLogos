# Playbook: Admin Hub

Admin affordances live in the per-page Admin Hub, never inline on a page (CLAUDE.md §3 rule
12). Architecture: `docs/features/admin-hub/architecture.md`, `docs/features/admin-ops/architecture.md`.
The admin itself stays on the Pages Router for now.


## Rules

- Strictly no admin UI in client pages or components (CLAUDE.md rule 12, the engineer's rule of
  2026-10-15): admin tools live in the hub or the /admin dashboard. No edit pencils, layout editor,
  seeding entry points, pickers, feature or delete controls, admin banners, admin previews or
  admin-only views on a page. One found on a page is flagged in `tech-debt.md` ("Admin controls still
  on pages") and ported to the hub. Copying a component means stripping its admin branches. Any change
  to an admin tool needs the lead's review (`architecture-review` label).
- Build-enforced: `app/_shared/__tests__/adminOnlyInHub.test.ts` fails when a file under `app/`
  outside the hub (`app/_shared/admin/**`, the `AdminHub` island) imports an admin module (the
  hub's actions and guard, `components/admin`, `lib/admin`, `useIsAdmin`, `hubViewer`, the admin
  and manager services) or checks for an admin (`isAdmin`, `isDLogosEmail`, ...). Its allow-list,
  `adminOutsideHub.ts`, holds the hidden-page exception and the controls flagged on 2026-10-15
  (tech debt "Admin controls still on pages", AP1-AP10). Never add a flagged entry for new code;
  a port deletes its entry and its tech-debt line.
- One exception (the engineer's call, 2026-10-21, BLD-2573): a feature that is going public may ship to
  a page gated for staff and hosts during its rollout. Today that is only Rally's + on "Tag key
  catalysts". Its rules: it is gated the CLAUDE.md §3 rule 19 way, one allow list
  (`CATALYST_ADDERS`: admin, manager, host) read by the action's `guard` `role` and by the page's
  server gate (`AddCatalystGate`, which streams the control in or renders nothing); it is built as the
  public control will be, so going public is one change to the list; it is logged in `tech-debt.md`
  ("Rally's + is gated") until then. A new such exception needs the lead's review
  (`architecture-review` label).
- No `isAdmin` on a page model. The only admin behaviour on a page is seeing a hidden page
  (decided server-side, only when the page is hidden) and the hub island, which asks
  `hubAccessAction` after hydration and shows itself for `admin` or `manager`.
- Every hub read and write is a Server Action (`app/_shared/admin/{hub,milestone,seeding}Actions.ts`)
  over its feature service, imported by the hub's client modules
  (`components/admin/hub/data/serverActions.ts`, `seedClient`, `promptClient`). Each is
  `guard` → `callService` → `effects` (actions.md §2) with the caller's deep access token as `token`
  (never the identity cookie) and its former route's rate-limit key:
  - `auth: "hub"` for page tools: the token verified (`requireActor`); the per-page grant (a dLogos
    address, or a `podcast_managers` row on the page's podcast) is still the SERVICE's here, through
    the actor: `services/admin` `requireHubRole(db, { actor, podcastId })` (`forbidden` otherwise).
    Every hub service takes `{ ref, actor }` and checks it first. **Owed (CLAUDE.md §3 rule 19):** a hub
    action or service you touch moves this to the action's `guard` `role` (`allow: ["admin",
    "manager"]`) and the service drops `actor` from its grant; `hubAccessAction` becomes a server gate
    when the hub island is next touched (tech debt "Role checks still in services").
  - `auth: "admin"` for site-wide or X-posting operations (prompts edit, the share-card CTA,
    milestones, Spin): a dLogos address, checked by `guard`; milestone services check it again
    (`requireDlogosAdmin`).
  - Refusals use `HUB_MESSAGES` (`app/_shared/admin/guard.ts`) so `hubAction` shows the hub's
    sentence; `effects` words each service's own codes.
  A manager's save is row-scoped (`services/podcasts` `opsStayInPodcast`). The hub calls no route:
  custom images go straight to Storage (`prepareHubImageAction` → browser PUT → `confirmHubImageAction`).
- Every admin action is on the pipe. A hub read over another feature's service gets a thin wrapper
  in `services/admin/hub/` that checks the grant and then calls it (`hubTopics`, `hubKeyCatalysts`,
  `hubEmbeddedMedia`); the pre-pipe helpers (`authorizePage`/`authorizeHub`/`authorizeAdmin`) are gone.
- Server Actions run one at a time per client: the hub's parallel reads on open and the seeding
  modal's polls queue behind each other. Fine for one admin; batch reads into one action before
  adding a bursty one.
- A tool the hub lacks is a hub gap: record it in the admin-hub tech debt, never port it
  inline "for now".
- Caches are never invalidated (caching playbook §6): every save button says "changes appear
  within 5 minutes".

## Traps

- The hub's open state is `?hub=`, written with `history.replaceState(null, …)` (`useAdminHub`). Never pass
  `window.history.state`: it carries Next's `__NA` flag, and Next then passes the call through without
  updating `useSearchParams`, so the URL changes and the hub stays shut (found in the demo walk, 2026-10-15).
