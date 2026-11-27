# Host Studio v2 — walkthrough-notes digest

**Status:** Digest + open questions. Source: Ankit's 2026-08-02 walkthrough
transcript (host/producer empathy pass over the v1 prototype). Target: a NEW
page (v1 stays untouched for comparison). Build plan follows Ankit's answers
to the questions at the bottom.

## Overview
- Stats row: swipeable/scrollable to reveal more stats than the four.
- Live activity: "View all" + filter pills (votes / comments / pledges / …);
  per-row CTA; per-row caret expanding detail (when, who, cross-podcast
  context) and a further action (e.g. send a message).
- "Needs attention" reframed as the dynamic daily surface (notification-like)
  vs the static overview. Clicking an item opens a REVIEW MODAL with detail —
  never a bare tab jump (current "Review →" lands on Guests and reads wrong).
- Grow becomes a WIDGET on Overview (see Grow questions).

## Guests
- Outreach composer v2: channel select first (shapes the template), more
  templates than 3, free-text "fresh input" box + "AI regenerate" button.
- CRM database view: toggle card list ↔ table view; search bar; natural-
  language search ("show me everyone contacted"); more filters.
- Suggested guests section w/ zeitgeist heat score (our internal ranking);
  click-in breakdown: overview / why now / angles, each line with source
  tooltips-footnotes so the data is trusted without re-running.
- Recent appearances markable; guests' external speaker page gets a
  filterable, searchable appearances table (external surface; prototype shows
  the host-side of it).

## Fans
- Suggested-messages deck: Tinder-style click/swipe cards ("thank Priya for
  X", "say this to Maya") → schedule to socials.
- Fan modal: per-activity-record CTA buttons with next-step suggestions;
  click expands the card (or sub-modal) previewing the action. Everything
  drives host→fan engagement ("Maya loves this org. Pick it next time and we
  ping her." / "Tell Tommy his celebrity pledged $200.").
- Fan modal: pledged/boosted boxes get carets exposing detail rows (when, to
  whom, which nomination).
- Video asks: suggest fans leave a video (we have the infra); "first 5 get a
  perk" blast as an example nudge.
- Wall of love at the bottom of the Fans page: social activity, shareable,
  click to share + respond thoughtfully.

## Pledges & causes
- Personalized: onboarding asks which causes matter AND WHY; a "why I support
  this" section here, incl. option to record a video.
- Money-flow clarity: boosts feel out of place; page must explain the flow of
  money for their business. "Learn more" → an FAQ page on how money moves;
  info tooltips (boost vs cause).
- Impressions: widget/modal with boost impressions + social impressions (own
  posts and tagged posts; X tracking via handle + dlogos.xyz tags) + page
  impressions (nomination + podcast pages). All cards/pages: on- and
  off-platform performance stats.
- Impact report: shareable + external, case-study grade; overall + great
  moments of the year; shareable cards for fans; "send to your fan base"
  action; "Seek a sponsor for this report" button.
- Beneficiaries: verified check (certified dLogos partner); card click →
  modal: how the host has supported the org, suggestions to support further,
  how the ORG supported the show (their social posts, stats: viewers/
  visitors/pledges driven), filterable by campaign; capital utilization =
  later feature. AI-suggested beneficiaries at onboarding.
- Milestone ladder: AI suggestions; filter pills PER NOMINATION (ladders
  differ); a LIVE-nominations tab (currently missing); after editing a
  milestone → tweet template ("I added a new milestone…").
- Benchmarks to study: Patreon (podcaster monetization/perks UX), Galxe.

## Topics & Questions (tab renamed from "Topics")
- AI Summary button: what's hot in the zeitgeist.
- Card click-in: who is talking about it + recommended actions (reply to
  specific comments, share a visual with a specific person).
- Restructure by QUESTION TARGET: for the host to answer / for the host to
  ask a guest (which one) / for a specific nomination. Sub-tabs/filter pills
  under the Questions view. Data exists in v1; structure is missing.
- Search bar.
- Feature topics/questions onto dLogos surfaces (podcast page / a specific
  nomination page).
- Micro-campaign CTAs: nudge fans to boost/promote a topic or question;
  one-click share templates; caret w/ more info; mini-campaign example: "which
  question do you most want asked, top 3 by votes, time window, optional
  capital amount".
- Future (V10): auto-mark answered from episode parsing.

## Amplify (NEW tab)
- Pay to promote their show/nomination on dLogos or in the newsletter.
- "Call for dialogue": start a nomination themselves from the dashboard.
- Cross-podcast analytics: what similar pods are doing, campaigns doing well,
  hot guests on dLogos to reach for; attribute their clips/segments to hot
  topics; "put out a clip about X you already covered" suggestions with CTA
  caption templates. (Placement TBD: Amplify vs Overview.)

## Episodes
- Clips & segments: surface great moments (socratic question, emotionally
  intelligent response); ONE real sample clip + 3-4 blurred behind a premium
  offer.
- Channel: fan-facing clips feed of the show's official clips (top-fans/feed
  angle). Prototype = host-side preview of that surface.
- Guest names link to speaker pages (episodes as a speaker-page touchpoint).
- Incentive structure communicated: transcription costs scale with runtime;
  the more the audience shapes the show, the cheaper the tools. Show the
  discount/incentive ladder somewhere in the studio.
- Community/private chat spaces with host/team: promising, approach
  carefully; a perk-stack teaser at most.

## Network (NEW tab)
- Other podcasters to network with; form small groups, collaborate.

## Notifications center
- Inbound (what matters to the team) AND outbound (what to push to fans).
  Placement suggestion pending (settings/bell).

## Identity plumbing (noted, mostly beyond prototype)
- Team member logs in → "Start a nomination" auto-selects their pod.
- Their comments across dLogos carry an "associated with ⟨show⟩" badge
  (verified-org style).

## Sponsors
- Host can ADD sponsors (existing or desired, labeled as such); select the
  surface for engagement (nomination(s) / podcast page); contextual info on
  what the sponsorship entails; sponsorship assets accessible to explain the
  campaign shape.
- Sponsor card click → relationship view: nominations supported / considering
  / invited to. Mirrors the beneficiary experience.
- Data-model note: sponsor and beneficiary share one data model, different
  context; separate objects.

## Grow — resolved (Ankit, 2026-08-02)
- The Grow TAB moves AS IS onto the Overview page as a separate widget; the
  tab itself goes away.
- It is a ONE-TIME widget (onboarding arc), not a recurring weekly playbook.
- The usage-incentive ladder does NOT live in Grow. Instead: a measurable
  ENGAGEMENT TIER widget on Overview summarizing how the show engages its
  audience.
- Loop metric + host-vs-producer voice: skipped for now (no constraint).

## Round 3 (queued 2026-08-03, build after round 2 ships)
1. NEW "Settings & FAQs" tab; the what-the-tool-costs-you box moves there
   from Episodes. Tab also carries the studio FAQs (money-moves FAQ stays
   reachable from Pledges but is surfaced here too) + light settings stubs.
2. Sponsor modal: deal specifics — start date, length, total revenue
   including dLogos's split.
3. Post-sponsorship rating: quantitative + qualitative review, with a
   show-to-sponsor visibility toggle.
4. Sponsor card + modal: show the sponsored surface (podcast page vs a
   specific nomination page).
5. Sponsors tab: inbound PROPOSALS from sponsors wanting specific
   nominations.
6. Overview "smaller shows" toggle: rearranges the page — less live
   activity, more reach-guests (campaign-worthy names relevant to the pod)
   + relevant zeitgeist topics.
7. NEW primary tab "Zeitgeist": hot world events prioritized by podcast
   relevance, each with a respond/leverage action (relevant recent event;
   former guest in the news → clip/segments/new nomination; disaster →
   raise capital for the org via a questions/nomination campaign; plus
   more example kinds: a would-be guest's book/award moment, a trending
   paper in the niche, a viral debate the show already covered).
8. Voice AI layer: talk to the page, ask questions, get answers
   (simulated, honest labeling).
9. Studio search bar: rich search — recommended searches, previous
   searches, results across guests/fans/topics/episodes.

## Confirmed calls
- New page `/prototypes/host-studio-2`; v1 untouched.
- Tab renamed "Topics & Questions".
- Channel = host-side preview inside Episodes.
- Notifications = a FULL separate tab (inbound "For you" + outbound "Push to
  fans").
- Phasing = builder's choice; the ENTIRE prototype gets built.
