# Playbook: documentation

Two levels, three kinds, one index, one report format. The mechanics behind CLAUDE.md §1, §2,
§4 and §6.

## 1. What goes where

| Kind | Reader | Holds | Never holds |
|---|---|---|---|
| `architecture.md` | humans | design pillars, core components with files, data flow, trade-offs, strengths and weaknesses, the principles its playbook enforces, one Mermaid diagram | instructions, history, debt |
| `playbook.md` | agents | the detailed how-to: files, patterns, parameters, checks, traps | design rationale, debt |
| `tech-debt.md` | agents | only what must improve, labelled and sorted by severity, each with its fix | done items, praise |

- **Feature set**: `docs/features/<feature>/{architecture,playbook,tech-debt}.md`; a large
  subsystem may add `architecture-<topic>.md`. Concern: is the logic correct, reusable and
  complete; where are the gaps.
- **Route**: one file, `docs/routes/<route>.md`, with three fixed sections `## Architecture`,
  `## Working notes`, `## Tech debt`, written with the same rules as the three kinds. A page
  group sharing one page system (the browse indexes) shares one file. Concern: is the client
  performant (cache tiers, bytes, CLS, prefetch), are the right events captured, are the
  components well designed and cached, what is missing. It links to feature docs and
  playbooks; it never repeats them.
- **Shared playbooks**: `docs/playbooks/{page,services,actions,caching,docs}.md`.
- **App-level architecture**: `docs/architecture.md`, the human summary of the principles the
  playbooks enforce.
- **Cross-cutting debt**: `docs/tech-debt.md`, only debt owned by no feature or route.
- **Index**: `docs/README.md`. A doc not in the index does not exist.
- **Archive**: `docs/archive/<date>-<topic>/` for superseded docs kept for reference; never
  linked from code or current docs except the index's archive line.

## 2. Rules

- A guideline lives in exactly one doc; everything else links to it.
- Brevity is a hard requirement. Tables over prose, one sentence per idea, no history in
  architecture or playbooks (history goes to tech-debt as a fix, or to the archive).
- Code comments are pointers: at most two lines for a local invariant plus a one-line link to
  the playbook section. Narratives, measurements and histories go in docs.
- Specs and plans (`docs/superpowers/specs/*`, `docs/superpowers/plans/*`) are scaffolding: when the feature ships, move them to `docs/archive/superpowers/` and point live references at the feature or route doc (the 175 written before 2026-10-14 were archived together).
- A new architecture doc starts with its spec and is marked `Status: Planned` until the code
  lands; it is updated in the same PR as every change to the feature.
- Update, don't append: a doc describes the system as it is today.

## 3. Tech-debt entries

```
## [S2][perf] Nomination hero re-renders twice on first visit (2026-10-09)

What: … (one or two lines). Why it matters: … Fix: … Files: `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/sections/HeroSection.tsx`.
```

- Heading `## [S1-S4][label] title (YYYY-MM-DD)`, body at most eight lines.
- Labels: `bug` `perf` `seo` `a11y` `security` `gap` `dx` `cleanup`.
- Severity: **S1** fix before the next release (data, money or security at risk) · **S2** fix
  on next touch · **S3** opportunistic · **S4** nice to have.
- Sorted by severity, then date. A fixed entry is deleted, not struck through.
- When you finish a task, close what you fixed and add what you deferred, in the owning doc.

## 4. The working loop

Every change, whatever its kind (CLAUDE.md §1):

1. Before a task: read the route and feature docs you touch, then the shared playbook for each
   area. Pick the debt you can piggyback and name it in the plan (§6).
2. During: a **learning** (something measured or discovered that a doc should say) is proposed
   to the engineer as the exact doc change, and made only after their decision. An
   **architectural decision** (a new or changed rule, pattern, tier, boundary or dependency)
   ships in the same PR as its code, playbooks and docs included. The PR body opens with an
   **Architecture review (the lead)** section (the change, why, the alternatives, the playbook
   diff); `the lead` is requested as reviewer (or, on a PR opened from that account, the
   `architecture-review` label is added). No merge without their explicit approval (CLAUDE.md §2).
3. As you go: commit each finished, passing part, and before a risky step, without asking. No
   `Co-authored-by` (or any co-author or attribution) trailers. Push and open PRs as the task
   says.
4. Parallel agents: when the work splits into independent tasks (files that do not overlap, no
   shared build state), ask the engineer first, with exactly three numbered options: **1. Single
   agent**, **2. 2–4 agents** or **3. Max agents**. If the engineer does not choose (no answer, or
   only approves the plan or says "go"), use **2. 2–4 agents**. Each agent works in its own
   temporary git worktree on its own branch, next to the main worktree, and runs its own `npm ci`
   there: a `node_modules` junction to the main worktree breaks Turbopack ("points out of the
   filesystem root"). Tests and checks run in parallel too: each worktree has its own build, test
   server port and test shard, so none shares `.next` or a port. When they finish, one agent
   merges their branches and removes the worktrees. Agents in one worktree never build, commit or
   switch branches at the same time.
5. After, in the same PR: the route or feature architecture doc updated; the playbook updated
   if a rule's mechanics changed; piggybacked debt deleted and new debt logged; the index
   updated if a doc was added. A PR that changes behaviour without its docs is not done.

## 5. Templates

**Route doc**

```
# <Route path>

## Architecture
Status · path · what it is for · section registry (table) · reads (service, tier) · writes
(action, event) · metadata and share card · Mermaid of the wave · trade-offs.

## Working notes
Where things are (files) · page-specific gates and quirks · verification numbers (before and
after) · what measurement overturned here.

## Tech debt
Entries per §3.
```

**Feature architecture**

```
# <Feature>
Status · design pillars · key considerations · core components and files (table) · data flow
(Mermaid) · trade-offs · strengths and weaknesses · principles the playbook enforces (links).
```

**Feature playbook**

```
# Playbook: <feature>
Scope · the rules (MUST FOLLOW) · how to add or change X (numbered) · checks · traps.
```

## 6. Plans and reports

Every plan and every report uses the same headings (CLAUDE.md §6). Plain language, short
sentences, no filler. Drop a heading that is empty; add one only when the work needs it.

```
Plan                                   Report
- Context: the cause or need (2-3)     - Done: what changed, one line each
- Plan: the steps, numbered            - Verified: checks run and results, with numbers
- Architecture: change or "no change"  - Architecture / Docs: what was updated
- Docs: playbooks and route/feature    - Tech debt: resolved / added
  docs to update, one line each        - Not done / risks: what is missing and why
- Tech debt: piggyback / will add      - Next: the next step
- Decisions needed: for the engineer
  (architecture: the lead, PR section)
```

**Worked example: plan** (illustrative)

> **Context.** Fans asked to see the newest voices first on a nomination. The Voices section
> renders one fixed order, and its read still goes through `supabase-js`.
>
> **Plan.**
> 1. Move the voices read into a Drizzle service with a `sort` of `top | recent`.
> 2. Add `sort` to the section's `params` in the registry and a `SwapSortMenu` in the body.
> 3. Bind the swap action to the service; unit test both orders on PGlite.
> 4. Measure the saved page's bytes and CLS before and after.
>
> **Architecture.** No change: a read with the standard list shape and a swap action.
>
> **Docs.** `docs/routes/nomination.md` (Architecture: section registry, reads; Working notes:
> numbers). `services.md` §6 if an RPC caller retires.
>
> **Tech debt.** Resolves the route's Voices-on-supabase-js entry (piggyback). Adds none.
>
> **Decisions needed.** Default order: keep Top, or switch to Recent?

**Worked example: report** (illustrative)

> **Done.**
> - `services/voices`: `listVoices(db, subject, { sort })`, Drizzle.
> - Voices section: Top / Recent sort through `SwapRegion`; `?voices_sort=` in the URL.
>
> **Verified.** `npx tsc --noEmit` clean; `npm test` green; `npm run test:pglite` 2 new tests
> pass; saved page 246 → 244 KB; CLS 0 at 390 and 1440 px, signed in and out.
>
> **Architecture / Docs.** `docs/routes/nomination.md` registry, reads and numbers.
>
> **Tech debt.** Resolved: Voices on supabase-js. Added: none.
>
> **Not done / risks.** The podcast page's Voices still uses the old read; same service, its
> own PR.
>
> **Next.** Point the podcast page at `listVoices`.

### The progress checklist (strict)

Multi-step work is tracked by one checklist, shown in the Plan (before any work; work always
starts with a plan), in every progress message and in the final Report (CLAUDE.md §6).

1. Two sections, always in this order: **Work** (the plan's steps), then **Verification** (tests,
   checks, enforcement of the rules and guards, docs and tech debt, and one last item: the
   definition of done, CLAUDE.md §7).
2. Every section is a numbered list starting at 1. Each item is `N. [ ] text`. No bullets.
3. Two marks only: `[ ]` not done, `[x]` done.
4. The list is fixed when the plan is made: same items, same order, same words, same numbers in
   every message. Only the marks change. Never add, drop, merge, split or reword an item.
5. Anything else (in progress, blocked, findings, decisions needed, next) goes in a **Notes**
   section under the lists, also a numbered list, referring to items by section and number
   ("Work 12").

**Worked example: a progress message** (illustrative: the Voices sort above, midway)

> **Work**
> 1. [x] Move the voices read into a Drizzle service with a `sort` of `top | recent`.
> 2. [x] Add `sort` to the section's `params` and a `SwapSortMenu` in the body.
> 3. [ ] Bind the swap action to the service.
> 4. [ ] Measure the saved page's bytes and CLS before and after.
>
> **Verification**
> 1. [x] `npx tsc --noEmit` clean.
> 2. [ ] `npm test` and `npm run test:pglite` green, both orders tested.
> 3. [ ] ESLint guards and the structural tests in `app/_shared/__tests__/` green.
> 4. [ ] `docs/routes/nomination.md` updated; the Voices debt entry deleted.
> 5. [ ] The definition of done (CLAUDE.md §7).
>
> **Notes**
> 1. Work 3 is in progress: the action is bound; its PGlite test is next.
> 2. Decision needed for Work 2: default order Top or Recent?
