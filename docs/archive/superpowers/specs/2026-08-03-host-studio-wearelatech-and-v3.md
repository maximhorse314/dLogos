# Host Studio: WeAreLATech reskin + v3 design

Two workstreams, run in this order so the data is written once:
**A.** Reskin host-studio (v1) and host-studio-2 (v2) from The Rich Roll Podcast
to **WeAreLATech**. **B.** Fork the reskinned v2 into **host-studio-3** and
restyle it to the v3 design (so v3 inherits WeAreLATech for free).

## Canonical WeAreLATech facts (verified from prod + Apple, 2026-08-03)

REAL, use verbatim:
- dLogos podcast id `f81947f5-add0-4e46-9223-a3b75a9633c6`
- name `WeAreLATech Los Angeles Startups Podcast, hosted by Espree Devora`
  (a display short form `WeAreLATech` is fine in tight chrome; keep the full
  name in the identity card)
- slug `wearelatech-los-angeles-startups-podcast-hosted-by-espree-devora-af961d1d`
- public page `https://dlogos.xyz/podcasts/<slug>`
- artwork `https://image.simplecastcdn.com/images/043e6fdf-3357-4933-ab4e-21f649d982d3/83368f04-9c38-4433-a688-99ac913d5394/3000x3000/1478659244-artwork.jpg?aid=rss_feed`
  (request a small render for thumbnails; the raw 3000x3000 is the size trap
  that broke episode art before)
- host **Espree Devora** (first name Espree; the welcome headline derives it)
- categories business / investing / technology
- 600 episodes; feed `https://feeds.simplecast.com/4CeTV2jT`
- Apple `https://podcasts.apple.com/us/podcast/id922313515`
- **Zero nominations in prod** (verified: the nominations endpoint returns an
  empty list), exactly like Rich Roll. So every guest row is demo data.

REAL EPISODES (from `/api/v2/podcasts/<id>/episodes-rss`, use these titles and
durations; fetch again for the full set):
- Elevating Self Worth and Choosing Yourself with Lihi Be (4105s)
- Part Two: Behind the Pause | Power of Choice (2646s)
- Part One: Behind the Pause | Navigating Burnout and Boundaries (1057s)
- Building Fast, Leading Thoughtfully: Clayton Lengel-Zigich (2620s)
- Design Decisions: Launching Fast, Buying Smart Domains (2511s)
- Inside the Octopus Life with Dave Kang (2427s)
- Indie Success: Daniel Vassallo's Small Bets Community (5207s)
- Ryan Robinson of Right Blogger: Content Tools for Creators (3392s)
- The Unexpected Millionaire-Maker Model with Wefranch (3002s)
- Stormy Jackson of Mayo Clinic: Commit To Taking Action (3298s)

## What the reskin must change (workstream A)

The show's WORLD changes, so themed content must change with it. Rich Roll is
endurance/health/wellness; WeAreLATech is **LA tech startups, founders,
investors, Silicon Beach**. Everything below is demo data and stays
demo-chipped, but it must be plausible for THIS show:
- Guest requests: LA/tech founder and investor figures, not athletes and
  longevity doctors.
- Topics and questions: startup, fundraising, LA ecosystem subject matter.
- Causes: keep the real dLogos causes, but the "why we support" copy should fit
  a tech-community show (open source education and scientific research read
  naturally here).
- Sponsors and the sponsor network: LA/tech-adjacent brands rather than
  wellness brands. Rivian stays valid (an LA-area EV company) and its
  public-domain wordmark is already committed at
  `public/prototypes/host-studio/rivian-wordmark.svg`.
- Zeitgeist items, clip ideas, GTM plans, wall-of-love posts, fan names: all
  reskinned to the tech world.
- SCALE: this is a smaller show than the Rich Roll demo. Pick a coherent fan
  base (a few thousand, not 42,300) and rebuild every derived figure so the
  arithmetic still reconciles exactly. The engagement tier, transcription
  quote, impressions, pledge totals and per-cause splits all recompute.

## v3 design (workstream B)

Source: `dlogos-host-studio-v3.html` (copied to the session scratchpad; the
build agent gets the exact path). It is a VISUAL redesign of the same studio
surface, not new product scope. Extract and honour:
- Tokens: amber/gold `--amber:#FFCC5F`, `--gold-a:#947845`, `--gold-b:#FFCC5F`,
  `--gold-c:#E0C995`, violet `--arc-b:rgba(130,107,255,…)`, `--focus:#5B41D6`,
  canvas gradients (light `#F2F1F4 → #E8E6EE`, dark `#1A1A1A → #0E0922`),
  layered hairlines (`--hairline`, `--hairline-soft`, `--hairline-strong`),
  amber washes, `--on-gold:#1A1A1A`.
- Type: **Author** for display, **DM Sans** for UI, mono for micro-labels.
- The section-heading voice is already German-register and often better than
  v2's: "What your fans just did", "Names the platform is heating up",
  "Where pledges land", "The moments worth cutting", "Priced by runtime",
  "Questions sitting on a page do nothing". Reuse these headings.
- v3 keeps v2's product surface (same tabs and sections). Do not drop
  functionality in the restyle; the fork must stay feature-complete.
