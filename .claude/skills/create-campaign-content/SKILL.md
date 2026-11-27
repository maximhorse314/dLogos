---
name: create-campaign-content
description: Use when the user types /create-campaign-content or asks to generate marketing content / campaign assets (tweets, threads, video scripts, outreach, telegram posts) for a nomination and file them into Airtable. Works off a NOMINATIONS record in the dLogos 2 base.
---

# Create Campaign Content

Generates the marketing asset suite for one nomination campaign and files each asset as a row in the Airtable **CONTENT** table, linked to its **NOMINATIONS** record (the row's `CONTENT` column fills in automatically via the link mirror). Claude writes the content itself — there is no external LLM API call and no API key in this skill.

Base: **dLogos 2** — `appLLj6qatrZkKj5W`. NOMINATIONS table id: `tblLEps6xL6KxJk2g`. Schema below verified 2026-07-22 from the base's own API docs.

## Step 1 — Gather inputs (always first)

Ask the user in ONE message for both, then wait:

1. **The Airtable record** — a record URL (`https://airtable.com/appLLj6qatrZkKj5W/.../recXXXXXXXXXXXXXX`), a bare `rec…` id, or the nomination name ("Gavin Newsom x The Joe Rogan Experience").
2. **The content brief** (every line optional — "defaults" is a fine answer):

```
🎭 Tone to lean into (e.g. moral clarity, playfully absurd, brutally honest):
🎞️ Asset types to prioritize (default: Tweet Series, Video Script, Twitter Thread, Substack Article, LinkedIn Post, Newsletter Mention, Outreach Templates, Telegram Post):
🛑 Asset types to avoid or minimize:
🧵 Specific tweet or post concepts to try:
🗣️ Script ideas or soundbites:
📽️ Visuals or aesthetic references (links or ideas):
🔗 Related content to reuse or remix:
```

If the user already gave a record link and/or brief in their message, don't re-ask for what you have. A partial brief is fine — proceed with defaults for the rest.

## Step 2 — Resolve Airtable access

Try in order; use the first that works:

1. **Airtable MCP connector** (claude.ai / desktop): any connected Airtable MCP server works — load its tools via ToolSearch (`list_records`, `describe_table`, `create_record` etc.) and pick one whose list-bases result shows `appLLj6qatrZkKj5W`. A 403 `INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND` means the connector's grant doesn't include this base yet — see Failure modes.
2. **REST with a token from env**: `AIRTABLE_PERSONAL_TOKEN` or `AIRTABLE_ACCESS_TOKEN` from repo-root `.env.local` or the shell env. NEVER print the value — extract with `TOKEN=$(grep -E '^AIRTABLE_(PERSONAL|ACCESS)_TOKEN=' .env.local | head -1 | cut -d= -f2-)` and check presence only (`[ -n "$TOKEN" ]`). Calls: `curl -H "Authorization: Bearer $TOKEN" "https://api.airtable.com/v0/appLLj6qatrZkKj5W/<TABLE>"` (table NAMES work in paths, url-encoded). Rate limit 5 req/s per base.
3. **Neither works** → stop and tell the user exactly this: reconnect the Airtable connector in claude.ai settings so the OAuth grant includes "dLogos 2" (adding the base in Airtable alone doesn't propagate — re-consent is required), or add an `AIRTABLE_PERSONAL_TOKEN` with access to `appLLj6qatrZkKj5W` to `.env.local`.

## Step 3 — Fetch the campaign

1. Parse the record id: regex `rec[A-Za-z0-9]{14}` (no match → ask for the link again: open the record → Copy record URL). If given a name instead, search NOMINATIONS with `filterByFormula` = `SEARCH("<lowercased name>", LOWER({Nomination}))` and confirm the match with the user if more than one row returns.
2. GET the NOMINATIONS record. Source material = every populated field among: `Hook`, `Why This Matters`, `Why Now Hook`, `Conversation Angles`, `Topic Angle`, `Research Input`, `Campaign Type (Lite Code)`, `[AI] Decay Speed`, `Lifecycle`, `Notes` — plus the user's brief.
3. CTA link = `dLogos URL`, falling back to `Lite URL`. If both are empty, ask the user for the nomination page URL before generating (every asset needs the CTA).
4. Dereference display names (link fields hold record ids only): every id in `Guests` → CONTACTS (`tblx1h0jgnmC9i0Yz`, primary `Contact Name`), joined with " & " when there are several; `Podcast[0]` → PODCASTS (`tblA9TYKfgqjVvtrH`, primary `Podcast Name`).

## Step 4 — Resolve asset types

List CONTENT_TYPES records (primary field `content_type_name`). For each asset type you'll produce, look for a matching row (case-insensitive name match): if found, read its `description` and `mini_sop` and follow them as authoring guidance for that asset, and remember the record id for linking. No match = still generate (using the playbook below); just skip the type link. Never create CONTENT_TYPES rows.

Asset list = the default eight (Step 1) minus the user's avoid-list, reordered/extended by their prioritize-list.

## Step 5 — Generate the assets

You write every asset yourself, one at a time, from the campaign source material + brief. Voice: this is a dLogos nomination campaign — fans coordinating to get **{Guest}** on **{Podcast}** by voting/signing at the nomination page. CTAs say vote / add your signature / join, never petition-speak.

Global rules (apply to all assets):
- NO hashtags in tweets or telegram posts.
- Tweets never carry the CTA URL inline — whichever tweet in a phase drives the CTA gets the link in a second, attached reply tweet (algorithm). Same for the thread.
- Work the strongest material (Hook / Why This Matters / Why Now) into the copy; don't paraphrase it flat.
- Honor the brief: tone, concepts, soundbites, visual references, remix material.

Per-asset playbook (from the original campaign playbook; a CONTENT_TYPES `mini_sop` overrides on conflict):

- **Tweet Series** — four labeled phases, 2–3 tweets each:
  1. *Pre-launch*: anticipation — teasers, countdown, an intriguing hook (provocative question / surprising fact); include visual suggestions (GIFs, teaser images, short clips).
  2. *Launch*: the announcement — why this conversation matters, clear CTA; link in the attached second tweet; suggest a visual.
  3. *Middle*: milestones and social proof — celebrate signature counts, notable endorsements; suggest milestone graphics/screenshots.
  4. *Closing*: urgency — "only X hours left", collective impact, CTA link in the attached tweet.
- **Video Script** — 15–30 seconds ONLY. Scene descriptions + dialog.
- **Twitter Thread** — numbered, tweet-by-tweet text.
- **Substack Article** — short piece with a clear beginning, middle, end.
- **LinkedIn Post** — professional register, native to the platform.
- **Newsletter Mention** — a snippet ready to drop into a newsletter.
- **Outreach Templates** — email/DM samples for three audiences: the speaker, influencers/amplifiers, partner orgs.
- **Telegram Post** — community announcement, exciting, a few relevant emojis.

## Step 6 — Preview gate

Before touching Airtable, show the user a compact preview: one line per asset (name + opening line + word count), plus anything you skipped and why. Ask for a go-ahead. Only write after they confirm; if they want edits, revise and re-preview.

## Step 7 — File into Airtable

First fetch the CONTENT table schema (connector describe-table / REST meta API) — it confirms the field names below still exist and gives the table id used in Step 8's links. Then create one CONTENT row per asset. Fields:

| Field | Value | Notes |
|---|---|---|
| `Content Name` | `<Asset Type> — <Nomination>` | e.g. `Tweet Series — Gavin Newsom x The Joe Rogan Experience` |
| `Copy Draft` | the full asset text | long-text body field |
| `Nomination` | `["<recId>"]` | link field on CONTENT → NOMINATIONS. This mirrors into the NOMINATIONS row's `CONTENT` column automatically. |
| `CONTENT_TYPES` | `["<type recId>"]` | only when Step 4 matched a row |
| `Link Included` | the CTA URL | plain URL field, safe |
| `Visual Required?` | `true` | only when the asset includes visual suggestions |
| `Visual Specs` | the visual suggestions | only when present |

Hard rules:
- **Write the link from the CONTENT side only.** NOMINATIONS has TWO similar link fields (`CONTENT` fldBrSYTCZLeobtkG and `Content` fldAbbMqjjb3ZU2CG) — never write either directly; setting CONTENT's `Nomination` field updates the right one for free.
- **Never set a select field to an unverified option.** `Content Status`, `Content Type`, `Created By` etc. are single/multi selects with unknown option lists — writing a new value 422s, and `typecast: true` silently mints new options into the team's taxonomy. Omit them unless you've confirmed the exact option exists (via table schema/describe).
- REST batching: max 10 records per POST (`{"records":[{"fields":{...}}, …]}`); MCP connector: one create per record is fine.
- On a 422 `UNKNOWN_FIELD_NAME`: re-fetch the CONTENT table schema, reconcile the field name, retry once. Don't guess variants.

## Step 8 — Report

Tell the user: how many rows created, each `Content Name` with its record URL (`https://airtable.com/appLLj6qatrZkKj5W/<CONTENT tblId>/<recId>` when the table id is known from schema, else just the record id), and that the NOMINATIONS row's CONTENT column now shows them.

## Schema reference (verified 2026-07-22)

- **NOMINATIONS** `tblLEps6xL6KxJk2g` — primary `Nomination` (formula "{Guest} x {Podcast}"). Context fields: `Hook`, `Why This Matters`, `Why Now Hook`, `Conversation Angles`, `Topic Angle`, `Research Input`, `Campaign Type (Lite Code)`, `dLogos URL`, `Lite URL`, `[AI] Decay Speed`, `Lifecycle`, `Notes`, `Priority`. Links: `Guests`→CONTACTS, `Podcast`→PODCASTS, `CONTENT`→CONTENT (do not write), `Linked Campaign`, `Content` (legacy-ish duplicate — do not write).
- **CONTENT** (get table id from schema at runtime; the NAME works in REST paths) — primary `Content Name` (text). Body: `Copy Draft` / `Copy Final` (long text). Links: `Nomination`→NOMINATIONS (the one you write), `CONTENT_TYPES`, `Campaign`, `THREADS`, `SEGMENTS`, `PODCAST_CLIPS`, `INSPIRATION`, `LITE_CANDIDATES`, `Podcast Featured`, `Speaker Featured`. Selects (options unverified — omit): `Content Status`, `Content Type`, `Content Pillar`, `Content Bucket`, `Content Goal`, `Priority`, `Created By`, `CTA Type`. Safe extras: `Link Included` (url), `Visual Required?` (checkbox), `Visual Specs` (long text).
- **CONTENT_TYPES** — primary `content_type_name` (text); per-type `description` + `mini_sop` are authoring guidance; read-only for this skill.
- **CONTACTS** `tblx1h0jgnmC9i0Yz` primary `Contact Name` · **PODCASTS** `tblA9TYKfgqjVvtrH` primary `Podcast Name`.

Fields do get renamed — on any field-related error, trust a fresh schema fetch over this reference, and update this file in the same change.

## Failure modes

- **403 on the base (both connectors)** → the OAuth grant predates the base being shared. User must reconnect/re-authorize the Airtable connector (claude.ai → Settings → Connectors) and tick "dLogos 2", or provide a PAT in `.env.local`. Don't retry in a loop.
- **Record not found** → wrong base or a view URL without a record; ask for the record link again (open the record → Copy record URL).
- **Empty context fields** → generate anyway from Guest × Podcast + the brief, but say so in the preview; flag that the row is missing Hook/Why This Matters (a real data gap the team fills in Airtable — see j133: blanks are usually data-entry gaps, not code bugs).
- **Secrets** — never echo token values into output (presence checks only); this skill must never contain or receive a pasted API key.
