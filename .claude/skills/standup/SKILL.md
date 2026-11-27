---
name: standup
description: Use when the user types /standup or asks for a daily standup / what-shipped-today summary. Pulls today's git commits on develop and main and today's Linear "Done" tickets, then writes a non-technical recap grouped by theme, separating what shipped to production from what's still sitting on develop.
---

# Standup

Daily standup recap for the dLogos team. Combines git history (origin/develop, origin/main) with Linear completed tickets into a single human-readable summary that a non-technical teammate can follow.

## When to Use

- User types `/standup` (the literal trigger).
- User asks for "what shipped today", "standup summary", "what went out to prod today", or a daily recap.

Do NOT use when:
- The user wants a sprint-wide or weekly summary — that's a different scope.
- The user wants a technical changelog with file-level detail — give them `git log` directly.

## Output Shape

The final report has two sections:

1. **Shipped to production today** — commits already on `origin/main`, grouped by theme. Each theme is a short heading + 1–3 plain-English bullets. Reference Linear ticket IDs as markdown links when known.
2. **On develop, not yet in production** — anything in `origin/develop..origin/main` reverse range (i.e. on develop but not main).

End with a one-line "Net for the day" stat (e.g. "8 Linear tickets to Production, 1 to Testnet, across 3 releases").

Tone: easy for a non-technical team to understand. Translate commit prefixes (`feat`, `fix`, `perf`) into user-visible outcomes. Avoid jargon like "SSR seed" or "RPC" — say "loads faster on first paint".

## Workflow

### 1. Establish "today"

Use the user's local date (from the environment header). Linear's `completedAt` is UTC, so a single local day can span two UTC dates — when filtering Linear results, accept either UTC date that overlaps the local day.

### 2. Pull git in parallel

Run all four in one tool batch:

```bash
git fetch origin --quiet
git log origin/main --since="<YYYY-MM-DD> 00:00" --until="<next day> 00:00" --pretty=format:"%h | %ai | %s"
git log origin/develop --since="<YYYY-MM-DD> 00:00" --until="<next day> 00:00" --pretty=format:"%h | %an | %s" --no-merges
git log origin/main..origin/develop --pretty=format:"%h | %s" --no-merges
```

- The main log shows what shipped (includes merge commits with PR numbers).
- The develop log shows authored work (skip merge noise).
- The `main..develop` range shows commits that did NOT make it to prod yet — these go in the "On develop, not yet in production" section.

If a release window is wide (e.g. multiple develop→main merges in a day), look for the PR numbers in the merge commit subjects and call them out: `[#1725](https://github.com/dLogosOrg/dlogos/pull/1725)`.

### 3. Pull Linear

Use the `linear-server` MCP. If it's not authenticated, run `mcp__linear-server__authenticate` first and ask the user to authorize, then resume.

Call `mcp__linear-server__list_issues` with `updatedAt: -P2D` and `limit: 100`. The response can be large — if the tool returns a "result exceeds maximum allowed tokens" file pointer, parse the JSON file with python instead of re-reading via tool.

Filter to issues where:
- `statusType == "completed"`
- `completedAt` starts with today's date (in UTC; accept yesterday's UTC date too if local timezone offset makes it ambiguous)

For each, capture: `id`, `title`, `status` (note "Done (on Production)" vs "Done (on Testnet)" — Production = on `main`, Testnet = on `develop` only), `url`, `gitBranchName`.

### 4. Cross-reference

For every Linear ticket marked Done today, check whether a commit on `main` plausibly maps to it (by branch name like `feature/bld-2150`, by ticket ID in the commit message, or by topic keywords from the title). If a ticket has no obvious commit from today, it likely shipped in an earlier release and was marked Done today by deploy verification — still include it in the production section.

Conversely, scan today's commits for any `BLD-NNNN` references in subjects and confirm they appear in your Linear list. If a commit cites a ticket not in the Linear "Done today" list, surface it anyway (Linear status may just be lagging).

### 5. Group by theme

Pick 4–6 themes that fit the day's work. Common dLogos themes:

- **Campaign placements** (featured spotlights on profile / podcast pages)
- **Mobile vote experience** (engage modal, sticky vote bar, share)
- **Hero / page redesigns**
- **"Start a Campaign" entry points** (engage modal routing)
- **Polish & reliability** (skeleton states, retries, filter pills, copy)
- **Admin**
- **Performance** (SSR, polling, caching)
- **Payments**

Bias toward fewer, fatter themes over many one-bullet themes. A theme with one item is fine if it's significant (e.g. crypto on Stripe).

### 6. Translate commit messages

| Commit fragment | Plain English |
|---|---|
| `feat(payments): enable crypto/stablecoins on on-session Stripe checkouts` | Pledgers can now pay with crypto on Stripe checkout |
| `perf(...): SSR seed first signatures page` | First page of signatures renders server-side — faster load |
| `fix(engage): mobile camera aspect ratio` | Fixed stretched mobile camera framing |
| `refactor(nominate): route entry points through engage modal` | All "Start a Campaign" buttons now open the engage modal |
| `chore(...): drop unused import` | (skip — not worth surfacing) |

Drop pure chores, build fixes, and import cleanups unless they're the whole story for an item.

## Quick Reference

| Step | Command / Tool |
|---|---|
| Fetch latest | `git fetch origin --quiet` |
| Today on main | `git log origin/main --since=... --pretty=format:"%h \| %ai \| %s"` |
| Today on develop | `git log origin/develop --since=... --no-merges` |
| On develop, not main | `git log origin/main..origin/develop --no-merges` |
| Linear done today | `mcp__linear-server__list_issues` with `updatedAt: -P2D` |
| Auth Linear | `mcp__linear-server__authenticate` if needed |

## Repo-Specific Notes

- Production branch is `main`. Develop branch is `develop`. Releases go via `develop` → `main` merge PRs (regular merge, not squash).
- Linear team prefix is `BLD-` (Build team). The Linear org URL is `https://linear.app/dlogos/issue/BLD-NNNN`.
- GitHub repo for PR links is `dLogosOrg/dlogos`.
- "Done (on Production)" = shipped to main and live. "Done (on Testnet)" = on develop only. Reflect this in the report — Testnet items go in the "On develop, not yet in production" section even if Linear says Done.

## Common Mistakes

- **Listing every commit as its own bullet.** Group by theme. The non-technical reader wants 4–6 themes, not 25 commits.
- **Mixing develop-only work into the production section.** The single source of truth is `git log origin/main..origin/develop` — anything in that range is NOT live yet. Linear status can lag and is not authoritative for this.
- **Forgetting Linear cross-check.** Tickets get marked Done by deploy verification, sometimes for work that landed days ago. Without checking Linear, you'll miss items that shipped today but had commit dates earlier in the week.
- **Leaving raw commit prefixes.** `feat(payments):` is not user-facing. Translate every bullet.
- **Including chores/build fixes.** Skip them unless they're the whole point of a theme.
- **Asking the user to authenticate Linear silently.** If `mcp__linear-server__list_issues` returns nothing or errors, run `authenticate` and tell the user to approve the URL — don't just write the report without Linear data.
