# Admin Hub — production card sweep + phase 4 wire-up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox syntax.

**Goal:** The approved 15-family card library becomes what production actually renders (default OG cards + the hub gallery), CTA overrides reach generation, and the Admin Hub replaces the pencil + "Custom share templates" button on the three live pages.

> **RETIRED (2026-08-19).** All five tasks shipped. Delete this plan and the four
> earlier admin-hub plans + the design spec when the PR merges; `docs/features/admin-hub/architecture.md`
> is the durable record. One goal above was revised in flight: the hub does NOT replace
> the pencil — it drives it (`HubToolHost`). The "Custom share templates" button IS gone.


**Architecture:** The candidates renderer (`lib/canvas-share/candidates/`) already draws every family off `CandidateData`; the sweep swaps the LEGACY draw functions behind the existing `ensure*` chokepoints (storage paths/codes byte-identical, so the OG/SSR contract never moves) and threads `ctaLabel`/`ctaStyle` from the persisted share-overrides into `resolveCta`. Phase 4 mounts `AdminHubButton` (exists since phase 1) on the three pages behind the admin gate and retires the two old entry points; the hub's ShareCards section renders the real families with `availability()`.

**Tech Stack:** existing canvas pipeline, TanStack hub, Radix. **Spec:** docs/superpowers/specs/2026-08-17-admin-hub-design.md §5, §9, §13.

## Global Constraints
- Storage contract FROZEN: same bucket, same paths (`share/guest/<slug>/<key>/{gd,gc,gt,gr,gh}.jpg`, `share/podcast/<slug>/pd.jpg`, `share/speaker/<handle>/sd.jpg`), same HEAD-check + invalidation semantics. Only the DRAWN PIXELS change.
- The renderer half of CTA: `ShareOverrides.ctaLabel/ctaStyle` (persisted, schema'd in 3a) reach `resolveCta`; absent → each family's default. `style:"none"` = no button.
- Person gold / show violet; German register; no fabricated numbers — `availability()` gates the hub gallery; the DEFAULT card always renders (it never fabricates).
- Every task: tsc 0, eslint 0 on changed files, scoped jest green, `next build --no-lint` EXIT 0 when pages change; g148 test placement; whole-directory staging discipline per task; push after each commit (authorized).
- The legacy draw functions are DELETED when their last caller moves (no dead twins); `docs/architecture/{admin-hub,share-cards}.md` updated in the same commits.

### Task 1: Production default cards render the new register
**Files:** Modify `lib/canvas-share/generate.ts` (the five guest-tone draws + podcast pd + speaker sd swap to `drawCandidate`/`renderCandidate` with mapped `CandidateData`: guest default/tones → `nomination-default` with the tone's text variant via `copy.ts` tone lines; pd → `podcast-default`; sd → `speaker-default`), Create `lib/canvas-share/candidates/fromGenerateOpts.ts` (pure mappers `DefaultShareImagesOpts`→`CandidateData`, incl. effective-override images ALREADY resolved by the chokepoint + `cta` from overrides), Delete the superseded legacy draw modules once unreferenced (`git grep` each before deleting), Test `lib/canvas-share/__tests__/fromGenerateOpts.test.ts` + structural test that every `ensure*` draws via the candidates renderer.
**Interfaces:** Consumes `resolveEffectiveShareImages` output + `ShareOverrides.ctaLabel/ctaStyle`; Produces unchanged storage writes.
- [ ] Failing tests for the mappers (tone→variant, cta default per family, override cta wins, X-less) → implement → green → commit.

### Task 2: Hub ShareCards renders the real library
**Files:** Modify `components/admin/hub/sections/ShareCardsSection.tsx` + `data/{mock,live}.ts` + `types.ts` (the gallery lists the entity kind's FAMILIES from the candidates registry with `availability()` — available render live to canvas w/ download + Send-to-composer; withheld grey with the reason; CTA controls already exist and now drive the previews), reuse `prototypes/share-cards/components/CandidateCanvas.tsx` by EXTRACTION into `components/admin/hub/CandidateCanvas.tsx` (the prototype imports the shared one; no duplicate). Tests: section renders available+withheld from a fixture; download name; composer handoff carries the rendered blob.
**Interfaces:** Consumes `availability`, `renderCandidate`, `resolveCta`; the live `cards()` view supplies the data the families need (extend the route/types where a family needs a field the view lacks — `current`-style null semantics, never 0).
- [ ] TDD per the above → commit.

### Task 3: Wire-up — the hub replaces the pencil + custom-templates button
**Files:** Modify `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, `components/podcast/v3/V3PodcastPage.tsx` (or its section-nav admin slot), `components/profile/KOLProfileView.tsx`: mount `AdminHubButton` (phase-1 component; admin-gated exactly like the pencil was — isDLogosEmail) with the page's entity ref; REMOVE the `CustomShareTemplatesAdminDialog` trigger button; the PENCIL (`AdminEditButton`) STAYS but loses its share-templates item if it has one — the hub's Tools section already deep-links Seed/Manage (registry from phase 1; verify each tool opens the REAL modal on these pages — `SeedingModal` lazy ssr:false on the nomination page, ManageModal etc. — wire `toolsRegistry` handlers to the pages' existing modal state). Delete `components/nomination/CustomShareTemplatesAdminDialog.tsx` + its hook if unreferenced after this (git grep first; the legacy admin routes STAY — the hub uses them via customTemplatesDb).
**Interfaces:** Consumes `AdminHubButton{entity}` + `toolsRegistry`; Produces zero non-admin visual change (test: signed-out render byte-stable).
- [ ] TDD (render tests per page: admin sees the button, non-admin nothing; tools open the page's modals) → `next build` → commit.

### Task 4: /admin Hub tab + closeout
**Files:** Modify `pages/admin/index.tsx` (new "Hub" tab, BOTH bars, g144 — `__tests__/pages/admin/adminTabs.test.ts` must stay green with the new id), Create `components/admin/HubAdminSection.tsx` usage wiring (exists since phase 1 — mount it with entity search defaulting to live source), retire `pages/prototypes/admin-hub.preview.tsx`'s reason-to-exist note (page stays for now, marked development-only). Docs: architecture docs updated (sweep + wire-up sections), `docs/tech-debt.md` (legacy `nomination_custom_share_templates` drop now unblocked → phase-5 note), spec/plan retirement note. FULL gates: tsc, eslint, full jest (baseline-named), `next build --no-lint`, check-order.
- [ ] TDD → commit → push.

### Task 5: Admin URL aliases on /d/ (added 2026-08-19, Ankit)

**Files:** Create `supabase/migrations/20260820100006_url_aliases.sql` (+ pgTAP), `pages/d/[alias].tsx`, `pages/api/v2/admin/hub/links.ts`, `components/admin/hub/sections/LinksPanel.tsx`; Modify `components/admin/hub/{types,copy}.ts`, `data/{mock,live}.ts`, `sections/OverviewSection.tsx`, `schemas/adminHub.ts`, docs.
**Decisions (Ankit):** prefix `/d/`; 307 redirect to the canonical page derived from CURRENT slugs (never a stored path); targets all three kinds; managed from the hub Overview; live collision check before confirm.
- [ ] Table `url_aliases`: `alias` unique lowercase-kebab 3–60 CHECK, typed refs (`entity_type/podcast_id/profile_id` + per-kind CHECK), `created_by uuid`, `disabled boolean default false`, timestamps; service-role only. pgTAP.
- [ ] `pages/d/[alias].tsx` GSSP: service-role lookup (alias lowercased) → derive destination (podcast `/podcasts/<slug>`, speaker `/profiles/<slug>`, nomination `/podcasts/<podcastSlug>/guests/<profileSlug ?? handle>`) → `{redirect: {destination + incoming query passthrough, permanent: false}}`; unknown/disabled/dangling → `{notFound: true}`. No page body ships.
- [ ] Admin route: GET (list for entity + `?check=<alias>` availability), POST (create; zod alias format; 409 with a user message on taken), DELETE (or `disabled` toggle). Envelope; attribution from the gate.
- [ ] Hub: `LinksPanel` in Overview — list, copy (`dlogos.xyz/d/<alias>`), create with as-you-type availability (debounced check), disable; mock + live sources; German-register copy.
- [ ] Tests: alias format/collision, GSSP redirect per kind + passthrough + 404s, panel states; demo-coverage decision for the new table.
