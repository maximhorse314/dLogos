# Analytics Events Index

The single, living index of the PostHog events we fire, **grouped by feature set**.
Use it to find an existing event before adding a new one, and to assess coverage of
a feature. This supersedes the aspirational `docs/archive/legacy/features/POSTHOG_ANALYTICS.md`
(which described a `entity.action` dot-convention the codebase never adopted).

> **MUST FOLLOW** (see [the analytics playbook → Analytics & Event Tracking (PostHog)](features/analytics/playbook.md)): whenever you
> build or change a feature tied to a **user action**, verify the action is captured in
> PostHog. If it isn't, reuse an existing event or add one **following the naming
> convention below**, and **register it in this index** under its feature set.

## Naming convention

```
<feature>_v<major>:<event_snake_case>
```

- `feature` — the feature set / namespace (`share`, `podcast`, `petition`, `campaign`, `auth`, …).
- `v<major>` — schema version of the event family; bump only on a breaking property change.
- `event` — the specific action, snake_case.

Every event is fired through `captureEvent()` (`utils/analytics.ts`), which auto-enriches
each event with `user_id`, `user_email`, `user_x_handle`, `user_username` when a user is
known, and drops events for internal `@dlogos.xyz` test users. An event fired before PostHog
has finished init (a page view on mount, on a cold load: posthog-js ignores a capture made
before init) is held and sent from `_app`'s `loaded` callback. Before 2026-09-21 those were
lost, so earlier `*:page_view` counts miss every cold load.

**Event names live in code too.** This index is the human-facing list; the machine-readable
single source of keys is **`constants/analyticsEvents.ts`** (`ANALYTICS_EVENTS`). `captureEvent`
calls must reference a key there, never an inline literal — keep the two in sync. Sharing is
fully on the constant; other feature sets migrate onto it incrementally (`docs/tech-debt.md`).

## Single canonical event per concept (DRY)

One conceptual user action = **one** event name, fired from **one** place. Don't add a
second event name for "the same thing on a different screen" — give the shared recorder a
`surface` property instead. Sharing was consolidated this way (below); follow the pattern.

---

## `share_v1:` — Sharing

All sharing goes through the **share chokepoint** — the `useShare` hook (`hooks/useShare.ts`).
`share(platform)` performs the share action AND fires the event together, so a share cannot
happen without tracking (see
[architecture/analytics-event-tracking.md](features/analytics/architecture.md)). Describe
what's shared with a `ShareTarget` (`kind: podcast | guest | profile | content`); `useShare`
(`hooks/useShare.ts` — the single source of truth) fires the right event below and, for guest
shares, writes the durable `nomination_shares` row. Never hand-roll `window.open(<intent>)` /
`navigator.share` / `captureEvent("share_v1:…")`.

Four events, one per *what is being shared*:

| Event | Fired when | Recorder | Distinguishing props |
|-------|-----------|----------|----------------------|
| `share_v1:guest_share` | Sharing a **guest / nominee** (a person nominated on a podcast) | `recordGuestShare()` | full nomination + user context |
| `share_v1:podcast_share` | Sharing a **podcast** | `recordPodcastShare()` | `podcast_id/name/slug` |
| `share_v1:profile_share` | Sharing a **speaker or fan profile** | `recordProfileShare()` | `profile_type: speaker \| fan` |
| `share_v1:content_share` | Sharing **generic content** (topic, episode, moment, media, blog, campaign) | `recordContentShare()` | `content_type` |

Common to all: `platform` (`x \| facebook \| whatsapp \| telegram \| text \| native \| copy_link \| instagram \| threads \| linkedin \| reddit \| email \| messenger \| download`), `surface`, `link_type`, `signed_in`, plus the auto user props.

`link_type` says which link the chokepoint sent: `short` when it sent the entity's `/d/<alias>` share link
(the nomination's auto link, or the newest active admin link; see [architecture/short-links.md](features/short-links/architecture.md)),
`full` when it sent the page URL it was given (no link known yet, or not the entity's own page).

`platform: "download"` is a share card saved to the device (the download button on each card in the podcast/speaker
"Share this ..." section). It carries `card_kind` (the registry image saved, e.g. `podcast.default`) and never writes a `nomination_shares` row.

**`share_v1:guest_share`** properties: `podcast_id, podcast_name, podcast_slug,
nominee_profile_id, nominee_slug, nominee_x_handle, nominee_name, vote_count, invite_code,
boost_amount_cents, platform, surface, signed_in` (+ optional `extra` per surface, e.g.
the vote-share page's `message_tone`/`message_length`). Also persisted
(`recordShareAction` → `services/shareLinks` `recordShare`) for authed + anonymous sharers, keyed by
the nominee's profile id or slug; the table still requires an X handle, so an X-less nominee has no
durable row (`docs/features/analytics/tech-debt.md`).

**`catalysts_tagged`** (number, an `extra` property on `share_v1:content_share` from the
nominate rally step, surface `nominate_prototype_rally`): how many key catalysts the fan
tagged into this share; 0 when none. No separate event for toggling a tag.

**BLD-2242 (2026-08-08): `nominee_slug` is now the primary grouping key**, not
`nominee_x_handle`. Every profile has a slug (unlike `x_handle`, optional/null for
X-less nominees), so admin metrics group/filter by it. `nominee_x_handle` is still
captured **when available** but is no longer required — `hooks/useShare.ts`'s
`ShareTarget` "guest" variant made both fields optional. Historical events before
this date only carry `nominee_x_handle`; queries that need continuity across the
cutover should fall back to it when `nominee_slug` is absent (no separate resolver
needed — the DB side already knows both identifiers per nominee, see
`get_nominations_momentum`). 5 of the 14 `kind:"guest"` call sites don't have a slug
in scope yet and are a tracked follow-up (`docs/tech-debt.md`):
`HeroShareCarousel.tsx`, `ShareNomination.tsx` (legacy), `NominationGridCard.tsx`
(`ExploreNomination` type has no slug field), `V3ShareModal.tsx` (`ShareContext`
"nominee" variant has no slug field), and the `delphi-landing` prototype's
`FeaturedNominations.tsx`.

### Surfaces firing each share event

- **`guest_share`** — nomination page share section (`surface:"page"`),
  `ShareNomination` (`surface:"legacy"`), `NominationShareModal`
  (`surface:"nomination_share_modal"`), the vote-share page
  (`legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/share.tsx`, `surface:"vote_share_page"`).
- **`podcast_share`** — `PodcastShareModalV2`, `DwarkeshShareModal`,
  `ShareDialog` (`type="podcast"`), campaign podcast nominations (`ShareCampaignNomination`).
- **`profile_share`** — campaign speaker nominations (`ShareCampaignNomination`, `type="speaker"`), and the
  speaker endgame prototype's hero Share (`app/(app)/prototypes/speakers`, `surface:"speaker_endgame_prototype"`;
  preview builds only, the route is a 404 on dlogos.xyz).
- **`content_share`** — `MediaCards` (`content_type` = media type), blog posts
  (`content_type:"blog"`), campaign spread (`content_type:"campaign"`), nomination Featured Videos
  copy-link (`content_type:"video"`, `surface:"nomination_featured_videos"`; the link is the page with
  `?video=<id>`, which opens that video).

```mermaid
flowchart LR
  subgraph UI[Share UI surfaces]
    A[Engage rally]:::g
    B[Nomination modal / page]:::g
    C[Vote-share page]:::g
    D[Podcast modals / Dwarkesh]:::p
    E[Campaign speaker]:::pr
    F[Media cards / Blog]:::c
  end
  A & B & C --> RG[recordGuestShare]
  D --> RP[recordPodcastShare]
  E --> RPr[recordProfileShare]
  F --> RC[recordContentShare]
  RG --> G([share_v1:guest_share]):::g
  RP --> P([share_v1:podcast_share]):::p
  RPr --> Pr([share_v1:profile_share]):::pr
  RC --> Cc([share_v1:content_share]):::c
  RG -. DB .-> DB[(nomination_shares)]
  classDef g fill:#fde68a; classDef p fill:#c4b5fd; classDef pr fill:#99f6e4; classDef c fill:#bfdbfe;
```

### Retired share events → canonical (migration map)

These names are **no longer emitted** (the 2026-06-21 share consolidation, BLD-2230).
They remain in the metrics allowlist (`components/admin/metrics/metricEvents.ts`) only so
the admin dashboard keeps counting historical data.

| Retired event | Replaced by |
|---------------|-------------|
| `share_v1:content_share` *(thin, nominee shares)* | `share_v1:guest_share` |
| `podcast_v1:guest_share_success` | `share_v1:guest_share` |
| `podcast_v1:guest_share_copy_link` | `share_v1:guest_share` (`platform:"copy_link"`) |
| `podcast_v1:nomination_share_click` | `share_v1:guest_share` |
| `podcast:share_x` / `_facebook` / `_whatsapp` / `_telegram` / `_copy_link` / `_native` | `share_v1:podcast_share` |
| `dwarkesh:share_x` / `_facebook` / `_whatsapp` / `_telegram` / `_copy_link` / `_native` | `share_v1:podcast_share` |
| `media_v1:media_share` | `share_v1:content_share` (`content_type` = media type) |
| `share_v1:content_share` *(ShareDialog `type=petition`)* | `petition_v1:petition_share` |
| `share_v1:content_share` *(campaign spread)* | `share_v1:content_share` (`content_type:"campaign"`) |

**Still emitted (unchanged):** `campaign_v1:spread_share`, `campaign_v1:spread_share_click`,
`campaign_v1:spread_share_copy_link`, `campaign_v1:spread_complete`,
`campaign_v1:final_share_*`, `campaign_v1:share_modal_*` (campaign **funnel** signals, now
fired *alongside* the canonical `share_v1:*` events), and the whole `petition_v1:petition_share*`
family (petitions keep their own namespace — see below).

### PostHog AI prompt — re-point insights to the new share events

Paste this into PostHog AI to update insights/dashboards after this ships:

> We renamed our share analytics events. Please update all insights, dashboards, funnels,
> and saved cohorts to use the new event names. Apply these replacements:
>
> - `share_v1:content_share` (old thin nominee/share-dialog share), `podcast_v1:guest_share_success`,
>   `podcast_v1:guest_share_copy_link`, `podcast_v1:nomination_share_click` → **`share_v1:guest_share`**
> - `podcast:share_x`, `podcast:share_facebook`, `podcast:share_whatsapp`, `podcast:share_telegram`,
>   `podcast:share_copy_link`, `podcast:share_native`, `dwarkesh:share_x`, `dwarkesh:share_facebook`,
>   `dwarkesh:share_whatsapp`, `dwarkesh:share_telegram`, `dwarkesh:share_copy_link`,
>   `dwarkesh:share_native` → **`share_v1:podcast_share`**
> - `media_v1:media_share` → **`share_v1:content_share`** (filter by `content_type` for the media kind)
> - New event **`share_v1:profile_share`** (speaker/fan profile shares; `profile_type` = `speaker` or `fan`)
> - **`share_v1:content_share`** now also carries `content_type` (`media`, `blog`, `campaign`, `topic`, `episode`, …)
>
> Useful properties on the new events: `platform`, `surface`, `signed_in`, and for
> `share_v1:guest_share`: `podcast_id`, `podcast_slug`, `nominee_x_handle`, `nominee_profile_id`,
> `vote_count`, `invite_code`, `boost_amount_cents`. For a single "all shares" metric, build an
> insight over the set `{share_v1:guest_share, share_v1:podcast_share, share_v1:profile_share, share_v1:content_share}`.
> Keep the old event names in historical/lifetime views for continuity; use the new names for any
> view from 2026-06-21 onward.

---

## `landing_v1:` — Public landing funnel

Landing navigation fires through `LandingTrackedLink`
(`prototypes/delphi-landing/components/analytics.tsx`), which records the intent
to enter a flow without claiming that its eventual action completed. Completed
nomination votes remain owned by the vote actions (`services/votes` callers); shares remain owned
by `useShare`, so neither is double-counted.

| Event | Fired from | Props | Meaning |
|---|---|---|---|
| `landing_v1:viewed` | `LandingPage.tsx` (once per mount) | `accent_variant` (`violet`\|`gold`), `hero_variant` (`cards`\|`wall`) | The public landing page loaded, including its experiment variants |
| `landing_v1:cta_clicked` | `LandingTrackedLink` | `action`, `surface`, `destination`; nomination links also include `intent`, `podcast_slug`, `nominee_x_handle`, `vote_count`; the hero's rotating "Vote now" adds `hero_element:"socket_teaser"` (`surface:"hero"`, `action:"open_nomination"`, `intent:"vote"`) | A visitor followed a landing CTA, nomination, blog, or footer link. Footer clicks (`surface` `footer` \| `footer_nomination`) come from `components/footer/*` (Pages) and `app/_shared/sections/siteFooter` (App, captured by its `FooterEffects` island), which is on every page, so they also carry `page` (the pathname the click happened on); nomination-strip chips add `element:"strip"`, constellation marks add `element:"constellation"` + `label` (the speaker or show), and the back-to-top button sends `destination:"#top"`. `/links` (`app/(standalone)/links`, captured by its `LinksEffects` island) sends `surface:"links_page"` with `action` `open_investor_deck` \| `open_host_page` \| `open_guest_page` \| `open_fan_page` \| `open_sponsor_page` \| `open_beneficiary_page` \| `open_vision` \| `book_call` \| `social` \| `open_home` |
| `landing_v1:newsletter_subscribed` | Pages footers after a successful subscribe response; App: on the server, in the `subscribeNewsletter` Server Action's `effects` once Resend accepted the address (since 2026-10-16; the island no longer fires it, and a no-JS submit counts too) | `surface:"footer"`, `outcome` (`subscribed`\|`already_subscribed`) | The subscribe endpoint accepted the request; no email address is sent to PostHog |

Key CTA actions are `start_nomination`, `explore`, `sign_in`,
`open_nomination`, `view_blog`, and `footer_navigation`. Surfaces distinguish
hero, navigation, featured carousel, live grid, blog, closing CTA, and footer.

---

## `petition_v1:` — Petitions (own namespace)

Kept separate from `share_v1:` by design (distinct funnel/insights). Share actions:

| Event | Fired when |
|-------|-----------|
| `petition_v1:petition_share` | Share a petition (buttons, share page, petition cards, ShareDialog `type=petition`) |
| `petition_v1:petition_share_after_pledge` | Share after pledging |
| `petition_v1:content_share` | Share from the signed-petition banner |
| `petition_v1:petition_sign`, `petition_v1:comment_add`, `petition_v1:petition_create`, … | other petition actions |

`platform` here uses human labels (`X (Twitter)`, `Facebook`, `WhatsApp`, `Telegram`, `Clipboard`, `Native Share`).

## `campaign_v1:` — Campaigns

Campaign **funnel** events, fired alongside the canonical `share_v1:*` events for in-campaign shares:
`spread_share`, `spread_share_click`, `spread_share_copy_link`, `spread_complete`,
`share_modal_copy`, `share_modal_select`, `share_modal_action`, `final_share_copy`,
`final_share_action`, `final_share_complete` (all carry `campaign_slug`). Plus campaign
vote/nominate/sign events (`speaker_upvoted`, `podcast_nominated`, `sign_success`, …).

## `podcast_v1:` — Podcast / nomination (non-share)

`page_view` (the /podcasts index — `ANALYTICS_EVENTS.podcasts.pageView`),
`nomination_submit_success`, `nomination_vote_toggle`, `nomination_vote_confirm` (an X sign-in claimed a profile that voted before it had an account: `app/_shared/auth/actions.ts` effects over `votes.countVotesByHandle`; props `user_id`, `x_handle`, `vote_count`, `source` — `ANALYTICS_EVENTS.podcasts.voteConfirm`),
`share_nomination_modal_view` (modal **open**, not a share), `share_button_click`
(share affordance clicked — intent, not a completed share), `comment_add`,
`favorite_toggle` (a podcast favorited: `hooks/usePodcastFavorite.ts`, and on the App Router `setPodcastFavorite` (`app/_shared/favorites/actions.ts`, server-side, behind the podcast page's star too); props `podcast_id`, `podcast_name`, `action`, `source` — `ANALYTICS_EVENTS.podcasts.favoriteToggle`), `favorite_fail` (that toggle's request failed: `hooks/usePodcastFavorite.ts` and its App Router copy `app/_shared/favorites/hooks.ts`, which also fires `favorite_toggle`; props `podcast_id`, `action`, `error`, `source` — `ANALYTICS_EVENTS.podcasts.favoriteFail`), `moment_submit_success`, `suggestion_sent` ("Suggest a podcast" on `/podcasts`, captured server-side by the browse pages' `suggestPodcast` action through `withCapture`; props `surface`, `has_url`, `has_reason` — `ANALYTICS_EVENTS.podcasts.suggested`), … (See `components/admin/metrics/metricEvents.ts`
for the sets the admin dashboard aggregates.)

## `podcasters_v1:` — For-podcasters page and claim flow

The host-facing marketing page at `/for-hosts` (`/podcasters` until 2026-10-20; the event names keep that word) and the claim flow its show
search opens. The same `ClaimModal` also opens from the podcast page's
"Is this your podcast?" banner (`components/podcast/v3/V3ClaimBanner.tsx`), which
is why `surface` carries `podcast_page_banner`. All four are registered under
`ANALYTICS_EVENTS.podcasters`.

| Key | Wire name | Fired when |
|---|---|---|
| `pageView` | `podcasters_v1:page_view` | `/for-hosts` viewed (props: `source`, `user_signed_in`, `user_id`) |
| `podcastSelected` | `podcasters:podcast_selected` | A host picks their show in "Find your show" (props: `podcast_name`, `podcast_slug`, `action` — `view_page` \| `claim`, `surface` — `find_your_show`) |
| `bookDemo` | `podcast:claim_cal_opened` | The Cal booking surface opens (props: `surface` — the page's links: `header` \| `header_mobile` \| `hero` \| `sponsors` \| `get_started` \| `close` \| `no_match` \| `search_error`; the dialog: `claim_modal` \| `podcast_page_banner`; `closing_band` on the retired delphi page) |
| `claimSubmitted` | `podcast:claim_submitted` | A claim inquiry is sent (props: `podcast_name`, `podcast_slug`, `method`, `surface` — `claim_modal` \| `podcast_page_banner`) |

**Three of these wire names predate the `<feature>_v<major>:` convention** and are
kept verbatim so the existing PostHog history stays a single series. The rename is
tracked in `docs/tech-debt.md`, not done opportunistically — renaming splits the
series. `bookDemo` intentionally covers both booking entry points via `surface`
rather than carrying two names for one action (the DRY rule above); the closing-band
CTA previously fired a separate `podcasters:book_demo_clicked`, now retired.

## `about_v1:` — About page

The about page at `/about-us`. Registered under `ANALYTICS_EVENTS.about`; fired
from `app/(standalone)/about-us/_components/islands/AboutEffects.tsx`.

| Key | Wire name | Fired when |
|---|---|---|
| `pageView` | `about_v1:page_view` | `/about-us` viewed (props: `source` — `about_page`, `user_signed_in`, `user_id`) |
| `bookCall` | `about_v1:book_call` | A Cal booking link opens (props: `surface` — `header` \| `header_mobile`); the link is in the signed-in header only (signed out the page wears the site nav) |

The section links go out as `landing_v1:cta_clicked` through the shared
chokepoint (`BrowsePageEffects`): `surface` `about_hero` (Start a nomination),
`about_cases` (View nomination on a case file, `action:"open_nomination"`, with `case`),
`about_now` (a live nomination, with `vote_count` and `quote` — `question` \| `topic` \|
`comment`; Explore every nomination), `about_team` (the Third Brain link,
`action:"open_external"`). The header's other links are untracked, as on `/for-hosts` and
`/for-guests`; so are the case-file tabs and the market's role chips, which only
change what the page shows.

## `for_guests_v1:` — For-guests page

The guest-facing page at `/for-guests`, built around finding your own speaker
page. Registered under `ANALYTICS_EVENTS.forGuests`; fired from
`app/(standalone)/for-guests/_components/islands/` (`GuestsPageEffects` and
`SpeakerFinder`).

| Key | Wire name | Fired when |
|---|---|---|
| `pageView` | `for_guests_v1:page_view` | `/for-guests` viewed (props: `source`, `user_signed_in`, `user_id`) |
| `speakerSelected` | `for_guests_v1:speaker_selected` | A guest picks a person in "Find your page" (props: `speaker_name`, `speaker_slug`, `action` — `view_page` \| `ask_show`, `surface` — `find_your_page`) |
| `bookCall` | `for_guests_v1:book_call` | A Cal booking link opens (props: `surface` — `header` \| `hero` \| `close`) |

The page's other links (the live speaker page, its nomination, "Start a
nomination" when a search finds nobody) carry `data-track-action` and go out as
`landing_v1:cta_clicked` with `surface` `for_guests_your_page` or
`for_guests_no_match`, the same chokepoint the browse pages use.

## `sponsors_v1:` — For-sponsors page

The page dLogos sends prospective sponsors, at `/sponsors`: the tiers, an
estimator over live nominations and the sponsor brief form. Registered under
`ANALYTICS_EVENTS.sponsors`; fired from
`app/(standalone)/sponsors/_components/islands/` (`SponsorsPageEffects`,
`Estimator` and `BriefForm`). The brief submission (`briefSubmitted`) is captured on the
server, in the `sendSponsorBrief` action's `effects`, once its `feedbacks` row is stored.

| Key | Wire name | Fired when |
|---|---|---|
| `pageView` | `sponsors_v1:page_view` | `/sponsors` viewed (props: `source`, `user_signed_in`, `user_id`) |
| `briefLinkClicked` | `sponsors_v1:brief_link_clicked` | A link to the brief form is clicked (props: `surface` — `header` \| `hero` \| `find` \| `tier_gold` \| `tier_silver` \| `tier_bronze`, `tier`) |
| `estimatorOpened` | `sponsors_v1:estimator_opened` | The estimator opens (props: `surface` — `hero` \| `find`) |
| `estimatorStep` | `sponsors_v1:estimator_step` | The estimator moves to a step or hands off to the brief (props: `step` — `topics` \| `budget` \| `pick` \| `result` \| `brief`, `surface`, `topics`, `budget`, `tier`, `nomination_href`) |
| `briefSubmitted` | `sponsors_v1:brief_submitted` | A sponsor brief is sent (props: `source` — `form` \| `estimator`, `tier`, `budget`, `topics_count`, `has_conversation`, `has_nomination`, `has_message`) |

## `for_beneficiaries_v1:` — For-beneficiaries page

The cause-facing page at `/for-beneficiaries`. Registered under
`ANALYTICS_EVENTS.forBeneficiaries`; fired from
`app/(standalone)/for-beneficiaries/_components/islands/` (`BeneficiariesPageEffects`
and `CampaignSim`).

| Key | Wire name | Fired when |
|---|---|---|
| `pageView` | `for_beneficiaries_v1:page_view` | `/for-beneficiaries` viewed (props: `source`, `user_signed_in`, `user_id`) |
| `bookCall` | `for_beneficiaries_v1:book_call` | A Cal booking link opens (props: `surface` — `header` \| `header_mobile` \| `hero` \| `campaign` \| `close`) |
| `emailClicked` | `for_beneficiaries_v1:email_clicked` | The contact address is clicked (props: `surface` — `close`) |
| `campaignTried` | `for_beneficiaries_v1:campaign_tried` | The campaign example is first used, once per page view (props: `control` — `ask` \| `rally` \| `voice`) |

## `podcast_form_v1:` — A podcast's own forms

A podcast event's question form (`constants/podcastEvents.ts`; first the Beyond Tomorrow live
panel, then its debate), mounted twice from one component
(`app/(app)/podcasts/[slug]/_components/panel/PanelForm.tsx`): the event's own page
(`/podcasts/<slug>/live` or `/events/<key>`) and the modal behind the podcast page's banner.
`form_key` tells the events apart.
Fired from that component after the save succeeds. Registered under `ANALYTICS_EVENTS.podcastForms`.

| Key | Wire name | Fired when |
|---|---|---|
| `submitted` | `podcast_form_v1:submitted` | A form was sent (props: `form_key`, `podcast_id`, `surface` — `page` \| `widget`, `has_question`, `question_for`, `involvement`, `has_context`) |

## `catalyst_v1:` — Catalyst card page and the champion claim

The card page at `/c/<handle>` (docs/routes/catalyst-claim.md), the act people read as "Champion it" (the
code calls it a claim), and ops' invite in the Admin Hub. A **vote** from the page is not a catalyst event: it
goes through the nominate flow (`engage_quick_vote:created`, the flow's own surface) with `referrer_code` set to
the catalyst's rally code, which is how the page counts the votes they brought. Championing also casts the
champion's own vote on each nomination it newly claims, in the claim's transaction (`services/catalysts`
`claimCatalyst` → `votes.castPublicVote`), captured in `claimCatalystAction`'s `effects`:
`engage_quick_vote:created` with `surface: "catalyst_claim"`, captured on the server. Shares go through `useShare` as a
`content` target with `contentType: "catalyst"` (`share_v1:content_share`, surface `catalyst_page`).

| Event | Fired from | Properties |
|-------|-----------|------------|
| `catalyst_v1:page_viewed` | `ClaimBar.tsx` (mount, once) | `handle`, `invite` (arrived on the `?claim` link), `claimed`, `owner`, `in_x_app` |
| `catalyst_v1:claim_started` | `ClaimBar.tsx`: "Champion this conversation", the page championing it by itself back from X, or a choice in the signed-in-as-someone-else dialog | `handle`, `path` (`oauth` / `session` / `open_in_browser` / `switch` / `link`) |
| `catalyst_v1:claim_completed` | server: `claimCatalystAction` (`app/(standalone)/c/_lib/actions.ts`) on the claim's yes | `handle`, `newly_claimed` (nominations this claim made theirs), `votes_counted` (nominations now holding their vote) |
| `catalyst_v1:claim_rejected` | server: `claimCatalystAction` on a refusal; `ClaimBar.tsx` when it asks instead of claiming (signed in as someone else) | `handle`, `reason` (the claim's error code: `sign_in` (was `x_sign_in_required` before 2026-10-16), `x_required`, `profile_missing`, `not_invited`, `rate_limited`, `internal` (was `claim_failed`); or `other_x_account` / `signed_in_other` for email or Google) |
| `catalyst_v1:vote_clicked` | "Vote with @handle" on the page | `handle`, `catalyst_id` |
| `catalyst_v1:invite_created` | server: `inviteCatalystAction` (`app/_shared/admin/catalystActions.ts`), from the Admin Hub's Catalysts (`from: hub`) or `PrepareCard.tsx` when an admin opens an invite link with the handle swapped for someone new (`from: link`) | `catalyst_id`, `handle`, `created`, `by` (`post` / `handle`), `from` (`hub` / `link`) |
| `catalyst_v1:added` | server: `addCatalystAction` (`app/_shared/share/catalystActions.ts`), the + on the share step's "Tag key catalysts" row | `catalyst_id`, `podcast_id`, `handle`, `added` (false: already listed), `surface` (`rally`) |
| `catalyst_v1:removed` | server: `removeAddedCatalystAction` (`app/_shared/share/catalystActions.ts`), the × on a pill the viewer added with the + | `catalyst_id`, `podcast_id`, `surface` (`rally`) |

## `podcast_index_v1:` — The podcast index's speaker review (/admin)

The /admin "Podcast index" tab (`components/admin/podcastIndex/*`): an admin's decisions about the
speakers the index could not settle. Each is captured on the server by its Server Action in
`app/_shared/admin/podcastIndexActions.ts` once the decision is stored (over `services/podcastIndex`).
Registered under `ANALYTICS_EVENTS.podcastIndex`.

| Event | Fired from | Properties |
|-------|-----------|------------|
| `podcast_index_v1:speaker_linked` | `linkSpeakerGroupAction`: a show's name linked to a profile from the Speakers pane, or to an existing profile from the Identities pane | `surface` (`speakers` / `identities`), `rows` (rows linked) |
| `podcast_index_v1:speaker_sent_to_identify` | `sendSpeakerToIdentifyAction`: Identify on a name | `rows` (rows now waiting on the search) |
| `podcast_index_v1:speaker_marked` | `markSpeakerGroupAction`: Not a person, Ignore, or Neither | `mark` (`not_a_person` / `ignore`), `rows` |
| `podcast_index_v1:speaker_created` | `createSpeakerFromIdentityAction`: Create a separate profile from the web identity | `rows` (rows linked to the new profile) |
| `podcast_index_v1:host_accepted` | `acceptHostSuggestionAction`: Add as host | `podcast_id`, `profile_id` |

## `spin_v1:` — Spin (`/spin`, and a page's own Spin)

The slot machine, on `/spin` and as `SpinMini` on the podcast page (the show locked) and the speaker page (the
person locked). Its **vote** is not a Spin event: it goes through the site's vote chokepoint
(the shared Server Action `castVoteAction`, captured on the server) and lands on `engage_quick_vote:created` with `surface: "spin"`, or
`"podcast_page_spin"` / `"speaker_page_spin"` from a page. Shares go through `useShare` as the nomination's `guest`
target (`share_v1:guest_share`): surface `spin_share` / `spin_reveal` on `/spin`, `<page>_spin` from a page.

| Event | Fired from | Properties |
|-------|-----------|------------|
| `spin_v1:page_view` | `SpinArena.tsx` (mount); `SpinMini.tsx` the first time the machine is **seen** (`useSeenOnce`) | `signed_in`; /spin adds `from_link` (the URL carried picks: a shared Spin); a page adds `variant: "embed"`, `surface` (`podcast_page` / `speaker_page`) |
| `spin_v1:pull` | `SpinArena.tsx` / `SpinMini.tsx`, one effect on every new pull | `trigger` (`spin` / `pass` / `suggestion` / `vote_now` / `resume`), `landing_id`, `verdict`, `lane`, `origin`, `held`; a page adds `surface` and `tier` (`real` / `researched` / `uncharted`) |
| `spin_v1:pass` | `onNo` (button and ← key) | `landing_id`, `verdict`, `lane`, `origin`; `surface` on a page |
| `spin_v1:share_open` | the share sheet opening (the share itself is `share_v1:*`) | `from` (reveal / home / after_pull; a page: reveal / vote / counted), `landing_id`, `verdict`; `surface` on a page |
| `spin_v1:lock` | `toggleLock` in `SpinArena.tsx` (the Lock under either window) | `side` (`speaker` / `show`), `locked`, `at` (`home` / `after_pull`). The lock is part of the picks, so it rides the URL |

## `swipe_v1:` — Swipe (`/swipe`, and a page's own Swipe)

One nomination at a time, on `/swipe` and as `SwipeMini` below the podcast page's leaderboard, below the speaker
page's board, and in the nomination page's rail. Every event is fired by the one controller
(`prototypes/swipe/components/useSwipeController.ts`), so all three sizes report the same way. Like Spin, its
**vote** goes through the vote chokepoint (via Spin's `castPlayVote`, the shared `castVoteAction`, server-side) and lands on `engage_quick_vote:created` with
`surface: "swipe"`, or `"<surface>_swipe"` from a page. Shares go through `useShare` as the nomination's `guest`
target (`share_v1:guest_share`), surface `swipe_share` after a vote and `swipe_preview` before one, prefixed with the
page (`podcast_page_swipe_share`) when embedded.

| Event | Fired from | Properties |
|-------|-----------|------------|
| `swipe_v1:page_view` | `SwipeApp.tsx` (once the size is known); `SwipeMini.tsx` the first time the deck is **seen**; `OnboardingSwipe.tsx` when onboarding's last step deals its deck | `signed_in`, `deck_size`, `variant` (`compact` / `full` / `embed`), `surface` (`onboarding` adds `matched`, the rooms matched to the fan's picks) |
| `swipe_v1:skip` | `onDecide`: swipe left, the X button, or ← | `nomination_id`, `position`, `votes`, `variant`, `surface` |
| `swipe_v1:rewind` | `rewind`: the undo button or Z | `nomination_id`, `direction`, `vote_status`, `variant`, `surface` |
| `swipe_v1:room_open` | `openDetail`: a tap on the card or ↑ | `nomination_id`, `votes`, `variant`, `surface` |
| `swipe_v1:share_open` | `openShare` (the share itself is `share_v1:*`) | `nomination_id`, `from` (card / pill / milestone / end), `voted`, `variant`, `surface` |
| `swipe_v1:filter` | `pickFilter` | `sort`, `domain`, `variant`, `surface` |
| `swipe_v1:shuffle` | `startShuffle`: the shuffle button or Space | `from_id`, `landed_id`, `remaining`, `variant`, `surface` |

### Spin against Swipe on a page

Both modules sit on the same podcast and speaker pages, so they are compared on the same visitors. In PostHog:
seen = `spin_v1:page_view` / `swipe_v1:page_view` with `variant = embed`, broken down by `surface`; played =
`spin_v1:pull` / `swipe_v1:skip` + votes; voted = `engage_quick_vote:created` where `surface` is
`podcast_page_spin`, `podcast_page_swipe`, `speaker_page_spin` or `speaker_page_swipe`.
Votes per seen module is the number to compare.

## `nomination_video_v1:` — Fan clips on a vote

| Event | Fired from | Properties |
|-------|-----------|------------|
| `nomination_video_v1:uploaded` | server: `confirmMediaUploadAction` (`app/_shared/media/actions.ts`), which `lib/nominate/voiceUpload.ts` calls once the bytes are on Mux, so every recording surface inherits it; captured only for the viewer's own take (since 2026-10-16; was a browser capture) | `surface` (`spin` / `nominate`), `media_type`, `podcast_id` |

## `polls_v1:` — Polls

LLM-generated polls attached to a real nomination, speaker or podcast. Voting is
captured at the **`app/_shared/sections/polls/islands/usePollVote.ts` → `votePoll` Server Action chokepoint**
(`app/_shared/sections/polls/actions.ts`, `withCapture` on the server), so every surface (index
card, `/polls/[slug]` permalink, podcast-page inline form, rail strip) inherits
capture and a vote cannot be recorded without the event.

| Event | Fired from | Properties |
|-------|-----------|------------|
| `polls_v1:page_view` | `legacy/pages-router/components/polls/PollsIndex.tsx` | `source`, `user_signed_in`, `user_id` |
| `polls_v1:poll_view` | `legacy/pages-router/components/polls/PollDetail.tsx` (permalink) | `poll_id`, `poll_slug`, `subject_type`, `kind`, `archetype` |
| `polls_v1:voted` | the `votePoll` Server Action (`app/_shared/sections/polls/actions.ts`, via `islands/usePollVote.ts`; chokepoint) | `poll_id`, `poll_slug`, `option_id`, `kind`, `archetype`, `subject_type`, `surface`, `signed_in` |

`polls_v1:voted` fires **only when the server records the vote** (`recorded:
true`), so a double-submit does not inflate the count the way a click-side
capture would. Sharing a poll goes through `useShare` as a `content` target with
`contentType: "poll"`, so it lands on `share_v1:content_share` rather than a
poll-specific event.

## `episode_v1:` — Episodes

| Event | Fired from | Props | Meaning |
|---|---|---|---|
| `episode_v1:save_toggled` | `hooks/queries/useEpisodeSaves.ts` (mutation chokepoint — every surface inherits it); on the App Router pages, the shared Server Action `setEpisodeSave` (`app/_shared/episodes/actions.ts`, behind every page's `action("episode-save")`, captured on the server in its `effects`) | `episode_id`, `kind` (`favorite`\|`watchlist`), `active`, `surface` (`episode_card`\|`episode_hero`\|`podcast_featured_episode`\|`profile_shelf`; the list is `EPISODE_SAVE_SURFACES`) | User toggled an episode save |
| `episode_v1:transcript_expanded` | `components/episode/EpisodeTranscriptSection.tsx` (first expand of the section header) | `episode_id` | User expanded the episode-page transcript section for the first time (fires once per mount) |
| `episode_v1:ask_submitted` | the episode page's `askEpisode` Server Action, on the server (each question submit, answered or not) | `episode_id` | User asked a question in the "Ask the episode" DeepSeek Q&A |
| `episode_v1:comment_reported` | the episode page's `reportComment` Server Action (`effects`, on success) | `comment_id` | User reported a discussion comment for moderation |
| `episode_v1:rating_submitted` | the episode page's `rateEpisode` Server Action (`effects`, on success) | `episode_id`, `stars`, `has_review` | User rated an episode |
| `episode_v1:comment_posted` | the episode page's `postComment` Server Action (`effects`, on success) | `episode_id`, `is_reply`, `has_timestamp` | User posted a discussion comment or reply |
| `episode_v1:comment_liked` | the episode page's `setCommentLike` Server Action (`effects`, on success) | `comment_id`, `active` | User added or removed a heart on a discussion comment |

Moment/clip shares are NOT a new event — they fire `share_v1:content_share` with
`contentType: "clip"` through `hooks/useShare.ts`.

## `web_people_search_v1:` — Web people search (general-purpose nominations PR 3)

Fans who type a name that isn't already on dLogos get a live web-search "From the web"
section (engage vote picker + `SearchOverlay`); selecting a result creates a `profiles`
row they can then vote for. Both events are captured at **TanStack chokepoints** in the
data hooks — never per-CTA — so every entry point (engage picker, search overlay) inherits
tracking for free.

| Event | Fired from | Props | Meaning |
|---|---|---|---|
| `web_people_search_v1:performed` | `hooks/queries/useWebPeopleSearch.ts` **inside `queryFn`** (counts network hits only — cache/session replays don't re-fire) | `query`, `surface` (`engage_picker`\|`search_overlay`\|`admin_hosts` — the admin Podcast Hosts picker), `result_count`, `cached`, `provider` (`anthropic`\|`openai` A/B) | A web search actually hit the API |
| `web_people_search_v1:nominee_created` | On the server, only when a row was really created: `mintWebPersonAction` (`app/_shared/search/actions.ts`, the search panel and the Pages/admin `useCreateNomineeFromWeb` hook) and `castVoteAction` for the nominate flow's mint at the vote (`captureServerEvent`, `surface: nominate_flow`). The parked prototype `lib/nominate/commit.ts` still fires it in the browser | `surface`, `person_key`, `has_x_handle` | A web result became a `profiles` row |

Keys live in `constants/analyticsEvents.ts` under `ANALYTICS_EVENTS.webPeopleSearch`
(`performed` / `nomineeCreated`).

## `nominations_v1:` — Nominations (the index, favorites, the flow's Shape step)

Users favorite nominations (a `(podcast, nominee)` pair). Votes auto-favorite
**server-side** in the signatures POST route — that path is not separately tracked
(the vote event already captures the action); only the explicit user toggle fires.

| Event | Fired from | Props | Meaning |
|---|---|---|---|
| `nominations_v1:page_view` | `app/(app)/nominations/page.tsx` → `BrowsePageEffects` (mount, once) | `source` (`page:nominations`), `user_signed_in`; `captureEvent` adds the user | The /nominations index viewed |
| `nominations_v1:vote_comment_saved` | `app/(standalone)/nominate/_lib/actions.ts` `saveVoteCommentAction`, on the server (`withCapture`) | `podcast_id`, `nominee_slug`, `variant` (`voice`\|`pledge`\|`boost`), `surface` (`nominate_flow`) | A fan's words saved on their existing vote (the flow's Shape step for a voted or voice entry, or after a pledge or boost) |
| `nominations_v1:favorite_toggle` | App Router: the nomination page's star and the profile page's remove, both Server Actions with `withCapture` (`hooks/useNominationFavorite.ts` on the retired Pages pages) | `action` (`add`\|`remove`), `podcast_id`, `nominee_identifier` (slug-or-handle), `source` (`nomination_section_nav`\|`profile_favorites`) | Favorite added/removed |
| `nominations_v1:shuffle` | `prototypes/nominate/components/PairStage.tsx` (`runShuffle`, the one handler behind the pair stage's Shuffle button on the landing hero, `/explore`, `/nominate` and the modal) | `surface` (`landing_hero`\|`explore_hero`\|`nominate_flow`), `locked_speaker`, `locked_show` | Shuffle pressed: the sockets flicker and land on a random speaker/show from the rails. The vote it may lead to is `engage_quick_vote:created` |
| `nominations_v1:champion_hub_open` | `legacy/pages-router/components/nomination/ChampionHub.tsx` (`trackChampionHubOpen`, called by the nomination page's one open handler for both entry points) | `surface` (`rail_card`\|`progress_banner`), `podcast_id` | The Champion Hub modal opened. Each act inside it fires its own event at its own chokepoint (`engage_quick_vote:created`, `share_v1:*` with `surface=champion_hub`, boost, pledge) |
| `nominations_v1:welcome_view` | `components/nomination/welcome/welcomeAnalytics.ts` (`trackWelcomeView`, called by the nomination page's landing gate and by `usePageWelcome` on the podcast and speaker pages) | `page` (`nomination`\|`podcast`\|`speaker`), `source` (`first_visit`\|`ref`\|`utm`\|`forced`), `stage` (`empty`\|`early`\|`active`), `variant` (`classic`\|`mascot`, the design shown: half of browsers draw each and keep it; `source=forced` is a `?welcome=1`/`2` review), `podcast_id` (nomination, podcast) or `profile_id` (speaker), `vote_count`, `has_inviter` (nomination only) | The welcome modal opened: first visit to a nomination in this browser or a shared-link arrival once per session; the first podcast page or first speaker page this browser opens |
| `nominations_v1:welcome_action` | `components/nomination/welcome/welcomeAnalytics.ts` (`trackWelcomeAction`, the modal's `onAction`) | `page`, `action` (`vote`\|`nominate`\|`board`\|`ask`\|`voice`\|`share`\|`explore`\|`dismiss`), `source`, `stage`, `variant`, `podcast_id` or `profile_id` | What the visitor chose in the welcome modal. The act itself fires its own event (`engage_quick_vote:created`, `share_v1:*`, …) |

Keys: `ANALYTICS_EVENTS.nominations.favoriteToggle`, `ANALYTICS_EVENTS.nominations.shuffle`, `ANALYTICS_EVENTS.nominations.championHubOpen`, `ANALYTICS_EVENTS.nominations.welcomeView`, `ANALYTICS_EVENTS.nominations.welcomeAction`.

| Event | Fired from | Props | Meaning |
|---|---|---|---|
| `nominations_v1:topic_upvote` | App Router nomination and podcast pages — `toggleTopicVote` (`app/_shared/lib/topicActions.ts`), captured on the server (`withCapture`) | `action` (`add`|`remove`), `topic_id`, `surface` (`nomination_page`|`podcast_page`) | Topic/question upvote toggled |
| `nominations_v1:catalyst_rally` | App Router nomination page — the `catalyst-rally` click (`rallyCatalyst`), captured on the server in the rally's `effects` (`captureServerEvent`, after `services/catalysts` `recordRally`) | `catalyst_id`, `podcast_id` | Fan rallied behind a Key Catalyst |

Keys: `ANALYTICS_EVENTS.nominations.topicUpvote` / `.catalystRally`. The Pages route does not fire these yet (see `docs/tech-debt.md`).

## `pledges_v1:` — Pledging

A fan backs a nomination with a conditional pledge: the card is saved now and charged
only if the episode is confirmed. All four events go through **one** chokepoint,
`lib/pledging/commitPledge.ts`, which orders the money calls. A pledge cannot be
prepared, confirmed, left confirming or refused without passing through that module,
so coverage is structural rather than per entry point. **Never fire these from a call
site.**

**On the server in the nominate flow (2026-10-13).** The flow's pledge step hands the chokepoint
Server Actions (`app/(standalone)/nominate/_lib/moneyActions.ts`) and sets `serverCaptured`:
`prepared` and `refused` (`prepare`) come from `preparePledgeAction`, `refused` (`consent`) from
`affirmPledgeConsentAction`, `committed` and `refused` (`confirmation`) from `pledgeOutcomeAction`,
all `$lib_source: server`. The outcomes only the browser sees (`refused` with `card`,
`consent-missing` or a consent call that never answered; `pending` with `verified`) reach the
server through `notePledgeOutcomeAction`, which captures them with the pair it resolves. The
Pages surfaces still capture in the browser. `surface` stays `nominate_page`.

Greenfield as of P5: there was no pledge namespace and no `captureEvent` anywhere
under `lib/pledging/`, so these names follow the convention exactly and no prior
PostHog series has to be kept intact. (The `petition_v1:petition_share_after_pledge`
literal further down is petition-era and unrelated.)

| Event | Fired from | Props | Meaning |
|---|---|---|---|
| `pledges_v1:prepared` | `preparePledgeAttempt` | `podcast_id`, `nominee_slug`, `x_handle?`, `amount_cents`, `is_public`, `surface` | A SetupIntent exists and the fan is at the payment form |
| `pledges_v1:committed` | `commitPledge` | the above, plus `pledge_id`, `fee_cents`, `earmark_cents`, `conditional_status` | The pledge is confirmed |
| `pledges_v1:pending` | `commitPledge` | the above, plus `pledge_id` | The card is saved and the confirmation has not landed yet |
| `pledges_v1:refused` | `preparePledgeAttempt` / `commitPledge` / `capturePledgeRefused`; the per-pledge screens' `retryPledgeChargeAction` / `prepareCardUpdateAction` (server) | the above, plus `reason` (`prepare`\|`consent`\|`consent-missing`\|`card`\|`confirmation`\|`retry`\|`card_update`), `error_code?` (the refusal's registry code, `lib/errors/pledging.ts`, e.g. `pledging_closed`, `pledge_vote_required`, `charge_already_settled`); the screens send `pledge_id` + `surface` (`pledge_complete` / `pledge_update_card`) | Something stopped the pledge |
| `pledges_v1:revoked` | `revokePledgeAction` (`app/(app)/pledges/_lib/actions.ts`, server, `withCapture`) | `pledge_id`, `podcast_id`, `outcome` (the returned row's `status/conditional_status`: a charge in flight leaves it live), `surface: "pledges_dashboard"` | The backer revoked (or asked to revoke) a pledge on the dashboard |
| `pledges_v1:renewed` / `reaffirmed` / `reactivated` | `affirmPledgeAction` (same file, server) | `pledge_id`, `surface: "pledges_dashboard"` | The backer confirmed the renewal panel's terms and the write landed |
| `pledges_v1:retry_prepared` | `retryPledgeChargeAction` (same file, server) | `pledge_id`, `surface: "pledge_complete"` | A declined charge's retry has its PaymentIntent (claimed, not charged: the webhook records the outcome) |
| `pledges_v1:card_update_prepared` | `prepareCardUpdateAction` (same file, server) | `pledge_id`, `surface: "pledge_update_card"` | A replacement card's SetupIntent exists; nothing is charged |

Two of them exist for reasons worth keeping:

- **`pending` is not a failure.** The webhook is what confirms a pledge and it is
  asynchronous, so a lagging confirmation used to be reported to the fan as a failed
  pledge with the same submit button offered again. This event is what makes that lag
  measurable instead of indistinguishable from a decline.
- **`refused` is expected traffic in P5, not an error signal.** `pledge_saving_enabled`
  ships false, so nearly every real attempt refuses. A funnel counting only successes
  would read as "nobody pledges" rather than "pledging is switched off".

Keys: `ANALYTICS_EVENTS.pledge.*`. Dashboard set: `PLEDGE_EVENTS` in
`components/admin/metrics/metricEvents.ts`, kept OUT of `SHAPING_EVENTS` on purpose —
a pledge is a money action, and folding it in would silently change every existing
shaping number.

## `boosts_v1:` — Boosting

A fan pays for promotion of a nomination (Stripe embedded Checkout, charged today). Captured on
the server by the nominate flow's boost actions (`app/(standalone)/nominate/_lib/moneyActions.ts`);
the nomination page's hosted-checkout boost card does not capture yet (`docs/features/analytics/tech-debt.md`).

| Event | Fired from | Props | Meaning |
|---|---|---|---|
| `boosts_v1:checkout_started` | `startBoostCheckoutAction` (`withCapture`) | `podcast_id`, `nominee_slug`, `x_handle?`, `amount_cents`, `boost_id`, `surface` (`nominate_page`) | A pending boost row and its Checkout Session exist |
| `boosts_v1:paid` | `boostStatusAction`, the first look that reads `paid` | the above | The webhook recorded the boost as paid and the flow read it (the flow stops polling then, so once per boost) |

Keys: `ANALYTICS_EVENTS.boost.*`.

## Other feature sets (key events)

- **`engage_quick_vote:` / `quick_vote:`** — `created` (dominant vote event). Now keyed
  from the constant (`ANALYTICS_EVENTS.engage.quickVoteCreated` — the literal
  `engage_quick_vote:created` is a pre-convention legacy name, kept verbatim for PostHog
  continuity). Fired once from the engage chokepoint
  (`lib/nomination/postNominationSignature.ts`). PR 3 added an **optional `source` prop**
  (currently only `"web_search"`, set when the voted nominee was discovered via web search —
  sourced from a transient `discovery_source` on `UserIdentity`); absent for ordinary votes.
  An **optional `surface` prop** names where the vote was cast when the caller passes one
  (`SignatureRequestOptions.surface`; today only `"spin"`); absent for every other caller.
  **On the server since the vote pilot (architecture revision PR 2, 2026-10-16):** every App Router
  vote is captured in its action's `effects` over `services/votes`: `castVoteAction`
  (`app/_shared/votes/actions.ts`) with `surface` (`nominate_flow`, `spin`, `swipe`, the page play
  surfaces, `onboarding_deck`, `oauth_resume`), `podcast_id`, `nominee_slug`, `x_handle` when the
  nominee has one, and `already_signed`; the vote a pledge or boost stands on
  (`castBackingVoteAction`) adds `variant` (`pledge`\|`boost`); the champion's vote has
  `surface: "catalyst_claim"`. `postNominationSignature` is left to the legacy components and
  prototypes. The onboarding deck and the vote resumed after an X or Google sign-in captured in
  the browser before (no `surface`); they are now `onboarding_deck` and `oauth_resume`.
  **BLD-2242 (2026-08-08):** the property captured under the key `x_handle` is renamed to
  `nominee_slug` — the value is unchanged (`speakerIdentifier()` was already slug-first), so
  historical events captured under the old key line up with new ones with no fragmentation.
  A genuine `x_handle` is now captured separately, only when the profile actually has one.
- **`speakers_v2:`** — `page_view` (the /speakers index — `ANALYTICS_EVENTS.speakers.pageView`).
  **`speakers_v1:suggestion_sent`** — "Add a speaker" on `/speakers`, captured server-side by the
  browse pages' `suggestSpeaker` action in its `effects` once the suggestion's `feedbacks` row is
  stored (props `surface`, `handles`, `has_reason` — `ANALYTICS_EVENTS.speakers.suggested`).
- **`feedback_v1:submitted`** — the shell's Feedback dialog sent (`ANALYTICS_EVENTS.feedback.submitted`,
  added 2026-10-16; the dialog was untracked). Captured on the server in `sendFeedback`'s `effects`
  (`app/(app)/_components/shell/islands/shellActions.ts`) once its `feedbacks` row is stored; props
  `attachments` (count) and `signed_in`. No comment text or file names.
- **`profile_v1:`** — profile pages (`/profiles/[username]`, both views), keyed from
  `ANALYTICS_EVENTS.profile`: `details_view` (a signed-in visitor viewed the profile; props
  `profile_username`, `profile_type` = the rendered view, `profile_id`, `profile_x_handle`,
  `is_own_profile`), `profile_tab_click` (the fan view's Activity / Comments switch; props
  `profile_id`, `tab_id`, `is_own_profile`). `donate_to_campaign:click`
  (`ANALYTICS_EVENTS.profile.donateToCampaign`) — the one speaker hero's "Donate to Campaign"
  CTA. Favoriting a speaker is `speakers_v1:favorite_toggle`. `updated`
  (`ANALYTICS_EVENTS.profile.updated`, added 2026-10-16): a fan saved their own profile, captured on the
  server in `updateOwnProfile`'s `effects` (`app/_shared/profile/actions.ts`); props `surface`
  (`settings`, `onboarding`, `vote_form`) and `fields` (the names changed, never their values).
- **`auth_v1:`** — keyed from `ANALYTICS_EVENTS.auth`, captured on the server since 2026-10-16 in
  the sign-in Server Actions' `effects` (`app/_shared/auth/actions.ts`), no longer in the callbacks:
  `signup_success` (`signupSuccess`, only a sign-in that made the account: a new profile, or a
  reserved one adopted by X; the signup metric), `signin_success` (`signinSuccess`, added
  2026-10-16: a sign-in to an account that existed; the metrics dashboard's `SIGNIN_EVENT`, `AUTH_EVENTS` with
  the sign-ups in `components/admin/metrics/metricEvents.ts`); both with props `method` = `email_only` |
  `email_code` | `google` | `x` | `x_claim`, `has_x_handle`, `user_id` = the signed-in profile.
  `google_signin_success`
  (`googleSigninSuccess`; prop `is_new`), `x_link_success` (`xLinkSuccess`, the settings link; prop
  `merged`).
- **`onboarding_v2:`** — the first-run flow (`app/_shared/onboarding/OnboardingFlow.tsx`), fired as the
  user moves through welcome → name → podcasts → speakers → the swipe deck. Registered in
  `ANALYTICS_EVENTS.onboarding`: `started` (welcome CTA), `nameSkipped` (`name_skipped`, first-name
  step skipped), `completed` (exited to the app), `podcasterBookCall` (`podcaster_book_call`, "Book a
  call with Brian" on the podcaster branch; props `podcast_name`, `has_podcast`; replaced the email
  claim form 2026-10-20), `favoritesPromptShown` / `favoritesPromptClicked` / `favoritesPromptDismissed`
  (`favorites_prompt_shown|clicked|dismissed`, the "pick your favorites" band; prop `surface` =
  `explore` | `speakers` | `podcasts` | `profile`), `startViewed` (`start_viewed`, `/start`; props
  `has_name`, `signed_in`). The last step is the swipe deck: its view is `swipe_v1` `page_view` with
  `surface: "onboarding"` (plus `matched`, the rooms matched to the picks) and its votes are
  `engage_quick_vote:created` with surface `onboarding_swipe`. Retired 2026-10-20 with the aha deck:
  `aha_voted`, `aha_see_nomination` (keys kept for the legacy Pages flow); with the email claim:
  `podcaster_claim`. Still-literal (pending migration): `step_viewed`, `podcasts_followed`,
  `speakers_followed`, `profile_completed`, `interests_selected` — see `docs/tech-debt.md → Analytics`.
- **`media_v1:`** — media interactions (share migrated to `share_v1:content_share`).
- **`x_bot_v1:` / `admin_v1:`** — server-side vote/nomination adds.

> This index is **incrementally maintained** — it does not yet enumerate every event in the
> app. When you touch a feature set, fill in its events here as part of the change.

## Moved to the server in PR 16

These are now captured by the Server Action that performs the action (`withCapture` / `captureServerEvent`,
`lib/analytics/server.ts`); the islands' client captures were removed, so each fires once.

| Event | Action | Notes |
|---|---|---|
| `podcast_form_v1:submitted` | `submitPanelForm` (podcast `_lib/actions.ts`) | same props |
| `podcast_v1:favorite_toggle` / `podcast_v1:favorite_fail` | `setPodcastFavorite` (`app/_shared/favorites/actions.ts`) | onboarding favourites now captured too, `source: "onboarding"` |
| `speakers_v1:favorite_toggle` | `setSpeakerFavorite` (same file) | as above |
| `onboarding_v2:podcaster_claim` | retired 2026-10-20 (the email claim form is gone; see `podcaster_book_call`) | |
| `nominations_v1:topic_upvote` | `setTopicVoteAction` (`app/_shared/lib/topicActions.ts`) | `surface: "profile_page"` from the Shape dialog |
| `nominations_v1:topic_created` (new) | `createTopicAction` (same file) | `type`, `podcast_id`, `has_speaker`, `surface` |
| `podcast_v1:moment_submit_success` | `submitHighlight` (`app/_shared/islands/dialogs/dialogActions.ts`) | `podcast_id`, `has_message`, `surface`, `source: "submit_highlight"` |
| `campaign_v1:speaker_upvoted` | `voteForCampaignSpeaker` (profile `_lib/actions.ts`) | on add only |
| `engage_quick_vote:created` (Spin, Swipe) | `castVoteAction` (`app/_shared/votes/actions.ts`) via `castPlayVote` | `surface` as before (`spin`, `swipe`, `<page>_spin`, `<page>_swipe`) |
| `pledges_v1:revoked` / `renewed` / `reaffirmed` / `reactivated` (new) | the `/pledges` actions | see the Pledging table |

