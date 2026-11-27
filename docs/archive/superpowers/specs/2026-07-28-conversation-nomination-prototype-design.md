# Conversation Nomination prototype — design

**Status:** Prototype (client-only, mock data)
**Route:** `/prototypes/conversation` (`pages/prototypes/conversation.preview.tsx` — `.preview.tsx`, so excluded from the prod build, visible on testnet/dev like `/prototypes/debate`)
**Source:** `prototypes/conversation/components/` (self-contained, mirrors the debate prototype's layout convention)

## What it is

A hybrid of the guest **nomination page** and the **debate prototype**: a nomination for a
*conversation between two specific people*. It functions like a nomination — one shared
petition-style vote count, topics/questions with upvotes, a supporters wall — not like the
debate's two-pot staking market. From the debate prototype it pulls the head-to-head
presentation: the tale-of-the-tape hero (two ring avatars, stance lines, animated center
stamp), the two-perspective statement cards, the live-activity liveliness, and the
"podcasts in consideration" row, which becomes the required new section:
**Where should this happen?**

Example content: **Sam Altman × Yann LeCun** ("open or closed AI"), using face assets
already in `pages/prototypes/assets/` and the real podcast entries (ids/slugs/artwork)
already verified in the debate prototype's data.

## Mechanics (all client-side state, no backend)

- **One vote for the conversation** (not per-side). CTA increments the count, flips to a
  share state, fires a toast — mirrors `NominationSignForm` behavior. Milestone bar uses
  the real `getFOMOMilestone` from `lib/nomination/fomoMilestone.ts`.
- **Topic upvotes** — nomination-style chevron-stack buttons, violet voted state. Each
  topic optionally tagged to a side ("For Sam" / "For Yann" / "For both"). Users can
  suggest a topic inline (appends locally).
- **Venue votes** — radio semantics: one venue choice, clicking another moves it.
  Leading venue gets a gold "Leading" chip.
- Simulated liveliness: `V3ActivityFeed` ticker + a sonner activity toaster (adapted from
  the debate's `useActivityToaster`).

## Page structure (nomination-page layout, debate elements folded in)

The page uses the nomination page's real skeleton: a **sticky section nav** at the top
(back arrow, section pills with active-state tracking + violet scroll-progress
hairline, gold "Open for votes" chip, share), then a contained two-column grid —
content column + **356px sticky right rail** holding the vote card
(`NominationSignForm`'s role). On < lg the vote card renders inline under the hero and
a fixed bottom vote bar takes over on mobile, same as the real page.

Left-column flow (nomination-page order):

1. **Hero** — gold eyebrow ("The conversation the world wants next"), left-aligned
   `font-author` h1 ("Get Sam Altman and Yann LeCun in one conversation" — the
   nomination page's "Get X on Y" formula, no subtext), then the real hero's
   rotating "to discuss" split chip verbatim (2.6s cadence, upvote segment wired to
   the live topic state); then the debate's tale-of-the-tape: two toned ring avatars
   with glow + stamped gold "×" (the dLogos "Guest x Podcast" naming), stance +
   handle/followers under each.
2. **Live activity strip** — `V3ActivityFeed` with verb overrides.
3. **The Case for This Conversation** (nomination `context`) — purple hook callout
   (border-l-4 purple, nomination signature), short "why now" prose, then the debate's
   best element rebuilt as two always-open, side-tinted **perspective cards** (mini ring
   avatar, "Where Sam stands", position paragraphs).
4. **Where Should This Happen?** — NEW section (from the debate's
   PodcastsInConsideration): horizontal row of podcast cards (purple gradient border
   artwork — dLogos canon), host + listeners, per-venue vote counts + vote button,
   dashed "Suggest a podcast" card. (Ankit: sits ABOVE topics.)
5. **Shape What Gets Discussed** (nomination `shape`) — rows mirror the real
   TopicQuestionCard anatomy: upvote stack → Lightbulb (topic, amber) / HelpCircle
   (question, violet) icon + text inline → side pill in the trailing slot; header
   carries the violet "Suggest a Topic" CTA; inline suggest input below the list.
6. **Supporters** — hex-avatar wall ("N people catalyzing dialogue"), comments, a few
   rows carry venue chips; load-more pill.
7. **How conversation nominations work** — compact 3-step strip (Vote → Shape → It
   happens).

**VoteCard** (rail + mobile inline): count-up "verified votes", FOMO milestone bar via
the real `getFOMOMilestone` ("You're voter #N" once signed), voter hex stack, primary
violet CTA flipping to a gold share CTA after voting.

**BoostCard** (rail, below the vote card — prototype-only): twin of
`NominationBoostCard` — same header + "?" circle, white $-amount, gold-range Radix
slider with the glowing thumb, shimmering gold "Reach ~N new people" CTA; uses the
real `BOOST_AMOUNT_STEPS_USD` ladder + `estimateBoostReach` from `lib/boost/constants`.
Boost activity also runs through the live strip (gold "boosted $X" rows via the
`V3Activity.boosted` flag) and the toaster.

## Key design decisions

- **Ring colors (Ankit, 2026-07-28):** the debate prototype's red/blue corner identity —
  speaker A red, speaker B blue — carried down the page (perspective-card kickers,
  "For Sam"/"For Yann" pills in rose/blue). The center × stamp stays gold.
- **Nomination-page grid, not the debate's single column** (per Ankit's mid-build
  feedback): sticky section nav + `lg:grid-cols-[minmax(0,1fr)_356px]` with the sticky
  rail, matching how the real page flows.
- **Self-contained components** (own ring avatar, count-up, section shell) so the
  prototype doesn't depend on branch-specific primitives; only stable shared pieces are
  imported (`HexagonVoterAvatar`, `V3ActivityFeed`, `Button`, `Card`, sonner,
  `getFOMOMilestone`).
- Typography and section separators copy the nomination page exactly:
  `font-author` bold headers, `font-dm-sans` body, `pt-8 sm:pt-14 border-t
  border-gray-200 dark:border-white/10` separators, translucent dark surfaces
  (`dark:bg-dld-white/[0.03]`, `dark:border-dld-white/10`), `tabular-nums` counts.
