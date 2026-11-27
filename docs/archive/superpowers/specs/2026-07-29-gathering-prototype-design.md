# Gathering prototype — design

**Status:** Prototype (client-only, mock data)
**Route:** `/prototypes/gathering` (`pages/prototypes/gathering.preview.tsx` — dev/testnet only)
**Source:** `prototypes/gathering/components/` (self-contained; shares only stable app
primitives: `Button`, `HexagonVoterAvatar`, `V3ActivityFeed`, `Icon`, tooltip, sonner)

## What it is

The conversation-nomination idea taken off the internet and into the world: two people,
one real place, and an RSVP instead of a vote. Sibling of `/prototypes/conversation`,
same nomination-page skeleton (sticky section nav with tab-position progress bar,
content column + 356px scrollable sticky rail, fixed-bottom mobile bars), but every
section is grounded in the physical event.

Example content: **Barack Obama × Greta Thunberg** at **Ōkōchi Sansō Villa, Arashiyama,
Kyoto** — a private dawn walk through the Sagano bamboo grove, then a 75-minute
conversation at the villa's garden pavilion. Saturday, November 14, 2026. 150 seats.

## Venue imagery

Three Wikimedia Commons photographs downloaded into `public/prototypes/gathering/`
(the set-and-setting requirement):

- `arashiyama.jpg` — Togetsukyō Bridge under misty autumn hillsides (hero banner)
- `bamboo-grove.jpg` — the bamboo path (the morning walk)
- `okochi-sanso.jpg` — the villa pavilion in autumn (where the chairs are)

## Mechanics (all client-side)

- **RSVP, not votes:** seat scarcity drives the page. "Request a seat" claims the next
  seat number (gold seat bar, "Seat #129 is yours", CTA flips to add-to-calendar); the
  hero's seats chip and the attendees subtitle live-update.
- **Livestream tier:** free, unlimited; a second counter with its own join state.
- **Sponsor a student's seat:** the boost-card equivalent — capital puts students in
  the room ($40/$120/$400 tiers, 30 held seats, live counter).
- **Shape the circle:** topic/question upvotes; the 10:15 audience circle runs on the
  top-voted list, asked in person by whoever wrote them. Target pills amber
  (Barack) / emerald (Greta) / neutral (both).
- Liveliness: `V3ActivityFeed` strip (seat claims, livestream joins, a gold boosted
  sponsorship row) + sonner toaster.

## Page structure

Sticky SectionNav (calendar icon replaces the boost bolt) → hero (venue photograph
with date/venue/seats chips pinned to its lower edge, both guests in canonical gold
rings around the × stamp — an event has guests, not corners) → live activity → **The
Setting** (both remaining photographs, the morning described, a practical details
grid) → **The Conversation** (hook + two perspective cards) → **The Day** (gold-dotted
run-of-show timeline) → **What Should They Tackle?** → **Who's Coming** (hex wall with
seat numbers, livestream chips, traveling-from chips) → **Getting There** (train/fly/
morning tiles + Open in Maps) → **More Gatherings Taking Shape** ("I'd travel for
this" interest cards: Saylor × Schiff at Federal Hall, Peterson × Žižek at Café
Central, Brené Brown × Naomi Osaka at Big Sur).

Rail: RsvpCard → SponsorCard → RecentRsvpsCard → InviteCard, scrollable with hidden
scrollbar, same mechanics as the real nomination page.
