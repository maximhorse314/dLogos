# Catalyst research

**Status:** Planned · **Spec:** [2026-09-28-catalyst-research-design.md](../../archive/superpowers/specs/2026-09-28-catalyst-research-design.md)

Finds people who could move a nomination, checks their X handles, and links them to the
nomination as catalysts so fans can tag them from the share step.

## Design pillars

- **A tag is a public mention.** No catalyst is saved on a model-supplied handle alone. It must
  match a profile we already hold, or pass an X lookup with a strict name match.
- **Spend only on engagement.** Research runs when a fan commits a vote or opens the share
  step, once per nomination, under a daily cap.
- **One catalyst pipeline.** Admin seeding, campaign activation and the on-demand job all
  generate and resolve catalysts the same way.
- **One identity per person.** A catalyst links to a `profiles` row; the same person across
  many nominations is one profile.
- **One way to add a catalyst.** Every writer (research, campaign seeding, the hub's invite, the
  share step's +) resolves the person its own way and hands drafts to one core,
  `services/catalysts` `addCatalysts`: the same profile is "listed", an unlinked row carrying their
  X link is adopted, a name another row holds writes nothing, anything else is a new row
  (since 2026-10-21, BLD-2573).

## Key considerations

- Gemini with an output spec in the same call does not search (measured 2026-08-18), so
  grounded generation is two calls: a short grounded brief, then the formatting prompt.
- Our database is checked before paid lookups: handle, then exact name (bio breaks ties).
  Existing catalysts are linked in `display_order`: every row our database already knows is
  linked (free), and X lookups run only while the nomination is short of the target.
- The target is `CATALYST_MIN_TAGGABLE` (6) taggable catalysts; a share step offers at most
  `CATALYST_TAGS_SHOWN` (6) so the share buttons stay in view.
- The on-demand job asks the model for people AND organizations (`catalyst_kinds`). Its
  grounded notes are mostly outlets and institutions; a people-only format step kept two or
  three names a run. Admin seeding and campaign activation keep the people-only default.
- Research only adds rows. An admin's catalyst is never overwritten, and someone already listed
  (by profile, or by the X link on an unlinked row) is never added twice: before 2026-10-21 research
  and seeding skipped only an exact name.
- Name matches are limited to public figures (reserved or KOL) with a known follower count at
  the floor, so a signed-up fan who shares a catalyst's name is never tagged in their place.
- Testing on staging needs `ops_runner_seeding_debug = false`: in debug the job is `skipped`,
  and unlinked catalysts show no pills until a real run links them.

## Core components

| File | Role |
|------|------|
| `ops-runner/src/services/llm/providers/google.ts` | Agent Platform endpoint (`GOOGLE_AGENT_PLATFORM_API_KEY` wins over `GEMINI_API_KEY`); reports `searches` |
| `ops-runner/src/services/structured/index.ts` | Two-call grounded mode: research once, then the format-and-retry loop with no tools |
| `ops-runner/src/services/structured/postGenerate.ts` | Resolution after every catalysts generation (admin review, campaign seeding) |
| `constants/ai_prompt_registry.ts` | `researchBrief` per prompt key (code-owned, length-tested) |
| `ops-runner/src/services/catalysts/` | `resolve.ts` (DB handle, DB name, X lookup, floors, exclusions, cap), `db.ts` (the resolver's deps over the app's services: `profiles.resolvePerson` / `findPublicFiguresByName`, `xProfiles.getProfile`, and `catalysts.findOrCreateCatalystProfile`, which stores our copy of the X photo, `storeXPhoto`), `research.ts` (the run; its new rows go through `addCatalysts`, as `draftOfItem` drafts) |
| `services/catalysts/research.ts` (`listResearchCatalysts`, `linkCatalystProfile`, `finishCatalystResearch`) | The run's reads and writes on Drizzle (since 2026-10-16), called by ops-runner through `callService` |
| `services/catalysts/add.ts` (`addCatalysts`, `draftOfItem`) | The one core every catalyst writer adds rows through: research, campaign seeding (`action: "service"`), `inviteCatalyst`, `addCatalystByHandle` |
| `services/catalysts/manual.ts` (`addCatalystByHandle`, `removeAddedCatalyst`: the adder's × on their own plain add); `app/_shared/share/AddCatalystGate.tsx`, `AddCatalyst.tsx` | The share step's + (Rally): add someone by X handle (checked with X, as an invite by handle is). Who gets it is `CATALYST_ADDERS` (staff, the show's `podcast_managers` and `podcast_hosts`, the engineer's call 2026-10-21), read by the action's `guard` `role` and the server gate; the service checks no role. The pill shows at once, tagged, and rolls back with the server's sentence |
| `ops-runner/src/queue/jobs/catalystResearch.ts` | The on-demand job: link existing, generate, resolve, add-only insert, finalize |
| `nomination_catalysts.catalyst_profile_id`, `nomination_catalyst_research`, `claim_catalyst_research` | Link, run record, atomic claim + daily cap |
| `services/catalysts/research.ts` (`requestCatalystResearch`), `list.ts` (`readPairCatalysts`, `getResearchStatus`); `app/_shared/share/catalystActions.ts` | Public trigger (sweep P2, 2026-10-16): cheap checks, then the claim in one Drizzle transaction under the same global advisory lock and retry clocks as the retired `claim_catalyst_research` RPC; a `claimed` run is submitted to ops-runner in the action's `effects` (`after()`). Demo mode answers `done` and claims nothing. The poll reads the list and the run's status through `loadPairCatalystsAction` (every 5 s for at most 90 s) |
| `prototypes/nominate/components/CatalystTagRow.tsx`, `Steps.tsx`, `liveData.ts`, `useLiveRails.ts` | Pills last in the open "Customize your message" section, under the message and its four tones (no Customize toggle since 2026-09-29), researching row, hover card (Radix Popover, long-press on touch), trigger + polling; `useCatalystResearchAt` / `useCatalystsAt` take the URL for surfaces that know a nomination only by its ids |
| `prototypes/spin/components/SpinCatalystTags.tsx`, `catalystTags.ts` | Catalysts as more chips of the sheet's own Tag row, next to the guest, show and host, in the Spin share step, the Spin reveal sheet and the Swipe share sheet (on /spin and on the podcast and speaker pages). Live nominations only; research is asked for when the sheet opens; the post's words are the tag state. `CatalystChip` (in `CatalystTagRow.tsx`) is the one tag button with the hover card; a sheet dresses it with its own chip class and the card carries its own tokens (`.catalystCardTokens`) because the sheet sits outside the flow's `.root`. Every catalyst row ends with `CATALYST_TAG_HINT` |
| `app/_shared/share/CatalystTagRow.tsx`, `useCatalystResearch.ts`; `app/(standalone)/nominate/_components/islands/RallyControls.tsx` | The App Router copies: the same row and hover card; trigger + polling over the two Server Actions, a nomination named by its show id and the guest's profile slug (`CatalystPair`, `lib/nominate/liveData.ts`), starting from the server's catalysts read (`app/(standalone)/nominate/_lib/data.ts`). One pill per profile |
| `constants/catalystResearch.ts` | Thresholds and caps shared by app and worker |

```mermaid
sequenceDiagram
  participant Fan as Share step
  participant API as Server Actions
  participant DB as Postgres
  participant OR as ops-runner
  participant G as Gemini (Agent Platform)
  participant X as Apify (X)
  Fan->>API: requestCatalystResearchAction
  API->>DB: count taggable, claim (advisory lock, one transaction)
  API-->>Fan: status
  API->>OR: catalyst-research job (background)
  OR->>DB: link existing catalysts
  OR->>G: call 1 grounded brief
  OR->>G: call 2 format candidates
  OR->>DB: match handle / name in profiles
  OR->>X: lookup only for unmatched
  OR->>DB: create profiles, add catalysts (addCatalysts), finalize run
  Fan->>API: loadPairCatalystsAction (poll)
```

## Trade-offs

- On demand means the first fan on a nomination may not see pills in time; triggering at the
  vote commit instead of the share step narrows that window.
- Profiles are created at generation time, before an admin reviews a draft, so a discarded
  catalyst leaves a real, verified profile behind.
- `gemini-3.5-flash-lite` is cheap and finds fewer people than larger models; the check stage
  catches fabricated handles, so weaker recall costs coverage, not correctness.

## Strengths and weaknesses

- Strength: every tag offered is traceable to a checked account or an existing profile.
- Strength: most candidates for well-known guests are already profiles, so lookups are rare.
- Weakness: the daily cap and per-instance rate limit are soft against a determined script;
  the per-nomination claim is the hard bound.
- Weakness: a profile's stored `x_follower_count` is not re-synced (g208), so the floor uses
  stale counts for existing profiles.

## Feedback and improvements

- Polls' grounded probe still makes a single Gemini call and may not search
  (see tech-debt 2026-09-28).
- The first version linked existing catalysts in no fixed order and stopped at 3 taggable, so a
  paid X lookup could run while free database matches went untried, and it asked for people
  only, so a run found two or three. Fixed 2026-09-28 (tech-debt entry resolved); migration
  `20260928170000_catalyst_research_rerun` lets nominations researched before the fix run once
  more.
- A prompt migration must set every column its own checks read: admins edit `ai_prompts` rows
  in place, and a preview branch only ever sees the seeded row. The Gemini migration failed on
  staging for exactly this reason and was fixed in place.
- An open-ended "up to 10" got 3 names from flash-lite, so the brief asks for 8 to 12 people
  and the template for 6 to 10.
