# Admin Hub Phase 2: share-card redesign, subagent brief

**Spec:** `docs/superpowers/specs/2026-08-17-admin-hub-design.md` §10 (D7). This is the brief for the
Fable subagent that crafts the graphics; the sweep plan is written AFTER Ankit approves candidates.

## What you are making

Share cards in the delphi register: warm paper / violet-tinted ink / gold ring for people /
violet plate for shows / teal hex for fans / `BlinkerArrow` between a pair, Author for display,
brand violet `#826bff` as the accent, **light and dark** variants of every card, German-register
copy (`docs/german-copy.md`: no em dashes, no exclamation marks, numbers with units). Read
`prototypes/delphi-landing/components/landing.module.css` and
`components/explore-delphi/explore.module.css` for the measured tokens, and
`docs/features/share-cards/architecture.md` + `lib/canvas-share/*` for what a card is today.

## Step 1: inventory (one page, in `<scratchpad>/share-card-inventory.md`)

- The 17 HTML kinds × 4 colours seeded in `supabase/migrations/*` (`social-*`): what each says,
  which data it binds (`{{token}}` / `data-bind`), which are still worth keeping, which are near
  duplicates. Thumbnails are public: `GET https://dlogos.xyz/api/v2/share-cards/templates`.
- The canvas family: `lib/canvas-share/draw-default.ts` (guest), `draw-podcast-default.ts`,
  `draw-speaker-default.ts`, the four tones (`draw-casual/thoughtful/rally/hype.ts`), the backer /
  boosted / sponsored variants. Note what each composition needs from `CanvasShareData`.
- Gaps: no podcast-only or speaker-only families (leaderboard, momentum, which-podcast,
  which-speaker, launch), no light variant anywhere.

## Step 2: candidates (12 renders)

Six cards, each light + dark: nomination default · nomination milestone · podcast default ·
podcast leaderboard (top 3 guests, gold rings on the violet plate) · speaker default · speaker
momentum. Real data: Michael Saylor on The Joe Rogan Experience (333 votes), JRE (top 3 = Richard
Heart 1,186 / Lily Tang Williams 890 / Michael Saylor 333), Saylor across 7 shows (403 votes).
Pull artwork through `getProxiedImageUrl` (pbs.twimg avatars are proxied; megaphone / supabase are
trusted passthroughs).

Build them as canvas draw functions under `lib/canvas-share/candidates/` (throwaway namespace,
delete after the sweep) or as HTML in `components/admin/shareCards/candidates/`, whichever the
family will end up in. Render all 12 on `pages/prototypes/share-cards.preview.tsx` (guarded with
`getStaticProps` → `notFound` unless `NEXT_PUBLIC_PREVIEW_ROUTES==="true"`, g53), 1200×630 each,
light row above dark row, with a Download PNG under each. Serve on a localhost for Ankit and
STOP for approval; iterate on his notes.

**Search is part of the design (Ankit, 2026-08-18).** The preview route carries a real entity
search so any podcast / speaker / nomination can be rendered, not just the six fixtures: the
same Elasticsearch-backed endpoints the admin share-card picker already uses,
`/api/v2/podcasts?search=` (ES), `/api/v2/profiles/search?name=|x_handle=&skipAutoCreate=true`
(NEVER without `skipAutoCreate`, j200), and `/api/v2/search/nominations`, plus per-render image
override fields (speaker photo, podcast art, background) so a bad or missing photo can be
replaced by URL. This is how the cards get exercised against real data variety (long names,
missing artwork, X-less speakers) before the sweep, and it is the anatomy the hub's Share Cards
section and the `/admin` Hub tab reuse in phase 3.

Hard rules: no invented numbers (real counts or none), voter faces only when they are real
voters, no em dashes, the shape grammar above, both themes AA on text (`--ink` on paper,
`--gold-ink` for gold-as-text on paper, `#ffcc5f` only as ring/fill).

## Step 3: after approval, write the sweep plan (`docs/superpowers/plans/…-phase-2-sweep.md`)

Canvas defaults + tones re-drawn with tests pinned; the HTML families re-authored and re-seeded
by migration (old rows archived, colour axis becomes light / dark, O2), backgrounds through the
existing background sub-flow, `share_card_templates.kind` added, new families for podcast and
speaker; the hub's gallery consumes whatever exists.
