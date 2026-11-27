# Podcast index P5 (appearances) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show where a person has appeared, from the index's `episode_speakers`: an automatic "Appeared" on both nomination tables that opens our episode page, and a "Recent Appearances" section on speaker pages.

**Architecture:** One rule for what counts as a public appearance, in `services/podcastIndex/appearances.ts`, used twice: as a derived table joined into the shared nomination list builder (`services/nominations/lists.ts`, so the podcast leaderboard, the speaker board and their Load more / sort actions all get it in their existing statement), and as a list builder that rides the speaker page's content statement as one more part. "Appeared" is worked out at read time (never written) by one pure precedence function, and rendered by one shared badge.

**Tech Stack:** Next.js 16 App Router (Server Components), Drizzle over the generated schema, `db/bundle.ts` builders, PGlite tests (`npm run test:pglite`), Jest + RTL.

**Spec:** `docs/superpowers/specs/2026-10-07-podcast-index-design.md` §4.5 (the appearance rule), §8.1 (Appeared, R2), §8.2 (speaker section). Scope cut in chat 2026-10-28: notifications (§8.3), the admin confirm-episode suggestion, episode chips and podcast "With" lines (§8.4) and the section's quote line are out.

## Global Constraints

- CLAUDE.md §3: services take `(db, input)`, no `next/*`/`react`/`@/app/**` imports; no new RPC, view, index, API route or cache tag; no migration in P5.
- Reads follow the data path (services playbook §4): no new statement and no new wave on either page; parts ride the existing board and content statements.
- Never hand-edit `db/schema.ts`, `db/relations.ts`, `db/demoSchema.generated.ts`, `db/schema.fingerprint`.
- People are keyed by profile id, linked by slug (rule 17). Links through `SiteLink`; artwork through `next/image` via the existing `ShowArtwork` primitive.
- Public rows only: `resolution = 'resolved'`, `profile_id` set, `confidence >= speakers.publicMinConfidence` (default `0.9`, read from `app_configs` key `podcast_index_settings` inside the statement). Admin links carry `confidence = 1`.
- Appearance roles: `guest`, `panelist`, `correspondent`, `moderator` (`APPEARANCE_ROLES`, `schemas/podcast-index/speakers.ts`), or `host` when the person is not in `podcast_hosts` for that show.
- Floor: `speaking_ms >= 120000`, or credited-only (`label IS NULL`) with `name_source IN ('title','description')`.
- Grace: a detected appearance counts as "Appeared" when `published_at >= first_vote_at - 7 days`.
- Dates format in UTC, no clock read in a cached render: "Appeared · Oct 3" (`MMM d`), "On before · Mar 2024" (`MMM yyyy`).
- Every new component: designed empty state, light and dark; the engineer approves the mockup first (Task 1).
- Copy register: plain, short (`docs/german-copy.md`).
- No new analytics event: following a badge or a row is a page view, and the nominate flow captures its own submit (analytics playbook: capture in a Server Action's `effects`).
- The Admin Hub's layout card reads the manifest, so the new section is reorderable and hideable there with no extra work.

## Review Focus

1. A host speaking on their own show is never an appearance there, but the same host guest-hosting another show is (Task 2 test `host on own show is not an appearance; guest-hosting is`).
2. A nomination with no vote yet (`firstVoteAt` null) and a detected appearance reads "Appeared", not "On before" (Task 3 test `no first vote → appeared`).
3. An episode with no `published_at` still links and reads "Appeared" with no date (Task 3 test `undated appearance → appeared, no date`).
4. A link below the public confidence, or unresolved, shows nowhere: no badge, no section row (Task 2 test `below publicMinConfidence is not public`).
5. A show with no slug renders the badge without a link rather than a broken URL (Task 4 test `no podcast slug → badge without link`).

---

### Task 1: Mockups for approval (stop)

**Files:**
- Create: `<scratchpad>/p5-mockups.html` (not committed)

- [ ] **Step 1:** Build one static page showing, in light and dark at 390 and 1440 px:
  - the badge in each kind: "Appeared · Oct 3" (links to our episode page), "Appeared" (admin, no detection), "Scheduled", "Contacted", "On before · Mar 2024" (muted);
  - a podcast leaderboard row and a speaker board row with the badge in place;
  - the "Recent Appearances" section with 3 rows (artwork, episode title, show · date · role · minutes, "with" names, "Nominate for another show"), modelled on the prototype's Conversations rail (`app/(app)/prototypes/speakers/_components/sections/Conversations.tsx`);
  - its empty state: the section is absent (no frame).
- [ ] **Step 2:** Screenshot both themes, show the engineer, and wait for approval. Apply changes before Task 4.

### Task 2: The appearance rule and its reads

**Files:**
- Create: `services/podcastIndex/appearances.ts`
- Modify: `services/podcastIndex/index.ts` (exports)
- Test: `services/__tests__/pglite/appearances.pglite.ts`

**Interfaces:**
- Produces:
  - `appearanceRows(db: Db, scope: { podcastId?: IdRef; profileId?: IdRef })`: an unawaited select of the public appearance rows in scope (episode id, slug, title, image, published_at, podcast id/slug/name/image, profile id, role, speaking_ms), the §4.5 rule in its `where`.
  - `latestAppearancePerPair(db: Db, scope: { podcastId?: IdRef; profileId?: IdRef })`: a derived table (`.as("pair_appearance")`), `distinct on (podcast_id, profile_id)` newest `published_at` (nulls last), columns `podcastId`, `profileId`, `episodeSlug`, `podcastSlug`, `title`, `publishedAt`.
  - `profileAppearancesQuery(db: Db, input: { profileId: IdRef; limit: number })`: builder for the section, newest first, each row with `with` = up to 3 other public appearance rows of the same episode (`{ name, slug }`).
  - `toProfileAppearance(raw): ProfileAppearance` and `listProfileAppearances(db, { profileId: string; limit: number }): Promise<ProfileAppearance[]>`.
  - `interface ProfileAppearance { episode: { id: string; slug: string; title: string; imageUrl: string | null; publishedAt: string | null }; podcast: { id: string; slug: string | null; name: string; imageUrl: string | null }; role: SpeakerRole; guestHost: boolean; minutes: number | null; with: { name: string; slug: string | null }[] }`.

- [ ] **Step 1: Write the failing PGlite tests** (fixture: one show with host H in `podcast_hosts`, a second show, person P, five episodes):
  - `public appearance roles count` (guest, panelist row present);
  - `host on own show is not an appearance; guest-hosting is` (H host on own show absent; H host on the second show present, `guestHost: true`);
  - `the 2-minute floor, unless credited by title or description` (90 s labelled row absent; `label` null + `name_source 'title'` present; `label` null + `'manual'` absent);
  - `below publicMinConfidence is not public` (0.85 absent at default 0.9; present after setting `speakers.publicMinConfidence` to 0.8 in `app_configs`; `needs_review` absent);
  - `latest per pair` (two appearances on one show → the newer; null `published_at` sorts last);
  - `newest first, limit, and who else was on` (limit 2 honoured; `with` lists the other public guest, not P, not the host on own show).
- [ ] **Step 2:** Run `npm run test:pglite -- appearances` → FAIL (module missing).
- [ ] **Step 3:** Implement the module. The confidence threshold is a scalar subquery: `coalesce((select (value::jsonb #>> '{speakers,publicMinConfidence}')::real from app_configs where key = 'podcast_index_settings'), 0.9)`. The scope filter uses whichever of `podcastId` / `profileId` is set (both `IdRef`).
- [ ] **Step 4:** Run → PASS. `EXPLAIN` `latestAppearancePerPair` with 100k seeded rows on PGlite and note the plan and time in the task's commit message (one scan per statement).
- [ ] **Step 5:** Commit `feat(podcast-index): one appearance rule over episode_speakers, P5's reads`.

### Task 3: List rows carry their appearance; one precedence rule

**Files:**
- Modify: `services/nominations/lists.ts` (left join `latestAppearancePerPair` on the row's pair; map it), `services/nominations/types.ts` (`NominationListRow.appearance`)
- Create: `services/nominations/badge.ts`, export from `services/nominations/index.ts`
- Modify: `services/__tests__/pglite/_oracle/listCore.ts` (emit `appearance: null`; header notes the P5 addition)
- Test: `services/__tests__/nominationBadge.test.ts`, extend `services/__tests__/pglite/nominationLists.pglite.ts`

**Interfaces:**
- Consumes: `latestAppearancePerPair` (Task 2).
- Produces:
  - `NominationListRow.appearance: NominationAppearance | null`, `interface NominationAppearance { podcastSlug: string | null; episodeSlug: string; title: string; publishedAt: string | null }`.
  - `type NominationBadgeKind = "appeared" | "scheduled" | "contacted" | "on_before"`.
  - `type NominationBadgeLink = { kind: "episode"; podcastSlug: string; episodeSlug: string } | { kind: "url"; url: string }`.
  - `interface NominationBadge { kind: NominationBadgeKind; on: string | null; link: NominationBadgeLink | null; note: string | null }`.
  - `nominationBadge(row: Pick<NominationListRow, "status" | "appearance" | "firstVoteAt">): NominationBadge | null`, `APPEARED_GRACE_DAYS = 7`.

- [ ] **Step 1: Write the failing tests.** `nominationBadge.test.ts`, one `it` per line, first match wins:
  - `admin appeared wins, and links our episode when one is detected` → `{ kind: "appeared", on: <published>, link: episode }`;
  - `admin appeared with no detection links the admin URL` → `link: { kind: "url" }`, `on: null`;
  - `detected on or after first vote minus 7 days → appeared` (boundary: exactly 7 days before → appeared; 7 days + 1 s before → on_before when no admin status);
  - `admin scheduled beats a detection before the first vote`; `admin contacted likewise`;
  - `detected before the first vote → on_before`;
  - `no first vote → appeared`; `undated appearance → appeared, no date`;
  - `accepted with nothing detected → null`.
  - `nominationLists.pglite.ts`: `a row carries its latest public appearance on that show` (and `null` for a pair with none; an appearance on another show is not this row's).
- [ ] **Step 2:** Run `npx jest services/__tests__/nominationBadge.test.ts` and `npm run test:pglite -- nominationLists` → FAIL.
- [ ] **Step 3:** Implement. `appearance` is always on (Load more and sort go through the same runner).
- [ ] **Step 4:** Run both, plus `npm run test:pglite -- nominationBundles podcastWaves profileWaves` → PASS, wave counts unchanged.
- [ ] **Step 5:** Commit `feat(nominations): rows carry their detected appearance; one Appeared precedence`.

### Task 4: One badge on both tables

**Files:**
- Create: `app/_shared/sections/browse/NominationStatusBadge.tsx` (server component; `HoverTip` for the note; episode link via `SiteLink` to `episodePath(podcastSlug, episodeSlug)`, admin URL as an external link)
- Modify: `app/(app)/podcasts/[slug]/_lib/loaders/bundles.ts` (carry `badge: nominationBadge(r)`), `lib/podcast/v3Types.ts` + `lib/podcast/v3Mappers.ts` (`V3Nominee.badge`), `app/(app)/podcasts/[slug]/_components/sections/LeaderboardSection.tsx` (delete the local `STATUS` and `StatusBadge`; render the shared badge at both call sites)
- Modify: `app/(app)/profiles/[slug]/_lib/speakerBoard.ts` (`SpeakerNomination.badge`), `app/(app)/profiles/[slug]/_components/sections/BoardSection.tsx` (badge beside the show name, desktop and mobile rows)
- Test: `app/_shared/sections/browse/__tests__/NominationStatusBadge.test.tsx`

**Interfaces:**
- Consumes: `NominationBadge`, `nominationBadge` (Task 3).
- Produces: `NominationStatusBadge({ badge }: { badge: NominationBadge | null })`, rendering nothing for null.

- [ ] **Step 1: Write the failing test:** each kind's label (`Appeared · Oct 3`, `Appeared`, `Scheduled`, `Contacted`, `On before · Mar 2024`); `episode link → /podcasts/<show>/episodes/<episode>`; `admin url → external link with rel noopener`; `no podcast slug → badge without link`; `null → renders nothing`.
- [ ] **Step 2:** Run `npx jest app/_shared/sections/browse/__tests__/NominationStatusBadge.test.tsx` → FAIL.
- [ ] **Step 3:** Implement to the approved mockup (Task 1); wire both tables.
- [ ] **Step 4:** Run it, plus `npx jest "app/\(app\)/podcasts" "app/\(app\)/profiles"` → PASS.
- [ ] **Step 5:** Commit `feat(nominations): one clean status badge on both tables, Appeared opens our episode page`.

### Task 5: "Recent Appearances" on speaker pages

**Files:**
- Modify: `lib/profile/sections.ts` (manifest `{ id: "appearances", label: "Appearances", defaultOrder: 3, defaultVisible: true }` after `swipe`, later defaults +1; registry `appearances: { id: "appearances", configKey: "appearances", seedKeys: [], nav: "Appearances", rendered: true }`; both id unions)
- Modify: `services/profiles/page.ts` (content statement part `appearances: jsonRows(profileAppearancesQuery(db, { profileId: profileRefWhen(slug, shown("appearances")), limit: limits.appearances }), sql\`s.n\`)`; `ProfilePageContent.speaker.appearances: ProfileAppearance[]`)
- Modify: `app/(app)/profiles/[slug]/_lib/loaders/page.ts` (limit `L.appearances = 10`, `EMPTY_CONTENT`), `_lib/pageData.ts` (`appearances: async () => (await content()).speaker.appearances`)
- Create: `app/(app)/profiles/[slug]/_components/sections/AppearancesSection.tsx`
- Modify: `app/(app)/profiles/[slug]/_lib/sectionRegistry.tsx` (entry with `hasContent: async (m) => (await m.data.appearances()).length > 0`, skeleton sized from the mockup)
- Test: `lib/profile/__tests__/sections.test.ts`, `lib/profile/__tests__/sections.registry.test.ts`, `services/__tests__/pglite/profileLayout.pglite.ts` (runs as is), `app/(app)/profiles/[slug]/_components/__tests__/AppearancesSection.test.tsx`

**Interfaces:**
- Consumes: `profileAppearancesQuery`, `toProfileAppearance`, `ProfileAppearance` (Task 2); `model.voteHref` (the nominate flow with the speaker filled in).
- Produces: `AppearancesSection(props: SectionProps)`.

- [ ] **Step 1: Write the failing tests:** manifest ids now include `appearances` after `swipe`; a stored layout without it gets it at its default; `AppearancesSection` renders each row's title as a link to our episode page, `Guest host` for `guestHost`, `42 min` for minutes, "with" names linked by slug, and "Nominate for another show" to `model.voteHref`; no rows → the registry's `hasContent` is false.
- [ ] **Step 2:** Run the four test files → FAIL.
- [ ] **Step 3:** Implement to the approved mockup.
- [ ] **Step 4:** Run them, plus `npm run test:pglite -- profileWaves profileReveal profileLayout profileContent` → PASS, wave counts unchanged.
- [ ] **Step 5:** Commit `feat(profiles): Recent Appearances on speaker pages`.

### Task 6: Demo mode

**Files:**
- Create: `mocks/demo/fixtures/episodeSpeakers.ts`, register in `mocks/demo/fixtures/index.ts`
- Modify: `mocks/demo/OUT_OF_DEMO_SCOPE.ts` (drop `episode_speakers`)

- [ ] **Step 1:** Rows on the Carmack JRE episode (`mocks/demo/fixtures/episodes.ts`): Joe Rogan `host`, John Carmack `guest` (`resolved`, `confidence 0.97`, `speaking_ms 5400000`), dated so JRE's leaderboard reads "Appeared · Jul 30" and Carmack's page lists it.
- [ ] **Step 2:** Run `npm test -- coverage` → PASS; `DEMO_STRICT=1` walk of `/podcasts/<jre>` and `/profiles/<carmack>` shows both.
- [ ] **Step 3:** Commit `chore(demo): Carmack's JRE appearance for P5`.

### Task 7: Docs, gates, browser pass, push

**Files:**
- Modify: `docs/routes/profile.md` (section table, bundle map: the content part), `docs/routes/podcast.md` (the board row's appearance), `docs/features/podcast-index/architecture.md` (Appearances row: built; P5 surfaces; what was cut), `docs/features/podcast-index/tech-debt.md` (the profile lookup index decision; the cut §8.3/§8.4 items), `docs/features/podcast-index/playbook.md` if a rule's mechanics changed.

- [ ] **Step 1:** Update the docs above.
- [ ] **Step 2:** `npx tsc --noEmit` → 0; `npm test` → green; `npm run test:pglite` → only the known pre-existing failure; eslint on changed files → 0; `cd ops-runner && npm run typecheck` → 0.
- [ ] **Step 3:** Browser pass on the demo server: both tables and the speaker section at 390 and 1440 px, light and dark; screenshots to the engineer.
- [ ] **Step 4:** Update PR #2447's description (P5 section, tests), commit, push.

### Task 8: Every named guest is linked or created (engineer, 2026-10-28)

Runs before Task 7. The engineer's rule: every speaker the index names is linked to a dLogos profile or found by web search and added, so it becomes an appearance. P3 built this lane (`ops-runner/src/podcastIndex/speakers/{eligibility,plan,identifyLoop}.ts`, `services/podcastIndex/identify.ts`); it shipped off.

**Files:**
- Modify: `supabase/migrations/20261028120000_podcast_index_speakers.sql` (seed `creation.enabled` true, `creation.minSpeakingMs` 120000), `schemas/podcast-index/settings.ts` (`DEFAULT_SPEAKER_SETTINGS` the same)
- Modify: `ops-runner/src/podcastIndex/speakers/eligibility.ts` (drop the `tracked` condition: an on-demand episode of an untracked show identifies its guests too, under the on-demand cap), its caller in `plan.ts`
- Test: `ops-runner/src/__tests__/podcastIndexEligibility.test.ts` (or the file that covers `identifyEligible`), the settings defaults test, `services/__tests__/pglite/podcastIndexSettings.pglite.ts` if it reads the seed

- [ ] **Step 1: Write the failing tests:** `an untracked show's guest is eligible`; `a guest speaking 2 minutes is eligible at the default floor` (119 s not, 120 s yes); `defaults turn creation on`.
- [ ] **Step 2:** Run `cd ops-runner && npx jest eligibility settings` → FAIL.
- [ ] **Step 3:** Implement; the `minSpeakingMs` default now equals the appearance floor (Global Constraints), so anyone who would count as an appearance can be identified.
- [ ] **Step 4:** Run → PASS; `cd ops-runner && TZ=UTC npm test` green.
- [ ] **Step 5:** Docs: architecture (creation on by default; the same-name check is now a quality check, not a gate), tech-debt (P3 gate entry reworded), `deploy.md` cutover (creation runs once speakers run; staging first). Commit `feat(podcast-index): every named guest is linked or created by web search`.
