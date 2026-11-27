# LLM-generated trending polls — implementation design

**Status:** Proposed, awaiting sign-off. Nothing built.
**Author:** Fable (for @ankit), 2026-08-09
**Prototype it replaces:** `/prototypes/polls` (widgets + card anatomy already reviewed
through 4 rounds — see `prototypes/polls/components/`). This spec makes them real.
**Architecture doc:** [`docs/features/polls/architecture.md`](../../../features/polls/architecture.md) (Planned)

---

## 1. What we are building

A poll is a short question with 2–4 options, **attached to a real platform object**
(a nomination, a speaker, a podcast, or later a topic), generated daily by an LLM
from what is actually happening in the world this week, categorised against
`constants/categories.ts`, and answerable by any fan.

**In scope:** schema, generation pipeline, voting, admin control, docking the
existing widgets onto real pages.

**Out of scope (deliberate):** poll comments; poll-driven notifications/email;
poll results feeding any ranking or booking decision; user-authored polls (host
authoring is a plausible phase 6, not this one).

### The rule that shapes everything

Polls do not close on a clock. A poll stays **open** until a host or editorial
acts on it, at which point it is **decided** and keeps its receipt. That was
Ankit's round-4 ruling on the prototype and it is now a schema fact: there is no
`closes_at` column, and no countdown copy anywhere.

---

## 2. Design pillars

1. **A poll can never be about something we do not have.** The subject is a real
   foreign key, enforced by the database, not a string the model wrote.
2. **"Trending" must be evidenced.** Every generated poll carries the grounded
   sources it was written from. No sources, no poll.
3. **Reuse the seeding pipeline; do not fork it.** Prompt registry → zod output
   schema → ops-runner `/ai/generate` → admin write API → `WRITE_TABLE_POLICY`.
   Polls become one more section in a machine that already exists.
4. **Polls publish themselves; admins can always intervene.** Generation goes
   live without a queue (Ankit, 2026-08-09), and the safety net is four standing
   admin powers — edit the prompt, edit the poll, hide it, fix its links —
   rather than a gate in front of it. See §8.
5. **Every poll points at a real dLogos page.** The subject always resolves to a
   speaker or a podcast on the platform; where an option names someone we do not
   have, the admin resolves it through the existing web-people search, which
   creates a verified profile.
6. **One registry, one helper.** Question shapes, categories and settings each
   have a single source; callers never carry inline lists.

---

## 3. Data model

Three new tables. All migrations gated on @arnob's review before they touch dev
(n13) and must pass `npm run migrations:check-order` **after committing** (g103).

### 3.1 `polls`

```sql
CREATE TABLE public.polls (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Subject: exactly one of these is set. Real FKs, not a generic id.
  subject_nomination_id uuid REFERENCES public.podcast_nomination_metadata(id) ON DELETE CASCADE,
  subject_speaker_id    uuid REFERENCES public.profiles(id)                    ON DELETE CASCADE,
  subject_podcast_id    uuid REFERENCES public.podcasts(id)                    ON DELETE CASCADE,
  subject_topic_id      uuid REFERENCES public.topics(id)                      ON DELETE CASCADE,
  CONSTRAINT polls_exactly_one_subject CHECK (
    num_nonnulls(subject_nomination_id, subject_speaker_id, subject_podcast_id, subject_topic_id) = 1
  ),
  subject_type text GENERATED ALWAYS AS (
    CASE WHEN subject_nomination_id IS NOT NULL THEN 'nomination'
         WHEN subject_speaker_id    IS NOT NULL THEN 'speaker'
         WHEN subject_podcast_id    IS NOT NULL THEN 'podcast'
         ELSE 'topic' END
  ) STORED,

  kind         text NOT NULL CHECK (kind IN ('guest','format','cause')),
  archetype    text NOT NULL,              -- constants/pollArchetypes.ts key
  -- Permalink. Minted ONCE at insert from the question + a short suffix, the
  -- podcasts-slug convention. Editing the question must NEVER change it: a
  -- shared link that rots is worse than a slug that reads slightly stale.
  slug         text NOT NULL UNIQUE,
  question     text NOT NULL,
  stake        text NOT NULL,              -- what the result changes, one clause
  categories   text[] NOT NULL DEFAULT '{}',  -- canonical slugs, registry-validated

  -- open      = public (the default: generation auto-publishes)
  -- draft     = held back: an entity-shaped option could not be linked and the
  --             `requireLinkedOptions` setting is on, or an admin is editing
  -- hidden    = admin pulled it; reversible, keeps its votes
  status       text NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open','draft','hidden','decided','archived')),
  opened_at    timestamptz,               -- set when status → open
  hidden_at    timestamptz,
  hidden_by    uuid REFERENCES public.profiles(id),
  edited_by    uuid REFERENCES public.profiles(id),  -- last admin to touch the copy
  edited_at    timestamptz,
  decided_at   timestamptz,
  decided_by   uuid REFERENCES public.profiles(id),
  outcome      text,

  -- Provenance. A generated poll must be able to show its work.
  source        text NOT NULL DEFAULT 'ai' CHECK (source IN ('ai','admin','host')),
  generation_id uuid,                     -- groups one run's output
  evidence      jsonb NOT NULL DEFAULT '[]'::jsonb,  -- [{title,url,publisher,published_at}]
  model_meta    jsonb NOT NULL DEFAULT '{}'::jsonb,  -- provider, model, prompt version, tokens

  votes_count  integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT polls_decided_needs_date CHECK (
    (status <> 'decided') OR (decided_at IS NOT NULL)
  ),
  CONSTRAINT polls_ai_needs_evidence CHECK (
    (source <> 'ai') OR (jsonb_array_length(evidence) > 0)
  )
);
```

**Why four typed columns instead of `subject_type` + `subject_id`.** Postgres has
no polymorphic foreign key. A generic `subject_id` cannot be constrained, so a
deleted podcast silently leaves polls pointing at nothing, and nothing in the
database stops the generator writing a subject that never existed — which is the
exact failure this feature must not have. Four nullable FKs plus
`num_nonnulls(...) = 1` gives real referential integrity and cascade behaviour,
and the generated `subject_type` column gives readers the single discriminator
they want to filter on. `subject_topic_id` ships now, unused, so the future topic
polls need no migration.

**Nomination subject caveat.** `podcast_nomination_metadata` is the per-nomination
row (it has `id`, `podcast_id`, `nominee_profile_id`), but a row only exists once
something has written metadata for that pairing. The generator must
`upsert` the metadata row for its chosen nomination before inserting the poll —
the same row seeding already writes to. Flagged because "the nomination exists but
has no metadata row" is a silent skip otherwise.

### 3.2 `poll_options`

```sql
CREATE TABLE public.poll_options (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id     uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  position    smallint NOT NULL,            -- render order, 0-based
  label       text NOT NULL,
  -- Optional typed reference when an option IS an entity (a show, a cause, a guest).
  option_podcast_id uuid REFERENCES public.podcasts(id) ON DELETE SET NULL,
  option_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  option_cause_id   uuid,                   -- pledge cause registry key
  votes_count integer NOT NULL DEFAULT 0,
  is_winner   boolean NOT NULL DEFAULT false,
  UNIQUE (poll_id, position)
);
```

Typed option references matter: "Which mic should Saylor take first?" has options
that *are* podcasts, and the card should render their artwork rather than re-type
their names. Nullable, so a free-text option stays legal.

### 3.3 `poll_votes`

```sql
CREATE TABLE public.poll_votes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id    uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  option_id  uuid NOT NULL REFERENCES public.poll_options(id) ON DELETE CASCADE,
  profile_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  anon_id    text,                          -- shallow/anonymous voter key
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT poll_votes_has_voter CHECK (num_nonnulls(profile_id, anon_id) = 1)
);
CREATE UNIQUE INDEX poll_votes_one_per_profile ON public.poll_votes (poll_id, profile_id)
  WHERE profile_id IS NOT NULL;
CREATE UNIQUE INDEX poll_votes_one_per_anon    ON public.poll_votes (poll_id, anon_id)
  WHERE anon_id IS NOT NULL;
```

Counts are maintained by an `AFTER INSERT/DELETE` trigger on `poll_votes` that
bumps `poll_options.votes_count` and `polls.votes_count`. The grid renders 12
cards with percentages; aggregating on read would be a join per card per request.
Duplicate votes surface as Postgres `23505`, which the route catches and returns
as success — the existing signatures/shares/boosts idempotency pattern (a16).

**RLS:** `polls`/`poll_options` public-read where `status IN ('open','decided')`;
writes service-role only. `poll_votes` insert-own, read aggregate-only.

### 3.4 One read shape

A `polls_with_subject` view (or `get_polls` RPC) resolves the subject once into
`{subject_type, subject_id, subject_name, subject_image, subject_href}` so every
reader — the index, the podcast page, the rail — gets the same shape and nobody
re-implements the four-way join. This is the mark the card already renders.

---

## 4. Generation pipeline

### 4.1 The inversion that keeps it honest

The naive design — *ask the LLM what is trending, then write polls about it* —
produces polls about people and shows we do not have, and the model will happily
invent a plausible subject to satisfy the schema. So the pipeline runs
**subject-first**:

```
Stage 0  SQL       Candidate pool: real subjects with real momentum
Stage 1  Gemini    For each candidate: what actually happened this week? (grounded)
Stage 2  Gemini    Write the poll from those sources, in a chosen archetype
Stage 3  Write     Draft rows via the admin write API + WRITE_TABLE_POLICY
Stage 4  Admin     Review → publish (or auto-publish if the setting says so)
```

**Stage 0 — candidates (pure SQL, no LLM).** Nominations with signatures in the
last N days, speakers with recent vote velocity, podcasts with recent nomination
activity. Filters: minimum vote floor (do not poll a dead nomination), no open
poll already on this subject, per-show cap, subject-type mix weights. Output: an
ordered candidate list, each already carrying its FK.

**Stage 1 — grounded probe.** Prompt key `polls.trending_probe`, Gemini with
`google_search` grounding: *"What has happened involving {subject} in the last
{freshness_days} days?"* Returns `{ has_news: boolean, items: [{headline, url,
publisher, published_at, summary}] }`. A candidate with `has_news: false` is
**skipped, not fabricated** — this is the single most important rule in the
pipeline, and it is what makes the word "trending" true.

**Stage 2 — write the poll.** Prompt key `polls.generate`. Variables: subject
name/type/context, the stage-1 items, the chosen archetype, the category slug
registry (via the existing `formatCategorySlugRegistryForPrompt()`), and the
banned-shape list. Output (zod, `schemas/seeding/polls.ts`):

```ts
{
  question: string,          // <= 90 chars, ends in "?"
  stake: string,             // <= 12 words: what the result changes
  kind: "guest"|"format"|"cause",
  options: [{ label: string, entity?: {type:"speaker"|"podcast", name:string} }], // 2..4
  categories: string[],      // registry slugs only, filtered server-side
  evidence: [{ title, url, publisher, published_at }]   // >= 1
}
```

**Stage 2b — resolve option entities.** When an option names a person or a show,
the writer tries to match it to a real `profiles` / `podcasts` row and stores
`option_profile_id` / `option_podcast_id`, so the card renders that entity's
face or artwork and the option links to its dLogos page. Unmatched names stay
free text and set `polls.needs_link`, which is what the admin's "link" action in
§8.2 resolves. The poll still publishes: its **subject** is linked by
construction, and an unlinked option is a missing enhancement, not a false claim.
Set `requireLinkedOptions` if you would rather hold those in `draft`.

### 4.2 "Randomly generate the questions" → an archetype registry

Left to itself the model writes the same poll every day. New
`constants/pollArchetypes.ts` — one registry, one helper (the codebase's
taxonomy pattern):

| key | shape | applies to |
|---|---|---|
| `next_guest` | which nomination should this room push | podcast |
| `which_mic` | which show should this speaker take first | speaker, nomination |
| `episode_shape` | format/length/structure of the episode | nomination, podcast |
| `opening_question` | what should they open with | nomination, speaker |
| `must_answer` | the one question they have to answer | nomination, speaker |
| `cause_slice` | where the cause slice routes | nomination, podcast |
| `pairing_test` | who should push back on them | speaker |

Each entry declares `{ key, label, kind, appliesTo[], promptFragment, enabledByDefault }`.
The runner picks per candidate with a seeded shuffle weighted by what is
under-represented among currently open polls, so variety is a property of the
system rather than of the model's mood. Admin can disable any archetype.

### 4.3 Categories

The model returns slugs; the server runs them through the existing
`normalizeCategorySlugs()` + `filterToValidCategorySlugs()` from
`constants/categories.ts` (label→slug rescue, off-registry dropped) and caps at
3. No new taxonomy, no parallel key space — the prompt is fed from
`formatCategorySlugRegistryForPrompt()` so the model is shown exactly the slugs
that will be accepted.

### 4.4 Guardrails on what a poll may ask

Generated questions about real, named people carry reputational risk under
dLogos' name. The prompt bans, and a test asserts, question shapes that ask fans
to judge a person's character, honesty, guilt, health, or private life. Polls are
about **the conversation** — who should talk to whom, in what shape, about what.
A `constants/pollArchetypes.ts` archetype cannot be added without a banned-shape
test passing.

---

## 5. Gemini in ops-runner

ops-runner's provider registry currently holds `claude`, `grok`, `openai`
(`ops-runner/src/services/llm/providers/`). Add `gemini.ts` implementing the
same `LLMProvider` interface (`generate(req) => {text, usage, raw}`), with
`google_search` grounding passed through the existing `tools` field on the
`ai_prompts` row.

Reuse what the app already learned in `services/webPeopleSearch/provider.ts`:
raw `fetch` (no SDK), `GEMINI_API_KEY` must be **billing-enabled** — grounding
429s on the free tier. Model is admin-selectable; default `gemini-3.5-flash` for
the probe (grounding quality) and `gemini-3.5-flash-lite` for generation (cost),
both overridable per prompt row.

Env: `GEMINI_API_KEY` on both droplet PM2 apps (prod + staging).

---

## 6. Pipeline wiring — the existing 11-step checklist

Following CLAUDE.md → "Adding a new seeding section", because polls are one:

1. `schemas/seeding/polls.ts` — `PollProbeSchema`, `PollGenerateSchema`; exported from `schemas/seeding/index.ts`. Zod-only (shared contract file).
2. `constants/ai_prompt_registry.ts` — `polls.trending_probe`, `polls.generate` + `declaredVars`.
3. Migration inserting the active `ai_prompts` rows. **Edit templates with `replace()` on a needle or assert the final token set in a `DO $$` block** — a wholesale `SET user_prompt` clobbered a live prompt once already (g78).
4. `services/seeding/hydrateVariables.ts` → the worker's native `hydrateVariables.ts`: non-empty value for every declared var.
5. `schemas/admin-ops/polls.ts` + `pollOptions.ts` — `.strict()` insert/update schemas matching `formatRows` exactly.
6. `ops-runner/src/services/writes/policy.ts` — `WRITE_TABLE_POLICY` for `polls` and `poll_options` (a missing entry is not a build error; it silently rejects every op and reads as "generated nothing", g90). Policy test first.
7. `constants/seedSectionRegistry.ts` — a `SeedSection` with `formatRows` stamping attribution and constants server-side.
8. Client adapter in `components/admin/sections/sectionAdapters.ts` for the review UI.
9. New ops-runner job `polls-generate` via `defineBackgroundJob` (never construct `InMemoryQueue` in a route), status-tracked in `background_jobs`.
10. `ops-runner/src/services/structured/debugFixtures.ts` — a schema-valid fixture per new prompt key. Build-enforced.
11. Admin seeding tracker, if polls become a tracked page section.

Note `seedOneSection` is `rows.map(buildUpdateOp)` since 2026-08-04 (g89), so a
multi-row section is supported — polls needs it (one poll + N options).

---

## 7. Scheduling

The house pattern is **pg_cron + `SECURITY DEFINER` function + `net.http_post`**
(`share_reminder_sweeper`, `pledge_expiry_sweeper`). Same shape here:

- pg_cron fires `public.generate_polls_batch()` hourly.
- The function reads `app_configs` for the environment and the polls settings,
  **returns early unless it is due** — so cadence is an admin setting, not a
  migration. It also refuses to run outside the configured environment (the same
  guard the notifier functions use).
- It `net.http_post`s the ops-runner `POST /jobs/polls-generate` with the worker
  API key.

This keeps the schedule editable from the dashboard and puts zero scheduling
logic in Vercel (which has no cron config in this repo today).

---

## 8. Admin dashboard

### 8.1 Settings — one validated blob, not fifteen rows

`app_configs` is key/value text, and fifteen discrete keys would be miserable to
edit and impossible to validate together. One key, `polls_generation_settings`,
holding zod-validated JSON, read through `services/appConfig/getPollsSettings`
mirroring `getSeedingGuardrails` (fail-safe: unreadable ⇒ generation **off**,
the opposite default from seeding because this writes public content).

| Setting | Default | Why an admin wants it |
|---|---|---|
| `enabled` | `false` | Master switch. Off until you say go. |
| `autoPublish` | `true` | Generated polls go live immediately (your call). Flip off to hold everything in `draft`. |
| `requireLinkedOptions` | `false` | On: hold a poll in `draft` until every entity-shaped option resolves to a dLogos page. |
| `runsPerDay` / `hourUtc` | `1` / `13` | Cadence without a migration. |
| `pollsPerRun` | `3` | Volume per run. |
| `maxOpen` | `24` | Total open polls; generation stops at the cap. |
| `maxOpenPerSubject` | `1` | Never two live polls about one nomination. |
| `maxOpenPerShow` | `3` | Stops one big show flooding the index. |
| `subjectMix` | `{nomination:.5, speaker:.3, podcast:.2}` | What the polls are about. |
| `archetypes` | all on | Turn off question shapes you dislike. |
| `candidateWindowDays` | `14` | How far back momentum counts. |
| `minSubjectVotes` | `10` | Do not poll a dead nomination. |
| `freshnessDays` | `7` | How recent the news must be. |
| `requireEvidence` | `true` | Off is a deliberate, visible choice. |
| `provider` / `model` / `temperature` | gemini / 3.5-flash / 0.7 | Per-run override of the prompt row. |
| `optionCountMin/Max` | `2` / `4` | Card shape. |
| `autoArchiveAfterDays` | `30` | Retire polls nobody voted in. |
| `debugMode` | `true` in non-prod | Fixtures, zero LLM spend. |
| `slackChannelId` | unset | Post each batch for review. |

### 8.2 One Polls tab, everything in it

`pages/admin/index.tsx` is a flat `activeTab` switch over
`components/admin/*Section.tsx`. Add **one** `PollsAdminSection` that owns
everything poll-related — no deep-linking out to the AI tab, no settings hidden
somewhere else. Four panes:

| Pane | What it holds |
|---|---|
| **Polls** | Every poll, any status. Filters: status, subject type, show, source, and an **unlinked** filter. Row actions: edit, hide/show, decide, archive, re-target subject, link an option, open permalink, copy link. |
| **Prompts** | The two poll prompt keys, edited in place. |
| **Settings** | The ~19 settings in §8.1, plus the master switch. |
| **Runs** | `background_jobs` history for `polls-generate` — per run: candidates considered, skipped for no news, written, failed — plus **Run now**. |

Polls auto-publish, so the powers below are the safety net and they **ship in
the same phase as generation**, not after it.

**1. Modify the prompt** — in the Polls tab, not elsewhere. No new API and no
new client: `components/admin/seeding/promptClient.ts` already has
`fetchActivePrompts` / `savePromptEdits` against
`pages/api/v2/admin/ai-prompts/[key].ts` (PUT is an upsert on the active row),
and today it has **no UI consumer at all** — only its test. The Prompts pane is
that consumer. Edit system prompt, user prompt, provider, model or
`model_params`; the next run uses it.

Carry g78 into the editor as a **visible check**, not a comment: a template
whose `{{tokens}}` drift from the prompt key's `declaredVars` throws
`PromptVarError` on every generation — that is how `nomination.catalysts` failed
100% of the time in production for days without anyone noticing. The pane diffs
tokens against `declaredVars` and refuses to save on a mismatch.

**2. Edit the poll.** Inline editing of question, stake, options (label + order),
kind, categories and outcome, writing through the admin write API against the
`.strict()` schemas. Every edit stamps `edited_by` / `edited_at`, so an
admin-corrected poll is distinguishable from raw model output when you later
judge how the prompt is doing.

**3. Show / hide.** A per-poll toggle: `open ↔ hidden`, reversible, votes
preserved (hiding is not archiving). Public reads filter to
`status IN ('open','decided')`, so hiding takes it off `/polls`, the podcast
page and the rails in one move. Plus a global pause that stops the next run
without unpublishing what is already live.

**4. Fix the links.** Every poll's **subject** is linked by construction. This
power covers the rest:
- an option naming a person or show we did not match (`needs_link`) gets a
  **Link** action — the same search overlay used elsewhere, and when the person
  is not on dLogos at all, the **web-people search** path
  (`POST /api/v2/profiles/from-web-search` → `createProfileFromWebPerson`,
  which verifies the X handle via Apify before persisting it, PR #1943) creates
  a real profile and links it;
- **Re-target** moves a poll to a different subject if the model picked a
  reasonable question about the wrong room;
- the tab shows an "unlinked" filter so this is a two-minute sweep, not a hunt.

Run now submits the same ops-runner job the cron does and streams its
`background_jobs` status through the existing `useBatchJobs` hook.

---

## 9. Voting, API, analytics

- `GET /api/v2/polls` — public read (`withPublicReadApi`), filters
  `subject_type`, `subject_id`, `podcast_id`, `status`, `category`; CDN-cached.
- `GET /api/v2/polls/[slug]` — one poll with options and (if the caller has
  voted) results. **Keyed on slug, not id**, so the permalink page and the API
  agree on one identifier and a shared link never needs a uuid.
- `POST /api/v2/polls/[id]/vote` — `withApiSecurity`; body `{option_id}`;
  anonymous voters allowed via the shallow-auth anon key; idempotent on 23505;
  returns the full result payload so the widget reveals immediately.
- `PATCH /api/v2/admin/polls/[id]` — edit copy / hide / show / decide / archive /
  re-target subject / link an option (the four powers in §8.2).

Anonymous voting is allowed (Ankit, 2026-08-09): the anon key comes from the
shallow-auth identity already in `localStorage`, so a signed-out fan gets one
vote per poll and a signed-in one is attributable. Both paths hit the same
unique indexes.

**One chokepoint for casting a vote:** `services/polls/castPollVote.ts` owns the
POST *and* the `captureEvent` — the lesson from the two parallel vote-write paths
(g122, d12). Every surface (index card, podcast-page inline, rail strip) calls
the same hook, so capture is structural.

`ANALYTICS_EVENTS.polls`: `viewed`, `voted`, `shared` (already routed through
`useShare` in the prototype), `results_revealed`. Registered in
`docs/analytics-events.md` in the same change.

---

## 10. Frontend

The design is done and reviewed — `prototypes/polls/components/` (card, strip,
inline, marks, voter stack, blur-until-vote). Promote to `components/polls/`,
swap the static `POLLS` array for the API, keep the three renderings:

- `/polls` — the index (already matches the `/podcasts` + `/speakers` anatomy by
  importing `explore-delphi`'s stylesheet).
- `/polls/[slug]` — **the permalink**, §10.1.
- **Podcast page** — `PollInline` as a v3 section, registered in the section
  manifest so hosts can hide/reorder it via `page_config`.
- **Nomination + speaker pages** — `PollStrip` in the rail.

Server-rendered via a loader in `lib/load-polls.ts`, TanStack Query for the
mutation with optimistic reveal and rollback.

### 10.1 Permalinks

Every poll gets its own shareable page at **`/polls/<slug>`**, rendering that
poll specifically.

**Routing trap, and it is a real one.** `next.config.js` carries a username
catch-all — `/:username((?!home|podcasts|profiles|…).*)` → `/profiles/:username`
— whose exclusion list already names every real top-level route (`explore`,
`podcasters`, `episodes`, `blog`…). `/polls` is not in it. Today `rewrites()`
returns a **plain array**, which Next treats as `afterFiles`, so filesystem
routes win and `pages/polls/*` would resolve correctly by luck of that default.
That is too subtle to rely on: **add `polls` to the exclusion list** in the same
change. Both protections, because someone converting `rewrites()` to
`beforeFiles` later would otherwise silently send every poll permalink to a
profile lookup.

**The page.** SSR (`getServerSideProps`) rather than ISR — vote counts move, and
crawlers need real OG tags per poll. `Cache-Control: s-maxage=60` (shorter than
`/explore`'s 300 because results change). Content:

- the poll at full size, with the same blur-until-vote behaviour and the same
  `castPollVote` chokepoint as every other surface;
- its subject mark, linking to that speaker's or show's real dLogos page — the
  permalink is the poll's home, but the subject is why it exists;
- the stake, categories, and (decided polls) the outcome receipt;
- "More polls on this show / about this speaker", read off the same subject FK;
- for admins only, the evidence links the model generated from.

**SEO.** A `SEOHead` variant plus JSON-LD as a `QAPage`/`Question` — the closest
honest schema.org type for a question with suggested answers, and rich-result
eligible. `noindex` while `status = 'draft'` or `'hidden'`.

**OG image.** Phase 1 reuses the subject's existing share card (the canvas
pipeline in `lib/canvas-share/`, keyed on `profiles.slug` per d10). Phase 2 adds
a poll card rendering question + subject mark + option count. Do not block the
permalink on the image.

**This changes the share target, and improves it.** The prototype's share button
links the show page, with a comment explaining that a poll has no page of its
own. It has one now. Every rendering — index card, permalink, inline, strip —
shares `{kind:"content", contentType:"poll", contentSlug, title: question,
url: SITE_URL + "/polls/" + slug}` through the same `useShare` chokepoint. The
awkward compromise disappears.

---

## 11. Rollout

Each phase is independently shippable and useful on its own.

| Phase | Ships | Depends on |
|---|---|---|
| **1** Schema + read + permalinks | 3 tables (incl. `slug`), RLS, view/RPC, `GET /api/v2/polls` + `/api/v2/polls/[slug]`, `/polls` index and `/polls/[slug]` permalink with SEO/JSON-LD, catch-all exclusion, share pointed at the permalink | — |
| **2** Voting | `poll_votes`, trigger counts, `castPollVote` chokepoint + analytics, widgets answerable everywhere | 1 |
| **3** Generation **+ admin** | Gemini provider, 2 prompt keys, schemas, write policy, `polls-generate` job, candidate SQL, archetype registry, settings resolver, the single Polls tab (Polls / Prompts / Settings / Runs), Run now. Debug fixtures only | 1 |
| **4** Go live | `enabled: true` with the real model, on staging first | 3 |
| **5** Schedule + dock | pg_cron function, `PollInline` on podcast pages, `PollStrip` on rails, section manifest | 2, 4 |

**Generation and admin ship together, and that is a direct consequence of
auto-publish.** With no review queue in front, the edit / hide / link controls
*are* the safety mechanism; shipping the generator a week earlier would mean a
week where the only way to remove a bad poll is a SQL statement. Phase 3 runs on
fixtures throughout, so nothing reaches fans (and nothing costs money) until
phase 4 flips one setting.

**Cost, rough:** at 3 polls/day, one grounded probe plus one generation per
candidate with ~2 candidates skipped per published poll ≈ 15 Gemini calls/day.
Flash-lite pricing puts this in cents/day; the cap that actually matters is
`maxOpen`, not spend.

---

## 12. Risks and open decisions

**Decisions taken** (Ankit, 2026-08-09)
1. **Auto-publish**, with four standing admin powers instead of a review queue:
   edit the prompt, edit the poll, show/hide, fix the entity links (§8.2).
2. **Anonymous voting allowed.**
3. **All three subject types** in the generation phase, including
   speaker-directed polls, as the reviewed prototype shows.
4. **`take` cut.** Three kinds: guest, format, cause. Every poll decides
   something a show can act on, which is what keeps the stake line honest.

**Risks**
- *A poll about a real person reads as an editorial claim, and now it is public
  the moment it is written.* This is the sharpest one and it is the direct cost
  of auto-publish. Three mitigations, all pre-publication because there is no
  gate: the archetype registry (a poll can only take one of seven approved
  shapes), the banned-shape test (nothing that asks fans to judge a person's
  character, honesty, guilt, health or private life), and the requirement that a
  poll cite grounded sources. The post-publication mitigation is hide, which is
  one click and reversible. Recommend running phase 4 on **staging for a week**
  and reading every poll it writes before enabling prod.
- *Grounding quality.* Gemini's `google_search` returns citations, but a
  publisher can still be wrong. Evidence is stored and shown to the admin; it is
  not shown to fans in phases 1–5.
- *Momentum ≠ interest.* Candidate SQL picks what moved, which may not be what
  fans want to answer. Watch vote-through rate per archetype and prune.
- *Two vote systems.* Poll votes are not nomination signatures and must never be
  summed with them; separate tables, separate events, no shared helper.
- *Anonymous voting is gameable.* One vote per anon key, and the key lives in
  `localStorage`. Fine for a directional signal; do not let poll results feed
  anything that ranks or books.
