# legacy/to-port: still needed, waiting to be ported to the App Router

**Everything here is still needed and must be ported to the App Router.** This folder is the porting
queue, not an archive (the retired code is in `../pages-router/`). Since 2026-10-13 (PR 19) there
is no Pages Router for pages: `/prototypes` and the routes below that `/admin` does not call answer
the App Router's 404. Nothing outside `legacy/` may import from here, except the /admin mount
(`__tests__/legacyBoundary.test.ts`).

## /admin is mounted as is (2026-10-20)

`/admin` runs unported, so the ops tabs are usable until each is ported:

- **The page**: `app/(app)/admin/page.tsx` renders `admin/index.tsx` inside the app shell, with
  `admin/AdminProviders.tsx` (TanStack Query and SWR with `_app`'s fetcher, for this route only). It
  is on the App Router because its components call Server Actions (sign-in, the Hub, seeding),
  which a Pages page bundles into the browser instead of calling. `next/router` was swapped for
  `next/navigation` in the seven files it reaches.
- **Its API routes**: one-line stubs in `pages/api/**` (`export { default } from "@/legacy/…"`,
  plus the route's `config` copied as is) over `api/` here and four handlers in
  `../app-router/api` (embedded-media, episodes-rss, n8n/webhook, video moderate). Only the routes
  `/admin` calls are stubbed; `pages/` holds nothing else (`legacyBoundary.test.ts`). Every call
  the admin's browser code makes is checked for a route that answers its PATH AND METHOD
  (`__tests__/app/admin/adminApiCoverage.test.ts`): a path match alone once hid POST and PATCH
  `/api/v2/podcasts`, which on develop is the public GET-only typeahead.
- **Podcast writes**: `api/v2/admin/podcasts/index.ts` (POST create, PATCH `?id=` update), moved
  from the retired `/api/v2/podcasts` handler; POST is now admins only (it had no gate). Add New
  Podcast, the pencil's pledge and boost toggles, Edit page layout and the old seeding modal call it.
- **The tests** of the stubbed routes run again from `__tests__/pages/api/**` (tests may import
  `legacy/`; the pledge suites mock the `services/pledges` modules the routes call).
- **Deleted helpers** those routes import are restored as they were into `admin-legacy/` (repo
  root), and the routes import them from there. App config reads take the Drizzle `db` now.
- **The pledge admin routes call `services/pledges`** (the Drizzle engine) for every engine
  function: refund, charge-later, close, confirm-episode, reopen, disbursements, queue, suggestions,
  organizations, settings, switches, beneficiaries. Their own steps are unchanged.
- **Offline tabs** (badged "Offline" in both tab bars, and the tab says what and why): Graphics (its
  renderers' puppeteer, Chromium and `@vercel/og` were removed) and Share cards (built on the old
  share registry; the Hub previews a page's cards); `/admin/share-cards` is not served.
- **Bulk nominations' "as current user"** votes through `castVoteAction` (its signatures route is
  retired). Its "as dLogos" mode is the `add-voters` route, as before.
- **Deploy**: `.vercelignore` uploads the parts of `legacy/` the build now imports.

Porting a tab: port its routes and components as below, delete their stubs (and any `admin-legacy/`
file nothing imports any more), then this mount once the last tab is out.

To port an item: [page.md](../../docs/playbooks/page.md) §1 and §17 for a page; the
[API playbook](../../docs/features/api/playbook.md) for a route (a service plus a Server Action, a
route handler only when nothing else can call it). Bring the item's tests back from `__tests__/`
with it, and delete its row here when it lands. Tech debt: [docs/tech-debt.md](../../docs/tech-debt.md),
"Port /admin, the prototypes and the metrics service".

Also here:

- `_app.tsx`, `_document.tsx`, `_error.tsx`: the Pages shell, reference only (the App Router has
  `app/layout.tsx`, `app/not-found.tsx` and `app/global-error.tsx`).
- `components/`: the admin's metrics tab, `PledgesAdminSection` and `PledgeObservabilityPanel`,
  moved here because they import their routes' types. The admin's and the prototypes' other
  components are still in `components/`, `hooks/` and `prototypes/` at the repo root (copy,
  then convert).
- `__tests__/`: the tests of everything here. Three live guards still read files here by path
  (`lib/pledging/__tests__/anomalyVisibility.test.ts`, `beneficiaryFreezeAgreement.test.ts` and
  `__tests__/app/api/v2/pledges/[id]/ungated-paths.test.ts`), so the admin pledge routes and the
  cancel-later route keep their money guards until they are ported. The pledge, consent,
  pledge-status and cancel-later route suites also live on as service suites
  (`services/pledges/__tests__/`): a port brings back only their HTTP cases.

## Pages

| URL | File | What it does | Linked from |
|---|---|---|---|
| `/admin` | `admin/index.tsx` | The admin dashboard: metrics, Admin Hub, KPIs, podcasts, profiles, petitions, pledges, tweets, seeding, AI tools, polls, nominations, sponsors, graphics, share cards, blog, emails and API tokens tabs | the shell's admin menus (links removed 2026-10-13) |
| `/admin/share-cards` | `admin/share-cards/index.tsx` | The share-card catalog (every stored card template) | the admin dashboard |
| `/prototypes` | `prototypes/index.tsx` | The prototypes index | the admin menu and the mobile menu (links removed 2026-10-13) |
| `/prototypes/admin-hub` | `prototypes/admin-hub.preview.tsx` | The Admin Hub on mock data (the hub itself ships on its real surfaces) (preview builds only) | the prototypes index |
| `/prototypes/conversation` | `prototypes/conversation.preview.tsx` | Conversation nomination: a hybrid of the guest nomination page and a debate (preview builds only) | the prototypes index |
| `/prototypes/debate-2` | `prototypes/debate-2.preview.tsx` | Second debate prototype, same sections as /prototypes/debate (preview builds only) | the prototypes index |
| `/prototypes/debate` | `prototypes/debate.preview.tsx` | Debate nomination with a boost stake panel (Stripe stake checkout) (preview builds only) | the prototypes index |
| `/prototypes/delphi-landing` | `prototypes/delphi-landing.preview.tsx` | The Delphi landing page, rendered bare (no app shell) (preview builds only) | the prototypes index |
| `/prototypes/dialogue-shaper` | `prototypes/dialogue-shaper.tsx` | Shape a dialogue and pledge toward it (mock data) | the prototypes index |
| `/prototypes/dialogue-wall` | `prototypes/dialogue-wall.preview.tsx` | The Dialogue Wall: every open nomination, drifting (preview builds only) | the prototypes index |
| `/prototypes/ds-simple` | `prototypes/ds-simple.tsx` | A simplified nomination design-system page | the prototypes index |
| `/prototypes/episode` | `prototypes/episode.preview.tsx` | The fan-shaped episode page (Lex Fridman x Dario Amodei) (preview builds only) | the prototypes index |
| `/prototypes/explore-nominations` | `prototypes/explore-nominations.tsx` | An explore-nominations page on mock data | the prototypes index |
| `/prototypes/fan-home-dashboard` | `prototypes/fan-home-dashboard.tsx` | The fan home 'Launchpad' dashboard | the prototypes index |
| `/prototypes/gathering` | `prototypes/gathering.preview.tsx` | Gathering: the conversation-nomination idea as an event (preview builds only) | the prototypes index |
| `/prototypes/host-studio-2` | `prototypes/host-studio-2.preview.tsx` | Host Studio v2 (fork of host-studio) (preview builds only) | the prototypes index |
| `/prototypes/host-studio-3` | `prototypes/host-studio-3.preview.tsx` | Host Studio v3 (preview builds only) | the prototypes index |
| `/prototypes/host-studio-4` | `prototypes/host-studio-4.preview.tsx` | Host Studio v4, with live production data (preview builds only) | the prototypes index |
| `/prototypes/host-studio` | `prototypes/host-studio.preview.tsx` | Host Studio: the podcaster's side of dLogos, frontend only (preview builds only) | the prototypes index |
| `/prototypes/landing` | `prototypes/landing.tsx` | A 'Nominate Guests' landing page | the prototypes index |
| `/prototypes/match` | `prototypes/match.preview.tsx` | Match: a daily deck of suggested nominations to swipe (preview builds only) | the prototypes index |
| `/prototypes/nominate` | `prototypes/nominate.preview.tsx` | The create-nomination flow in the landing prototype's design (preview builds only) | the prototypes index |
| `/prototypes/organization-detail` | `prototypes/organization-detail.tsx` | An organization detail page on mock data | the prototypes index |
| `/prototypes/organizations` | `prototypes/organizations.tsx` | An organizations index on mock data | the prototypes index |
| `/prototypes/pledge-builder` | `prototypes/pledge-builder.tsx` | A pledge builder on mock data | the prototypes index |
| `/prototypes/pledge` | `prototypes/pledge.preview.tsx` | The Pot: pledge UX added to the nomination page (preview builds only) | the prototypes index |
| `/prototypes/podcast-detail` | `prototypes/podcast-detail.tsx` | A podcast detail page on mock data | the prototypes index |
| `/prototypes/polls` | `prototypes/polls.preview.tsx` | The polls index inside the app shell (preview builds only) | the prototypes index |
| `/prototypes/saylor-on-rogan` | `prototypes/saylor-on-rogan.preview.tsx` | Sponsored nomination: 'Get Michael Saylor on JRE' (preview builds only) | the prototypes index |
| `/prototypes/signal` | `prototypes/signal.tsx` | Signal: a nomination signal page | the prototypes index |
| `/prototypes/speaker-profile` | `prototypes/speaker-profile.tsx` | A speaker profile on mock data | the prototypes index |
| `/prototypes/swipe-embed` | `prototypes/swipe-embed.tsx` | The swipe deck as an embed | the prototypes index |
| `/prototypes/test-pledge-flow` | `prototypes/test-pledge-flow.tsx` | Dev harness for the real vote-to-pledge flow | the prototypes index |
| `/prototypes/topics` | `prototypes/topics.tsx` | A topic page on mock data | the prototypes index |
| `/prototypes/v3/dwarkesh` | `prototypes/v3/dwarkesh.tsx` | 'Help Dwarkesh find his next great guest' page | the prototypes index |
| `/prototypes/v3/explore` | `prototypes/v3/explore.tsx` | The v3 explore page | the prototypes index |
| `/prototypes/v3/podcast-v3-1` | `prototypes/v3/podcast-v3-1.tsx` | The v3 podcast page, variant 1 | the prototypes index |
| `/prototypes/vision-2` | `prototypes/vision-2.preview.tsx` | The vision page for investors and advisors, v2 (preview builds only) | the prototypes index |
| `/prototypes/vision` | `prototypes/vision.preview.tsx` | The vision page for investors and advisors (preview builds only) | the prototypes index |
| `/prototypes/zeitgeist-topics` | `prototypes/zeitgeist-topics.preview.tsx` | Zeitgeist: a grid of trending topics (preview builds only) | the prototypes index |
| `/prototypes/zeitgeist-topics/[topicId]` | `prototypes/zeitgeist-topics/[topicId].preview.tsx` | Zeitgeist: one topic (preview builds only) | the prototypes index |

## API routes

152 routes. Callers are the code that calls each one; all of it waits here or in
`components/`, `hooks/` and `prototypes/`, and none of it is served. From the route ledger
(`npm run routes:ledger -- --legacy`), 2026-10-13; the seven frozen pledge routes the money hooks
name (`hooks/usePledges.ts`, `hooks/usePodcastPledge.ts`) joined on 2026-10-14; plain feedback,
hottest and recommended nominations on 2026-10-15, once the App Router's islands called their
services through Server Actions (a port calls those services too, never the route); the
nominate prototype's supporters proxy on 2026-10-15 too, once `/nominate` read its faces from
`services/nominationSupporters` (since folded into `services/votes`).

| Route | File | What it does | Callers |
|---|---|---|---|
| `/api/prototypes/dialogue-wall-nominations` | `api/prototypes/dialogue-wall-nominations.ts` | nominations for the dialogue-wall prototype | prototype: `legacy/pages-router/prototypes/dialogue-wall/components/DialogueWall.tsx` |
| `/api/prototypes/host-studio-4-prod` | `api/prototypes/host-studio-4-prod.ts` | live data for the host-studio-4 prototype | prototype: `prototypes/host-studio-4/components/prodStudio.ts` |
| `/api/prototypes/nominate-supporters` | `api/prototypes/nominate-supporters.ts` | a nomination's supporter faces, read from production, for the nominate prototype (`useNominationFans`) | legacy: `prototypes/nominate/components/fans.ts` (reached only from the retired `legacy/pages-router/prototypes/nominate`) |
| `/api/v2/activity` | `api/v2/activity.ts` | the global activity feed (votes, pledges) | legacy: `hooks/useGlobalActivity.ts`; prototype: `prototypes/fan-home/components/useFanHomeData.ts` |
| `/api/v2/add-voters` | `api/v2/add-voters.ts` | admin: add votes or voters to a nomination (single, bulk, CSV); port onto `services/votes` (`importVotes` / `addVoteAsAdmin`): `lib/voteProcessing.ts` it imports is deleted (2026-10-16) | admin: `components/admin/AddVotesForNomination.tsx`, `components/admin/BulkNominationsTool.tsx`, `components/podcast/AddVoterFromCSVDialog.tsx` +1 |
| `/api/v2/admin/api-tokens` | `api/v2/admin/api-tokens/index.ts` | admin: partner API tokens (list, create, revoke) | admin: `components/admin/ApiTokensSection.tsx` |
| `/api/v2/admin/api-tokens/[id]` | `api/v2/admin/api-tokens/[id].ts` | admin: partner API tokens (list, create, revoke) | admin: `components/admin/ApiTokensSection.tsx` |
| `/api/v2/admin/campaign-milestone-tweets/campaigns` | `api/v2/admin/campaign-milestone-tweets/campaigns.ts` | admin: campaign milestone tweets (config, templates, thresholds, history, retry) | admin: `components/admin/CampaignMilestoneTweetsSection.tsx` |
| `/api/v2/admin/campaign-milestone-tweets/config` | `api/v2/admin/campaign-milestone-tweets/config.ts` | admin: campaign milestone tweets (config, templates, thresholds, history, retry) | admin: `components/admin/CampaignMilestoneTweetsSection.tsx` |
| `/api/v2/admin/campaign-milestone-tweets/history` | `api/v2/admin/campaign-milestone-tweets/history.ts` | admin: campaign milestone tweets (config, templates, thresholds, history, retry) | admin: `components/admin/CampaignMilestoneTweetsSection.tsx` |
| `/api/v2/admin/campaign-milestone-tweets/retry/[id]` | `api/v2/admin/campaign-milestone-tweets/retry/[id].ts` | admin: campaign milestone tweets (config, templates, thresholds, history, retry) | admin: `components/admin/CampaignMilestoneTweetsSection.tsx` |
| `/api/v2/admin/campaign-milestone-tweets/templates` | `api/v2/admin/campaign-milestone-tweets/templates.ts` | admin: campaign milestone tweets (config, templates, thresholds, history, retry) | admin: `components/admin/CampaignMilestoneTweetsSection.tsx` |
| `/api/v2/admin/campaign-milestone-tweets/thresholds` | `api/v2/admin/campaign-milestone-tweets/thresholds.ts` | admin: campaign milestone tweets (config, templates, thresholds, history, retry) | admin: `components/admin/CampaignMilestoneTweetsSection.tsx` |
| `/api/v2/admin/emails` | `api/v2/admin/emails/index.ts` | admin: the emails tab | admin: `components/admin/EmailsAdminSection.tsx` |
| `/api/v2/admin/hub/access` | `api/v2/admin/hub/access.ts` | deprecated, no caller: do not port, delete | none |
| `/api/v2/admin/hub/managers` | `api/v2/admin/hub/managers.ts` | the Admin Hub inside /admin; the App Router hub already uses Server Actions over services/admin | app: `components/admin/hub/data/live.ts` |
| `/api/v2/admin/hub/notes` | `api/v2/admin/hub/notes.ts` | the Admin Hub inside /admin; the App Router hub already uses Server Actions over services/admin | app: `components/admin/hub/data/live.ts` |
| `/api/v2/admin/hub/seeding` | `api/v2/admin/hub/seeding.ts` | the Admin Hub inside /admin; the App Router hub already uses Server Actions over services/admin | app: `components/admin/hub/data/live.ts` |
| `/api/v2/admin/me` | `api/v2/admin/me.ts` | admin: the signed-in admin's profile | admin: `hooks/admin/useCurrentAdminProfile.ts` |
| `/api/v2/admin/metrics/pledges` | `api/v2/admin/metrics/pledges.ts` | admin metrics tab: the all-time pledge cards (frozen) | admin: `to-port/…/components/admin/metrics/useMetrics.ts` |
| `/api/v2/admin/milestones/config` | `api/v2/admin/milestones/config.ts` | admin: milestone posting settings, rules and templates | admin: `components/admin/MilestonesAdminSection.tsx` |
| `/api/v2/admin/milestones/rules` | `api/v2/admin/milestones/rules.ts` | admin: milestone posting settings, rules and templates | admin: `components/admin/MilestonesAdminSection.tsx` |
| `/api/v2/admin/milestones/templates` | `api/v2/admin/milestones/templates.ts` | admin: milestone posting settings, rules and templates | admin: `components/admin/MilestonesAdminSection.tsx` |
| `/api/v2/admin/nominations/by-votes` | `api/v2/admin/nominations/by-votes.ts` | admin: nomination queues (by votes, pending media and videos) | admin: `components/admin/NominationSeedingSection.tsx`, `components/admin/WhyThisMattersGeneratorSection.tsx` |
| `/api/v2/admin/nominations/media/pending` | `api/v2/admin/nominations/media/pending.ts` | admin: nomination queues (by votes, pending media and videos) | admin: `components/admin/NominationsAdminSection.tsx` |
| `/api/v2/admin/nominations/videos/pending` | `api/v2/admin/nominations/videos/pending.ts` | admin: nomination queues (by votes, pending media and videos) | admin: `components/admin/NominationsAdminSection.tsx` |
| `/api/v2/admin/petitions` | `api/v2/admin/petitions/index.ts` | admin: petitions and their email templates (the petition pages are retired) | admin: `components/admin/PetitionEditor.tsx`, `components/admin/PetitionsAdminSection.tsx` |
| `/api/v2/admin/petitions/[id]` | `api/v2/admin/petitions/[id].ts` | admin: petitions and their email templates (the petition pages are retired) | admin: `components/admin/PetitionEditor.tsx`, `components/admin/PetitionsAdminSection.tsx` |
| `/api/v2/admin/petitions/[id]/email-templates` | `api/v2/admin/petitions/[id]/email-templates/index.ts` | admin: petitions and their email templates (the petition pages are retired) | admin: `components/admin/PetitionEmailTemplatesManager.tsx` |
| `/api/v2/admin/petitions/[id]/email-templates/[templateId]` | `api/v2/admin/petitions/[id]/email-templates/[templateId].ts` | admin: petitions and their email templates (the petition pages are retired) | admin: `components/admin/PetitionEmailTemplatesManager.tsx` |
| `/api/v2/admin/pledges` | `api/v2/admin/pledges/index.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/[id]/reconcile` | `api/v2/admin/pledges/[id]/reconcile.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | none |
| `/api/v2/admin/pledges/[id]/refund` | `api/v2/admin/pledges/[id]/refund.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/beneficiaries` | `api/v2/admin/pledges/beneficiaries/index.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/disbursements` | `api/v2/admin/pledges/disbursements/index.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/disbursements/send-later` | `api/v2/admin/pledges/disbursements/send-later.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/disbursements/send-now` | `api/v2/admin/pledges/disbursements/send-now.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/nominations/[nominationKey]/charge-later` | `api/v2/admin/pledges/nominations/[nominationKey]/charge-later.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/nominations/[nominationKey]/close` | `api/v2/admin/pledges/nominations/[nominationKey]/close.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/nominations/[nominationKey]/confirm-episode` | `api/v2/admin/pledges/nominations/[nominationKey]/confirm-episode.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/nominations/[nominationKey]/reopen` | `api/v2/admin/pledges/nominations/[nominationKey]/reopen.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/nominations/[nominationKey]/unconfirm-episode` | `api/v2/admin/pledges/nominations/[nominationKey]/unconfirm-episode.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | none |
| `/api/v2/admin/pledges/observability` | `api/v2/admin/pledges/observability.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | admin: `to-port/…/components/pledges/PledgeObservabilityPanel.tsx` |
| `/api/v2/admin/pledges/organizations` | `api/v2/admin/pledges/organizations/index.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/organizations/[id]` | `api/v2/admin/pledges/organizations/[id]/index.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/organizations/[id]/image` | `api/v2/admin/pledges/organizations/[id]/image.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/organizations/import` | `api/v2/admin/pledges/organizations/import.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/organizations/search` | `api/v2/admin/pledges/organizations/search.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/queue` | `api/v2/admin/pledges/queue.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/settings` | `api/v2/admin/pledges/settings.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/suggestions` | `api/v2/admin/pledges/suggestions/index.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/pledges/suggestions/[id]/review` | `api/v2/admin/pledges/suggestions/[id]/review.ts` | admin pledges tab (frozen money operations: queue, disbursements, refunds, beneficiaries, organizations, settings, observability) | app: `hooks/usePledges.ts` |
| `/api/v2/admin/podcasts/[id]/guests/[xHandle]/share-templates/[slot]` | `api/v2/admin/podcasts/[id]/guests/[xHandle]/share-templates/[slot].ts` | deprecated, no caller: do not port, delete | none |
| `/api/v2/admin/podcasts/[id]/guests/[xHandle]/share-templates/carousel` | `api/v2/admin/podcasts/[id]/guests/[xHandle]/share-templates/carousel.ts` | deprecated, no caller: do not port, delete | none |
| `/api/v2/admin/podcasts/[id]/guests/[xHandle]/sponsor` | `api/v2/admin/podcasts/[id]/guests/[xHandle]/sponsor.ts` | admin: a nomination's sponsors | admin: `components/nomination/ManageSponsorsModal.tsx` |
| `/api/v2/admin/polls` | `api/v2/admin/polls/index.ts` | admin: the polls tab | admin: `components/admin/PollsAdminSection.tsx` |
| `/api/v2/admin/polls/[id]` | `api/v2/admin/polls/[id].ts` | admin: the polls tab | admin: `components/admin/PollsAdminSection.tsx` |
| `/api/v2/admin/polls/create` | `api/v2/admin/polls/create.ts` | admin: the polls tab | admin: `components/admin/PollsAdminSection.tsx` |
| `/api/v2/admin/polls/generate` | `api/v2/admin/polls/generate.ts` | admin: the polls tab | admin: `components/admin/PollsAdminSection.tsx` |
| `/api/v2/admin/polls/settings` | `api/v2/admin/polls/settings.ts` | admin: the polls tab | admin: `components/admin/PollsAdminSection.tsx` |
| `/api/v2/admin/seed-nomination/catalysts` | `api/v2/admin/seed-nomination/catalysts.ts` | admin: the old per-section seeding of a nomination (SeedNominationModal) | admin: `components/admin/SeedNominationModal/SeedNominationModal.tsx`; prototype: `components/nomination/NominationCatalystsSection.tsx` |
| `/api/v2/admin/seed-nomination/embedded-media` | `api/v2/admin/seed-nomination/embedded-media.ts` | admin: the old per-section seeding of a nomination (SeedNominationModal) | admin: `components/admin/SeedNominationModal/SeedNominationModal.tsx`; legacy: `components/nomination/NominationEmbeddedMediaSection.tsx` |
| `/api/v2/admin/seed-nomination/seed-comments` | `api/v2/admin/seed-nomination/seed-comments.ts` | admin: the old per-section seeding of a nomination (SeedNominationModal) | admin: `components/admin/SeedNominationModal/SeedNominationModal.tsx`; prototype: `components/nomination/NominationWhatPeopleAreSayingSection.tsx` |
| `/api/v2/admin/seed-nomination/topics-questions` | `api/v2/admin/seed-nomination/topics-questions.ts` | admin: the old per-section seeding of a nomination (SeedNominationModal) | admin: `components/admin/SeedNominationModal/SeedNominationModal.tsx`; prototype: `components/nomination/ShapeDiscussionSection.tsx` |
| `/api/v2/admin/seed-nomination/updates` | `api/v2/admin/seed-nomination/updates.ts` | admin: the old per-section seeding of a nomination (SeedNominationModal) | admin: `components/admin/SeedNominationModal/SeedNominationModal.tsx`; prototype: `components/nomination/NominationUpdatesSection.tsx` |
| `/api/v2/admin/seed-nomination/why-this-matters` | `api/v2/admin/seed-nomination/why-this-matters.ts` | admin: the old per-section seeding of a nomination (SeedNominationModal) | admin: `components/admin/SeedNominationModal/SeedNominationModal.tsx` |
| `/api/v2/admin/seed-page/category-similar` | `api/v2/admin/seed-page/category-similar.ts` | admin: the old per-section seeding of a podcast page (SeedPageModal) | admin: `components/admin/SeedPageModal/SeedPageModal.tsx`; legacy: `legacy/pages-router/components/podcast/v3/V3PodcastPage.tsx` |
| `/api/v2/admin/seed-page/clips-highlights` | `api/v2/admin/seed-page/clips-highlights.ts` | admin: the old per-section seeding of a podcast page (SeedPageModal) | admin: `components/admin/SeedPageModal/SeedPageModal.tsx`; legacy: `legacy/pages-router/components/podcast/v3/V3PodcastPage.tsx` |
| `/api/v2/admin/seed-page/deep-dives` | `api/v2/admin/seed-page/deep-dives.ts` | admin: the old per-section seeding of a podcast page (SeedPageModal) | admin: `components/admin/SeedPageModal/SeedPageModal.tsx`; legacy: `legacy/pages-router/components/podcast/v3/V3PodcastPage.tsx` |
| `/api/v2/admin/seed-page/episode-breakdown` | `api/v2/admin/seed-page/episode-breakdown.ts` | admin: the old per-section seeding of a podcast page (SeedPageModal) | admin: `components/admin/SeedPageModal/SeedPageModal.tsx`; legacy: `components/podcast/v3/FeaturedEpisodesPicker.tsx` |
| `/api/v2/admin/seed-page/prompts` | `api/v2/admin/seed-page/prompts.ts` | admin: the old per-section seeding of a podcast page (SeedPageModal) | prototype: `components/admin/SectionSeedDialog.tsx`; admin: `components/admin/SeedPageModal/SeedPageModal.tsx` |
| `/api/v2/admin/seed-page/zeitgeist` | `api/v2/admin/seed-page/zeitgeist.ts` | admin: the old per-section seeding of a podcast page (SeedPageModal) | prototype: `components/admin/SectionSeedDialog.tsx`; admin: `components/admin/SeedPageModal/SeedPageModal.tsx`; legacy: `components/podcast/v3/FeaturedEpisodesPicker.tsx`, `legacy/pages-router/components/podcast/v3/V3PodcastPage.tsx` |
| `/api/v2/admin/seeding-overview` | `api/v2/admin/seeding-overview.ts` | admin: the seeding tracker | admin: `hooks/useAdminSeedingOverview.ts` |
| `/api/v2/admin/social-feed` | `api/v2/admin/social-feed/index.ts` | admin: the campaign social feed and its moments | admin: `hooks/useCampaignSocialFeed.ts` |
| `/api/v2/admin/social-feed/config` | `api/v2/admin/social-feed/config.ts` | admin: the campaign social feed and its moments | admin: `components/admin/socialFeed/MilestoneSettingsPopover.tsx` |
| `/api/v2/admin/social-feed/draft` | `api/v2/admin/social-feed/draft.ts` | admin: the campaign social feed and its moments | admin: `components/admin/socialFeed/MomentDraftPanel.tsx` |
| `/api/v2/admin/social-feed/moments` | `api/v2/admin/social-feed/moments/index.ts` | admin: the campaign social feed and its moments | admin: `components/admin/socialFeed/AddMomentDialog.tsx` |
| `/api/v2/admin/social-feed/moments/[id]` | `api/v2/admin/social-feed/moments/[id].ts` | admin: the campaign social feed and its moments | admin: `hooks/useCampaignSocialFeed.ts` |
| `/api/v2/admin/speakers/[xHandle]/hosts-podcast` | `api/v2/admin/speakers/[xHandle]/hosts-podcast.ts` | admin: a speaker's hosted podcast and photo | admin: `components/admin/SetHostsPodcastModal.tsx` |
| `/api/v2/admin/speakers/[xHandle]/photo` | `api/v2/admin/speakers/[xHandle]/photo.ts` | admin: a speaker's hosted podcast and photo | admin: `components/nomination/ReplaceSpeakerPhotoModal.tsx` |
| `/api/v2/admin/topics/bulk` | `api/v2/admin/topics/bulk.ts` | admin: bulk-add topics; its `utils/profileResolver` is deleted (2026-10-16): port the person lookup onto `@/services/xProfiles` + `profiles` | admin: `components/admin/AddTopicsDialog.tsx`; legacy: `components/podcast/v3/BulkTopicsModal.tsx` |
| `/api/v2/admin/why-this-matters/config` | `api/v2/admin/why-this-matters/config.ts` | admin: 'why this matters' config and generation | admin: `components/admin/WhyThisMattersSection.tsx` |
| `/api/v2/admin/why-this-matters/generate` | `api/v2/admin/why-this-matters/generate.ts` | admin: 'why this matters' config and generation | admin: `components/admin/WhyThisMattersGeneratorSection.tsx`; legacy: `legacy/…/pages/podcasts/[slug]/guests/[xHandle]/index.tsx`; to-port: `to-port/…/api/v2/admin/seed-nomination/why-this-matters.ts` |
| `/api/v2/autoseed` | `api/v2/autoseed.ts` | AI auto-seed of a nomination's missing sections | prototype: `components/AtomicTopics.tsx`, `hooks/useAutoSeedMissingInfo.ts` |
| `/api/v2/batch-vote-status` | `api/v2/batch-vote-status.ts` | has this viewer voted, for a batch of nominations | prototype: `prototypes/fan-home/components/useFanHomeData.ts`, `prototypes/swipe/components/usePriorVotes.ts` |
| `/api/v2/blog/categories` | `api/v2/blog/categories/index.ts` | admin: blog categories | admin: `components/admin/BlogCategoryManager.tsx`, `hooks/useBlogCategories.ts` |
| `/api/v2/blog/tags` | `api/v2/blog/tags/index.ts` | admin: blog tags | admin: `components/admin/BlogTagManager.tsx`, `hooks/useBlogTags.ts` |
| `/api/v2/blog/upload` | `api/v2/blog/upload.ts` | admin: blog image upload | admin: `components/admin/BlogPostEditor.tsx` |
| `/api/v2/campaigns/[slug]/metadata` | `api/v2/campaigns/[slug]/metadata.ts` | admin: campaign media metadata | admin: `components/campaign/CampaignMediaManager.tsx`; legacy: `legacy/…/pages/petitions/[slug]/index.tsx` |
| `/api/v2/crowdsource-media` | `api/v2/crowdsource-media.ts` | fan-submitted media for a campaign | prototype: `components/dwarkesh/DwarkeshCommunityHighlights.tsx`; legacy: `components/petition/CrowdsourceMedia.tsx` |
| `/api/v2/embedded-media/[id]` | `api/v2/embedded-media/[id].ts` | one embedded media item (read, admin edit and delete) | prototype: `components/common/MediaCards.tsx`; admin: `components/podcast/PodcastEmbeddedMediaManager.tsx` |
| `/api/v2/embedded-media/submit` | `api/v2/embedded-media/submit.ts` | a fan submits a highlight or media link | prototype: `components/podcast/v3/SubmitHighlightModal.tsx` |
| `/api/v2/episode-activity/[profileId]` | `api/v2/episode-activity/[profileId].ts` | a profile's episode activity (saves, ratings, comments) | legacy: `components/profile/EpisodeActivitySections.tsx`; admin: `hooks/queries/useFavoriteEpisodesQuery.ts` |
| `/api/v2/episodes/my-watchlist` | `api/v2/episodes/my-watchlist.ts` | the viewer's saved episodes | prototype: `hooks/queries/useEpisodeSaves.ts` |
| `/api/v2/explore/featured-nominations` | `api/v2/explore/featured-nominations.ts` | admin: the explore page's featured nominations | admin: `components/footer/useFooterNominations.ts` |
| `/api/v2/feedbacks` | `api/v2/feedbacks.ts` | a feedback or claim inquiry (a `feedbacks` row and the team's Slack message; the App Router sends it with `app/_shared/lib/inquiries.ts`) | prototype: `components/podcast/v2/ClaimPodcastModal.tsx` |
| `/api/v2/infographic-preview` | `api/v2/infographic-preview.ts` | admin: infographic preview | admin: `components/admin/InfographicGenerator.tsx` |
| `/api/v2/kols/count` | `api/v2/kols/count.ts` | speaker count | prototype: `hooks/useKolsCount.ts` |
| `/api/v2/kols/favorites` | `api/v2/kols/favorites/index.ts` | follow or unfollow a speaker | admin: `legacy/pages-router/components/auth/OnboardingFlow.tsx`, `hooks/useKOLFavorite.ts` |
| `/api/v2/kols/favorites/[userId]` | `api/v2/kols/favorites/[userId].ts` | a user's followed speakers | admin: `hooks/queries/useFavoriteSpeakersQuery.ts`, `hooks/useKOLFavorite.ts`, `hooks/useKOLFavorites.ts` |
| `/api/v2/metrics` | `api/v2/metrics/index.ts` | admin metrics tab: PostHog metrics over HogQL (the query builders and `queryPostHog` live here) | to-port: `to-port/…/api/v2/metrics/nominations.ts`, `to-port/…/api/v2/metrics/vote-share-summary.ts`; admin: `to-port/…/components/admin/metrics/CoreCards.tsx`, `to-port/…/components/admin/metrics/useMetrics.ts`, `to-port/…/components/metrics/MetricChartDialog.tsx` |
| `/api/v2/metrics/nominations` | `api/v2/metrics/nominations.ts` | admin KPI tab: nominations momentum (database) merged with PostHog shares | admin: `components/admin/kpis/useKpis.ts`, `to-port/…/components/admin/metrics/useMetrics.ts` |
| `/api/v2/metrics/vote-share-summary` | `api/v2/metrics/vote-share-summary.ts` | admin KPI tab: the vote-to-share ratio and the nominations total | admin: `components/admin/kpis/useKpis.ts` |
| `/api/v2/newsletter/subscribe` | `api/v2/newsletter/subscribe.ts` | newsletter signup | admin: `components/footer/FooterNewsletter.tsx`; prototype: `components/ui/organisms/newsletter/NewsletterSubscription.tsx` |
| `/api/v2/nomination-boosts/mine` | `api/v2/nomination-boosts/mine.ts` | the viewer's boosts | prototype: `prototypes/fan-home/components/useFanHomeData.ts` |
| `/api/v2/nomination-shares/sharers` | `api/v2/nomination-shares/sharers.ts` | admin: who shared a nomination | admin: `to-port/…/components/admin/metrics/NominationsTakingOff.tsx` |
| `/api/v2/nominations/activity-batch` | `api/v2/nominations/activity-batch.ts` | activity for a batch of nominations | prototype: `prototypes/fan-home/components/useFanHomeData.ts` |
| `/api/v2/nominations/hottest` | `api/v2/nominations/hottest.ts` | trending nominations across every show (now `services/discovery` rankings; the App Router reads `app/_shared/lib/trending.ts`) | prototype: `hooks/useHottestNominees.ts`; to-port: `api/prototypes/dialogue-wall-nominations.ts` |
| `/api/v2/nominations/recommended` | `api/v2/nominations/recommended.ts` | nominations recommended for a fan's picks (now `services/discovery` `recommendations.ts`) | prototype: `prototypes/nominate/components/liveData.ts` |
| `/api/v2/nominations/teaser` | `api/v2/nominations/teaser.ts` | teaser nominations for cards and the footer | admin: `hooks/queries/useTeaserNominations.ts` |
| `/api/v2/oembed/reddit` | `api/v2/oembed/reddit.ts` | Reddit oEmbed proxy for media cards | prototype: `components/common/MediaCards.tsx` |
| `/api/v2/parse-rss` | `api/v2/parse-rss.ts` | admin: parse a podcast RSS feed when adding a podcast | admin: `components/podcast/AddPodcastModal.tsx` |
| `/api/v2/pledges` | `api/v2/pledges/index.ts` | a backer's own pledges (frozen; App Router pages use `loadPledgesDashboard` / `loadMyPledges`) | admin: `hooks/usePledges.ts` |
| `/api/v2/pledges/[id]` | `api/v2/pledges/[id]/index.ts` | one of a backer's pledges, with its transactions and events (frozen; App Router: `loadPledgeDetail`) | admin: `hooks/usePledges.ts`, `hooks/usePodcastPledge.ts` |
| `/api/v2/pledges/[id]/cancel-later` | `api/v2/pledges/[id]/cancel-later.ts` | revoke a pledge (frozen; App Router: `revokePledgeAction` over `revokePledge`) | admin: `hooks/usePledges.ts` |
| `/api/v2/pledges/[id]/consent` | `api/v2/pledges/[id]/consent.ts` | affirm a draft pledge's terms (frozen; App Router: `affirmPledgeConsentAction` over `affirmPledgeConsent`) | admin: `hooks/usePodcastPledge.ts` |
| `/api/v2/pledges/organizations` | `api/v2/pledges/organizations/index.ts` | the verified beneficiaries' directory (frozen) | admin: `hooks/usePledges.ts` |
| `/api/v2/podcast-favorites/[userId]` | `api/v2/podcast-favorites/[userId].ts` | a user's followed podcasts | admin: `hooks/queries/useFavoritePodcastsQuery.ts`, `hooks/usePodcastFavorites.ts`, `utils/swrKeys.ts` |
| `/api/v2/podcast-nomination-votes/count` | `api/v2/podcast-nomination-votes/count.ts` | vote count per podcast (old name; reads nomination_signatures) | admin: `components/admin/PodcastNominationsTool.tsx`, `hooks/usePodcastNominationVotesCount.ts` |
| `/api/v2/podcast-nomination-votes/nominations` | `api/v2/podcast-nomination-votes/nominations.ts` | nominations with vote counts (the admin nominations tool) | admin: `components/admin/PodcastNominationsTool.tsx`; legacy: `components/RecentVotes.tsx` |
| `/api/v2/podcasts/[id]/beneficiary` | `api/v2/podcasts/[id]/beneficiary.ts` | a nomination's beneficiary (pledge flow read; frozen) | admin: `components/podcast/pledging/useNominationBeneficiary.ts` |
| `/api/v2/podcasts/[id]/boost-checkout` | `api/v2/podcasts/[id]/boost-checkout.ts` | boost Stripe checkout session (frozen) | admin: `prototypes/nominate/components/useBoostCommit.ts` |
| `/api/v2/podcasts/[id]/boost-status` | `api/v2/podcasts/[id]/boost-status.ts` | boost checkout status (frozen) | admin: `prototypes/nominate/components/useBoostCommit.ts` |
| `/api/v2/podcasts/[id]/favorites` | `api/v2/podcasts/[id]/favorites.ts` | follow or unfollow a podcast | admin: `legacy/pages-router/components/auth/OnboardingFlow.tsx`, `hooks/usePodcastFavorite.ts`, `utils/swrKeys.ts` |
| `/api/v2/podcasts/[id]/guests/[xHandle]/sponsor` | `api/v2/podcasts/[id]/guests/[xHandle]/sponsor.ts` | a nomination's sponsors (public read; the App Router page reads them in the core bundle) | admin: `components/nomination/ManageSponsorsModal.tsx` |
| `/api/v2/podcasts/[id]/infographic` | `api/v2/podcasts/[id]/infographic.ts` | admin: podcast infographic (OG renderer) | admin: `components/admin/InfographicGenerator.tsx` |
| `/api/v2/podcasts/[id]/infographic-figma` | `api/v2/podcasts/[id]/infographic-figma.ts` | admin: podcast infographic (Figma template, headless Chromium) | admin: `components/admin/InfographicGenerator.tsx` |
| `/api/v2/podcasts/[id]/infographic-figma-topics` | `api/v2/podcasts/[id]/infographic-figma-topics.ts` | admin: topics infographic (Figma template) | admin: `components/admin/InfographicGenerator.tsx` |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/[catalystId]/rally` | `api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/[catalystId]/rally.ts` | rally behind a catalyst | prototype: `hooks/useCatalystRally.ts` |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/media/[mediaId]/moderate` | `api/v2/podcasts/[id]/nominations/[xHandle]/media/[mediaId]/moderate.ts` | admin: moderate fan media | admin: `components/admin/NominationsAdminSection.tsx` |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/comment` | `api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/comment.ts` | edit a vote's comment | prototype: `legacy/pages-router/components/podcast/v3/universal-share/StepVote.tsx`; legacy: `legacy/…/pages/podcasts/[slug]/guests/[xHandle]/index.tsx`; admin: `prototypes/nominate/components/useVoiceCommit.ts` |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/feature` | `api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/feature.ts` | admin: feature a vote's comment | admin: `hooks/useNominationSignatures.ts` |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/stats` | `api/v2/podcasts/[id]/nominations/[xHandle]/signatures/stats.ts` | vote stats for a nomination | admin: `hooks/useNominationSignatures.ts` |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/what-people-are-saying` | `api/v2/podcasts/[id]/nominations/[xHandle]/what-people-are-saying.ts` | the 'what people are saying' section | prototype: `hooks/useNominationWhatPeopleAreSaying.ts`; legacy: `legacy/…/pages/podcasts/[slug]/guests/[xHandle]/index.tsx` |
| `/api/v2/podcasts/[id]/nominations/field-counts` | `api/v2/podcasts/[id]/nominations/field-counts.ts` | per-field counts for a podcast's nominations | prototype: `hooks/useNominationFieldCounts.ts` |
| `/api/v2/podcasts/[id]/pledge` | `api/v2/podcasts/[id]/pledge.ts` | prepare a pledge: draft and SetupIntent (frozen; App Router: `preparePledgeAction` over `preparePledge`) | admin: `hooks/usePodcastPledge.ts` |
| `/api/v2/podcasts/[id]/pledge-stats` | `api/v2/podcasts/[id]/pledge-stats.ts` | a nomination's pledge stats (frozen) | admin: `components/nomination/useNominationPledgeData.ts`; legacy: `hooks/usePodcastPledgeStats.ts` |
| `/api/v2/podcasts/[id]/pledge-status` | `api/v2/podcasts/[id]/pledge-status.ts` | where a backer's pledge stands, reconciled with Stripe (frozen; App Router: `loadPledgeConfirmation`, `pledgeOutcomeAction` over `getPledgeStatus`) | admin: `hooks/usePodcastPledge.ts` |
| `/api/v2/podcasts/[id]/signatures/count` | `api/v2/podcasts/[id]/signatures/count.ts` | signature count for a podcast | prototype: `hooks/usePodcastSignaturesCount.ts` |
| `/api/v2/podcasts/count` | `api/v2/podcasts/count.ts` | podcast count | prototype: `hooks/usePodcastsCount.ts` |
| `/api/v2/profiles/[username]/activity` | `api/v2/profiles/[username]/activity.ts` | a profile's activity feed | legacy: `legacy/pages-router/components/profile/FanProfileView.tsx`, `legacy/pages-router/components/profile/KOLProfileView.tsx`; prototype: `prototypes/fan-home/components/useFanHomeData.ts` |
| `/api/v2/profiles/add-fans` | `api/v2/profiles/add-fans.ts` | admin: import fans from CSV | admin: `components/admin/AddFansFromCSVDialog.tsx` |
| `/api/v2/profiles/count` | `api/v2/profiles/count.ts` | profile count | prototype: `hooks/useProfilesCount.ts` |
| `/api/v2/prototypes/debate-stake-checkout` | `api/v2/prototypes/debate-stake-checkout.preview.ts` | Stripe stake checkout for the debate prototype (preview builds only) | prototype: `prototypes/debate/components/BoostStakePanel.tsx` |
| `/api/v2/signatures/hottest` | `api/v2/signatures/hottest.ts` | the hottest signers | prototype: `hooks/useHottestSigners.ts` |
| `/api/v2/swipe/deck` | `api/v2/swipe/deck.ts` | the swipe prototype's deck | prototype: `prototypes/swipe/components/useSwipeDeckQuery.ts` |
| `/api/v2/topics/[id]` | `api/v2/topics/[id]/index.ts` | one topic (read, edit, delete) | prototype: `hooks/useTopics.ts`, `hooks/useTopicsInfinite.ts` |
| `/api/v2/topics/[id]/comments` | `api/v2/topics/[id]/comments.ts` | a topic's comments | prototype: `hooks/useTopics.ts` |
| `/api/v2/topics/[id]/feature` | `api/v2/topics/[id]/feature.ts` | admin: feature a topic | prototype: `components/nomination/ShapeDiscussionSection.tsx`, `hooks/useTopicsInfinite.ts` |
| `/api/v2/topics/[id]/votes` | `api/v2/topics/[id]/votes.ts` | upvote a topic | prototype: `legacy/pages-router/components/podcast/v3/universal-share/StepShape.tsx`, `hooks/useTopics.ts`, `hooks/useTopicsInfinite.ts` |
| `/api/v2/topics/engagement` | `api/v2/topics/engagement.ts` | topic engagement counts | prototype: `hooks/useTopicEngagement.ts` |
| `/api/v2/topics/generate-urgent` | `api/v2/topics/generate-urgent.ts` | generate urgent topics (the zeitgeist prototype) | prototype: `to-port/…/prototypes/zeitgeist-topics.preview.tsx` |
