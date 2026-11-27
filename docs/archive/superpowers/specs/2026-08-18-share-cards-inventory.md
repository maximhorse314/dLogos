# Share cards: inventory (phase 2, candidates stage)

Companion to `docs/superpowers/plans/2026-08-17-admin-hub-phase-2-share-cards-brief.md` and spec
`2026-08-17-admin-hub-design.md` §10. What exists today, what each card says, what it binds, and
what the redesign keeps, merges, or drops. Prod state read 2026-08-18 from
`GET https://dlogos.xyz/api/v2/share-cards/templates` (73 rows: the 68 seeded `social-*` + 5
admin uploads named "Social X - Version N").

## 1. The HTML family: 17 kinds x 4 colours (`social-<kind>-<purple|black|white|gold>`)

Seeded by `supabase/migrations/20260604120000_seed_social_share_cards.sql`, generated from
`scripts/social-feed-templates/generate.mjs` (the single source of the markup). All 17 are
nomination-scoped (`needs_guest` + `needs_podcast`) except which-podcast (guest only) and
which-speaker / top-question (podcast only). Every colour is a full re-render of the same
markup with a theme table (`purple` deep-violet gradient, `black` near-black, `white` cool
grey-violet on white, `gold` gold gradient with inverted ink); there is no light variant of the
paper/ink kind the delphi register uses, and `white` is the only light one (cool, not warm).

| kind | says (sample) | binds | verdict |
|---|---|---|---|
| milestone | "1,000 / Votes and climbing / Help Get {guest} On {podcast}" + 3 fan avatars + "+400" | count, guestName, podcastName, guestImageUrl, fanAvatar1..3*, fanOverflow* | KEEP: becomes **nomination milestone** (candidate 2), count-led. Fan avatars only when real voters exist. |
| launch | "Help bring {guest} to {podcast} / Fans decide who's next / Add your vote", pair with blinker | guestName, podcastName, guestImageUrl, podcastImageUrl | MERGE into **nomination default** (candidate 1): the pair-led "Get X on Y" card IS the launch card once it carries the real count. |
| progress | "{current} / {goal}", bar, "{pct}% there · {remaining} votes to go" | current, goal, pct, remaining, guest*, podcast*, guestImageUrl | DROP as a separate kind: the goal is a ladder value, so this is the milestone card with the NEXT rung named. Fold "next: N votes" into the milestone card as an optional line. |
| countdown | "{days} days left / to make this conversation happen / {deadlineText}" | days, guest, podcast, guestImageUrl, deadlineText* | DROP: nominations have no deadline in the product; the card states a fact that does not exist. Re-add only if a dated campaign object ships. |
| momentum | "Momentum / +{count} / votes in {window}" + sparkline bars | count, window, guest, podcast, guestImageUrl | KEEP, re-homed: **speaker momentum** (candidate 6) and, later, podcast momentum; the registry's `speaker.momentum` / `podcast.momentum` rules read `signatures_7d`. Nomination-level momentum stays possible with the same draw and a pair mark. |
| leaderboard | "Top supporters" 5 fans with vote counts | name1..5, count1..5, avatar1..5*, guest, podcast | REPLACE: no per-fan vote counts exist for a nomination (a fan votes once). Becomes **podcast leaderboard** (candidate 4): the top 3 GUESTS on a show, gold rings on the violet plate, real counts from `/api/v2/podcasts/{id}/nominations`. |
| which-podcast | "Which podcast should {speaker} go on next?" + 3 show plates | speakerName, speakerImageUrl, podOption1..3 | MERGE into **speaker default** (candidate 5): the speaker card carries the shows fans already want them on (real, ranked), not admin-picked options. |
| which-speaker | "Who should {podcast} have on next?" + 3 speaker rings | podcastName, podcastImageUrl, speakerOption1..3 | MERGE into **podcast default** (candidate 3): the question stays, the three faces become the real top guests. |
| quote | big quote + teal-hex fan + "Backing {guest} on {podcast}" | quote, signerName, fanImageUrl*, guest, podcast | KEEP for the sweep (registry `nomination.comment_featured`, family "quote"). Not a candidate here. |
| top-question | quote + asker hex + "{wantCount} fans want this asked" | question, askerName, wantCount, podcast, askerAvatar*, guest* | KEEP for the sweep (registry `nomination.top_question`). |
| comments | 6 fan comments grid | name1..6, comment1..6, avatar1..6*, guest, podcast | MERGE with quote: one "voices" family with 1 or 3 quotes; six 12px comments are unreadable at feed size. |
| catalyst | "Catalyst joined / Now backing this campaign / {name} / {descriptor}" | catalystName, descriptor, catalystImageUrl, guest, podcast | KEEP for the sweep (registry `nomination.catalyst_joined`). |
| video | fan video thumb + play + "Why {guest} belongs on {podcast}" | thumbnailUrl, guest, podcast | KEEP for the sweep, low priority (needs an approved video). |
| generic | "{headline}" + "{body}" + "Get {guest} on {podcast}" | headline, body, guest, podcast | KEEP as the one freeform admin card (composer needs it). |
| episode-live | episode thumb + play + "{episodeTitle}" | episodeThumbnailUrl, episodeTitle*, guest, podcast | KEEP for the sweep (outcome family with confirmed). |
| confirmed | pair + "It's happening / It's official. You made this happen. / {dateText}" | guest, podcast, both images, dateText* | KEEP for the sweep, copy rewritten to the register (no "It's happening", state the date). |
| reaction | quote + subject ring + role | quote, subjectName, subjectRole*, subjectImageUrl*, guest, podcast | MERGE with quote/voices (a quote whose speaker is the host or guest). |

Net: 17 kinds -> 6 candidates now (default, milestone, podcast default, podcast leaderboard,
speaker default, speaker momentum) + 6 kept for the sweep (quote/voices, top-question, catalyst,
generic, confirmed, episode-live, video) + 2 dropped (countdown, per-fan leaderboard) + the rest
merged. Colour axis 4 -> 2 (light / dark), which is O2 in the spec.

Also on prod, not seeded: 5 admin uploads ("Social Leaderboard - Version 1", "Social Catalyst -
Version 2", "Social Quote - Version 1", "Social-Which-Podcast - Version 1", "Social Launch -
Version 3"), all `needs_guest + needs_podcast`, all with manual-source bindings and stock-photo
defaults (gstatic thumbnails). Archive with the seeded rows in the sweep.

## 2. The canvas family (`lib/canvas-share/`)

`renderShareTemplate(canvas, toneId, data, templateId)` in `index.ts` dispatches on
`ShareToneId = default | casual | thoughtful | rally | hype` and
`ShareTemplateId = guest_share | podcast_share | speaker_share`. All are 1200x630, all DARK.

| draw | composition | needs from `CanvasShareData` |
|---|---|---|
| `draw-default.ts` (guest default) | baked black background `nomination_seo_bg_v1.png` (gold blob, violet square, chevrons, VOTE NOW button, dLogos lockup); overlays the tri-colour title "Get {guest} on {podcast}" (white / gold gradient / purple gradient, Author 58, 2 lines), gold-ring circle (cx 395, cy 315, r 115), violet-ring artwork (698, 204, 221sq); optional pledge line (both figures or none); optional sponsor footer. | guestName, podcastName, guestImageUrl, podcastImageUrl, customTitle?, pledgeTotalCents? + pledgeBackerCount?, sponsor* |
| `draw-podcast-default.ts` | baked `podcast_seo_bg_v1.png` (silhouette + gold ring + chevrons + VOTE NOW); "Which guest should {podcast} have on next?"; artwork (682, 226, 217sq). | podcastName, podcastImageUrl |
| `draw-speaker-default.ts` | baked `speaker_seo_bg_v1.png` (gold ring, "?" square, chevrons, VOTE NOW); "Which podcast should {speaker} go on next?"; circle (408, 328, r 111). | guestName (the speaker), guestImageUrl |
| `draw-casual.ts` (blue) | cinematic split, speaker full-height left, artwork right, "{voteCount} fans want this conversation" | guestName, podcastName, voteCount, guestImageUrl, podcastImageUrl, customText? |
| `draw-thoughtful.ts` (purple) | editorial magazine, speaker right, purple panel | same as casual |
| `draw-rally.ts` (amber) | movement poster, vote count as hero, "ADD YOUR VOTE" | same as casual |
| `draw-hype.ts` (red) | fight card, red glow | same as casual |
| `draw-backer.ts` (+ `render-backer.ts`) | money-led left column ("{amount} pledged/boosted by {name}"), pair right, palette per kind (pledge gold / boost sky), draws own background | `BackerCardData`: kind, guestName, podcastName, amountLabel?, backerName?; images guest/podcast/logo |
| `draw-boosted.ts` (+ `render-boosted.ts`) | the one-off "BOOSTED" wordmark card, baked `boosted_seo_bg_v1.jpg`; uploaded to `seo-images` for `?t=boost-` unfurls | `BoostedCardData`: guest, podcast, boostAmountLabel?, boosterName?, boosterHandle? |
| `draw-sponsor.ts` (+ `render-sponsored.ts`) | "PRESENTED BY" logo row over the default, and a sponsor-led backing card | `SponsorBadge[]` + the default's data |

Shared primitives (`draw-utils.ts`): cover-fit image, gradient masks, rounded rects, gradient bars,
text with letter-spacing, dLogos lockup, elliptical gradients, vignette, sponsor footer. The gold /
purple ring recipes (`GOLD_RING_STOPS`, `PURPLE_RING_STOPS`, ring 6 + spacer 4, spacer #090909) live
in `draw-default.ts` and are imported by every other draw. Fonts: `fonts.ts` loads Author 400 /
600 / 700 (+ italics), not 500 (the delphi display weight). Images: `images.ts::loadImageCORS`
proxies every external URL through `/api/v2/image-proxy` (canvas must not taint).

## 3. Gaps the candidates close

- No light variant anywhere (68 HTML rows: 3 dark themes + a cool white; 11 canvas draws: all
  dark). The delphi pages are warm paper by default; a dark card on a paper page reads as foreign.
- No podcast-only or speaker-only families beyond the two baked defaults: leaderboard, momentum,
  which-podcast, which-speaker and launch all bind a nomination pair, so a show or a speaker page
  cannot post about itself.
- The defaults are baked PNG backgrounds, so nothing (mark positions, CTA copy, wordmark) can move
  without re-exporting the asset; the candidates draw everything.
- The HTML kinds carry invented sample figures at the binding defaults (1,000 votes, +400 fans,
  62% to goal, 3 days left). The candidates take real counts or print none.
- Copy: "It's happening", "Picking up steam", "Votes and climbing", exclamation marks. Register
  copy on the candidates: numbers with units, one term per concept, no exclamation.

## 4. Candidate decisions (what Ankit is approving)

Six canvas draw functions under `lib/canvas-share/candidates/` (throwaway namespace; the sweep
moves the winners into the real `draw-*.ts` files), each with a light and a dark theme from the
delphi tokens (`components/explore-delphi/explore.module.css`, mirrored in `palette.ts` and
pinned by a test so the mirror cannot drift):

1. **Nomination default**: pair marks (gold-ring circle » BlinkerArrow » violet plate), headline
   "Get {guest} on {podcast}" (guest in gold ink, show in the violet ink), the real vote count as
   the stat, CTA "Vote". Replaces the guest default AND the launch kind.
2. **Nomination milestone**: count-led, hero numeral, "votes for {guest} on {podcast}", the ladder
   value crossed as a gold chip, real recent voters as teal hexes (only when present), pair marks
   small. Replaces milestone + progress.
3. **Podcast default**: violet plate, "Who do you want on {podcast}?", "{n} guests nominated ·
   {votes} votes", the top three guests as small gold rings, CTA "Vote". Replaces which-speaker.
4. **Podcast leaderboard**: "{podcast} / Most requested guests", three ranked rows with gold-ring
   faces and real counts. Replaces the per-fan leaderboard.
5. **Speaker default**: gold-ring circle, "Fans want {speaker} on {n} shows.", "{votes} votes",
   the top three shows as violet plates with counts, CTA "Vote". Replaces the speaker default AND
   which-podcast.
6. **Speaker momentum**: "+{votes in window}" hero, "votes in the last {n} days", per-show bars
   from real windowed counts (`/api/v2/podcasts/{id}/nominations?x_handle=&days=`), circle mark.

The leaderboard stays canvas: three rows of ring + name + count need no HTML layout engine, and
keeping it in the same renderer as the defaults means the hub renders all six live with one code
path. HTML stays the medium for the admin-authored kinds (quote, generic, confirmed, ...) that
carry free text and uploaded backgrounds.

Data facts read on 2026-08-18 for the prod snapshot (`prodSnapshot.ts`): Michael Saylor on The
Joe Rogan Experience 333 votes; JRE 218 guests nominated, 3,107 votes, top 3 Richard Heart 1,186 /
Lily Tang Williams 890 / Michael Saylor 333; Saylor across 7 shows 403 votes (JRE 333, WTF is with
Nikhil Kamath 29, Dwarkesh 16), 43 in the last 90 days; Richard Heart across 7 shows 1,275 votes,
1,208 in the last 90 days (JRE 1,123, The Tucker Carlson Show 49, Shawn Ryan Show 13).

Three compositions the marketing team's own cards use
(`.superpowers/marketing-refs/`) — **built in wave 3**, see the table below:

- **catalyst-announcement** ("Now backing this campaign": profile circle, name + one-line title) — built as `nomination-catalyst`.
- **public-invitation question card** ("Should {guest} go on {podcast}?" centred pair) — built as `nomination-invitation`.
- **journey / "every other chair" chart card** (a rising line of show plates ending at the asked-for show) — built as `nomination-journey`.

### Wave 3: the sweep-kept kinds are BUILT (candidates → built)

All fifteen families render on the preview, grouped by entity, light + dark, through
the shared scaffolding (one `drawFooter`/`drawCta`, `availability()` with
withheld-grey preview states, register copy pinned in jest). Fan hexes carry the
HexagonFanStack molecule's geometry (sharp 50×57 clip, surface-sampled mat, −14/50
overlap, +N chip); person names are GOLD in both themes (light `--gold-ink`
#947845, 3.88:1 AA-large), shows violet.

| kind | composition | availability | CTA default | snapshot data |
|---|---|---|---|---|
| `nomination-voices` | 1 big quote or ≤3 stacked, verbatim in quote marks; fan = teal hex, host/guest reaction = gold ring; "Backing {guest} on {podcast}" | ≥1 real comment | primary Vote | 3 real Saylor/JRE comments |
| `nomination-question` | top question at display weight, asker hex, "{N} fans want this asked", mini pair top right | an upvoted question | primary Vote | the real 3-upvote question |
| `nomination-catalyst` | gold portrait left, gold "Now backing this campaign" eyebrow, name + 2-line descriptor, pair stacked right (the marketing ref) | a catalyst exists | primary Vote | Pete Rizzo (real row) |
| `nomination-generic` | freeform headline (fit 1/84 → 2/66 → 3/48) + body verbatim, pair line bottom right | always (composer) | primary Vote | sample text, real 333 |
| `nomination-invitation` | "Should {guest} go on {podcast}?" centred, big pair, NO counts (the ask-card) | always | primary Vote | the pair |
| `nomination-confirmed` | pair centred, "{guest} on {podcast}", "Confirmed. {Month D, YYYY}." in gold + ink | a confirmation date | none | withheld (no prod fact) |
| `nomination-episode-live` | 16:9 violet plate + play glyph, episode title, pair line | a published episode | none | withheld (no prod fact) |
| `nomination-video` | 16:9 thumb + play, "Why {guest} belongs on {podcast}", recorded-by hex | an approved video | primary Vote | withheld (no prod fact) |
| `nomination-journey` | editorial headline, rising dotted path of prior chairs → target plate with gold "?" badge, axis-row labels | ≥3 prior shows | primary Vote | withheld (no appearance data in the DB) |

Live mode loads a picked nomination's comments / top question / catalyst from the
real endpoints (`?limit_signatures=60`, `/api/v2/topics?type=question&sort_by=votes`,
`.../catalysts`); the outcome families have no live source yet (no confirmed or
published episode exists, videos have no public read, appearances are not modelled) —
they stay withheld outside the stress fixtures until those facts exist.

Two data notes worth carrying to the sweep: `/api/v2/speakers/{slug}/stats` and
`.../nominations` returned 1,000 total signatures for Richard Heart (930 on JRE) while the podcast
side returns 1,186, which reads like the PostgREST 1,000-row cap (g13) on the speaker aggregate;
and prod's `/api/v2/kols?period_days=` still returns the all-time total (the g139 fix is on
develop, not main), so a real 7-day speaker figure comes only from summing the per-show windowed
counts.
