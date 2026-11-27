---
name: slack-standup
description: Use when the user types /slack-standup or asks to send / post their daily work update or standup to the #standups Slack channel. Builds the team-format standup (Today / Tomorrow / Blockers / Questions) from git + merged GitHub PRs + Linear, opens Today with a PRs-merged / tickets-closed / pending status line, then posts it to #standups via an incoming webhook.
---

# Slack Standup

Drafts an end-of-day standup, lets the user review and edit it, and posts it to the team's `#standups` Slack channel **only after the user confirms**. The user is always in the loop — you never post unreviewed. This is the *send-to-Slack, brief-bullets* sibling of the `standup` skill — that one writes a long non-technical recap for reading in chat; this one writes a short standup and delivers it to Slack on approval.

## When to Use

- User types `/slack-standup`.
- User asks to "send my standup", "post work updates to standups", "drop my update in #standups", or similar at end of day.

Do NOT use when the user wants the long themed recap displayed in chat — that's the `standup` skill.

## Prerequisites

- **`gh` CLI, authenticated** — used to read merged/open PRs (`gh pr list`). Confirm with `gh auth status`. If it's missing or unauthenticated, the status line still works without its PR/pending parts: report that to the user and build the rest from git + Linear (never fabricate PR numbers). `gh` lives at `~/.local/bin/gh`; the repo is `dLogosOrg/dLogos`.
- **`claude.ai Linear` MCP** — for tickets (mapping, closed-today, Tomorrow). May prompt to authorize once per session.
- **`SLACK_STANDUPS_WEBHOOK`** — the incoming-webhook URL for posting (shell env, then `.env.local`).

## Output Shape

Match the team's exact standup format — a dated header followed by **four fixed sections in this order**, each with its emoji. Bullets are **brief but self-explanatory** — a teammate who wasn't in the code should understand each without asking. Translate commit prefixes into outcomes; skip chores/build noise.

```
<Weekday>, <Month> <Day><ordinal> - Standup

:white_check_mark: Today
_Merged <N> PRs (#<num>, #<num>) · Closed <TEAM NNN>, <TEAM MMM> · <M> pending (#<num>)_
• <TEAM NNN - one line summarizing the ticket's work>
    ◦ <distinct piece of work on that ticket>
    ◦ <another distinct piece of work on that ticket>
• <TEAM MMM - ticket with a single piece of work — no sub-bullets needed>

:dart: Tomorrow
• <TEAM NNN - one line summarizing what's planned for the ticket>
    ◦ <distinct planned item>
    ◦ <another distinct planned item>
```

(Blockers / Questions sections are added only when there are any — see rules.)

Rules:
- **Header:** weekday + month + ordinal day, e.g. `Wednesday, June 17th - Standup`. (Weekday optional but preferred.)
- **Status line:** a single italicized line (`_..._`) directly under `:white_check_mark: Today`, before the bullets. It summarizes the day's shipping at a glance in three `·`-separated parts, in this order: **PRs merged today** (count + `#`numbers), **tickets closed today** (the `TEAM NNN` ids, from Linear), and **pending** (count of the user's still-open PRs, with `#`numbers). Drop any part that is zero — if no PRs merged, start with `Closed ...`; if nothing is pending, omit the pending part; if all three are empty, omit the line entirely. PR numbers link the day's bullets to concrete GitHub PRs; keep it to one line, never a paragraph.
- **Today and Tomorrow always appear, in that order.** **Blockers and Questions appear ONLY when there are actual blockers/questions** — if there are none, omit those sections entirely (no "No blockers." filler). When present, add `:construction: Blockers` and/or `:question: Questions` after Tomorrow, in that order.
- **One bullet per ticket — in BOTH Today and Tomorrow.** Each top-level bullet must represent a unique ticket / unique work; never repeat a ticket within a section. When a ticket had several distinct pieces of work (or several planned items), keep ONE parent bullet and add **nested sub-bullets** for each. A single piece of work = a single bullet, no children. Work with no ticket gets its own bullet.
- **Nest related work together.** Group everything that belongs to the same deliverable under ONE parent bullet, with the distinct pieces as sub-bullets — don't scatter related commits/PRs across several sibling bullets. The parent names the deliverable; the children are the parts that made it up.
- **Nested sub-bullets** are indented 4 spaces and use `◦`: `    ◦ ...`. Only nest when there are genuinely multiple distinct items under one ticket; don't create a single lonely sub-bullet.
- **Deliverable-led, plain language.** Lead each bullet with WHAT was delivered (the outcome that shipped), not the activity that produced it — "Nomination seeding shipped end to end", not "worked on seeding". Write so a **non-technical** teammate fully understands it, while a technical teammate still recognizes the real work. Stay plain by default; reach for a technical term only when no plain phrasing carries the same meaning, and when you do, pair it with the outcome (e.g. "…in the background, so large pages don't time out"). Translate low-level mechanics into their user-visible effect ("permissions bug fixed → search auto-adds new people again"); never surface code paths, library names, or acronyms (RLS, SWR, RPC, SSR).
- **Ticket IDs** are inline at the start of the parent bullet as `TEAM NNN - ` (space, not hyphen in the id): `GRO 586 - Refined the meme visuals`, `BLD 2225 - Built the page-seeding admin tool`.
- **Wording: use the team's REAL vocabulary — never invent terms.** Base each bullet on the actual git commit messages and Linear ticket titles. Use the established product/feature names that already appear there and across the team (e.g. "seeding", "nomination sections", "seeding modal", section names like "embedded media / updates / catalysts", "Phase 4/5"). **Do NOT coin new names or plain-English euphemisms** — a made-up "nomination-page tool" confuses everyone because nobody calls it that. The only things you strip are pure code identifiers that mean nothing outside the repo: function/file/variable names (`useSeedingFlow`, `seedClient`), raw endpoint paths (`/api/v2/admin/seed`), and abbreviations like RPC/SSR. Keep the real feature words; drop the code symbols. When a low-level detail matters, translate the *mechanism* but keep the *feature name*: "seeding now runs in the background so large pages don't time out" — not "wired useSeedingFlow to the async endpoint", and not "built a content tool".

## Workflow

### 1. Gather the day's commits AND merged/open PRs

Establish "today" from the user's local date. Pull every commit the user authored today across **all branches** — feature branches, hotfix branches, anything — not only what landed on develop/main:

```bash
git fetch --all --quiet
git log --all --author="$(git config user.name)" \
  --since="<YYYY-MM-DD> 00:00" --until="<next day> 00:00" \
  --pretty=format:"%h | %d | %s" --no-merges
```

(Run from each repo/worktree the user worked in if work spans more than one.) Also fold in uncommitted/local work the user mentioned in this session.

Then pull the GitHub PRs via the `gh` CLI (authenticated — see Prerequisites). PRs the user **merged today** feed both the status line and the Today bullets; the user's **still-open** PRs feed the `pending` part of the status line:

```bash
# PRs the user authored that merged today (repo is dLogosOrg/dLogos)
gh pr list --repo dLogosOrg/dLogos --author "@me" --state merged \
  --search "merged:>=<YYYY-MM-DD>" --json number,title,mergedAt,headRefName

# the user's open PRs still in flight → the "pending" count
gh pr list --repo dLogosOrg/dLogos --author "@me" --state open \
  --json number,title,headRefName,isDraft,reviewDecision
```

Today's commits + that work + today's merged PRs become the **Today** section; map a merged PR to its ticket by `headRefName` (e.g. `feature/bld-2225` → BLD 2225), the same way commits are mapped in step 2. If `gh` errors (not installed / not authed), tell the user and continue WITHOUT a PR/pending part rather than guessing PR numbers.

### 2. Pull Linear and dedup against commits

Linear is connected via the `claude.ai Linear` MCP (already authenticated at the CLI; it may prompt to authorize once in-session — if so, ask the user to approve). Call `mcp__claude_ai_Linear__list_issues` with `assignee: "me"`, `updatedAt: -P2D`, `limit: 100`. Use it three ways:

- **Map commits + merged PRs to tickets, then group by ticket → Today.** For each commit/merged PR, find its ticket by branch name (`feature/bld-2225` → BLD 2225), a ticket reference in the subject, or topic match. **Group all of a ticket's commits under ONE parent bullet** carrying the `TEAM NNN` id; if the ticket had multiple distinct pieces of work, list each as a nested `◦` sub-bullet. A ticket appears exactly once. Commits with no matching ticket get their own (ticket-less) bullet.
- **Tickets closed today → status line.** Filter to issues with `statusType == "completed"` whose `completedAt` falls on today's local day (`completedAt` is UTC, so accept either UTC date that overlaps the local day). Their `TEAM NNN` ids are the "Closed" part of the Today status line.
- **Pick Tomorrow.** From tickets with `statusType == "unstarted"` (TODO), take the **two highest-priority** (Linear `priority`: Urgent=1 > High=2 > Medium=3 > Low=4; break ties by most recently updated). Plus any obvious continuation of today's unfinished work the user mentions. Then **group by ticket the same way as Today** — one bullet per ticket, nested `◦` sub-bullets for multiple planned items on the same ticket.

### 3. Ask for Blockers and Questions

Blockers and Questions are NOT in git or Linear. Ask the user directly: *"Any blockers or questions for the team?"* If they have none (or say "skip"), **omit those sections entirely** — do not add filler "No blockers." lines. Don't invent blockers.

### 4. Draft → review → confirm (ALWAYS — never auto-post)

This is the core of the skill: **the user reviews and approves every standup before it goes to Slack.**

1. Build the message in the Output Shape above and **post it in chat as a draft** (in a code block so they see the exact text, including emojis/indentation).
2. **Stop and wait.** The user reviews it and may edit it themselves or tell you what to change. Apply their changes and show the updated draft again. Repeat until they're happy.
3. **Post only after an explicit confirmation** ("send it", "post it", "looks good", "ship it"). Anything ambiguous → ask, don't post.

**Never skip this loop, even if the user seems in a hurry.** A Slack post hits the whole team and can't be cleanly unsent. No confirmation = no post. If the user pastes their own edited version, post that verbatim.

### 5. Post to the webhook

The webhook URL is `SLACK_STANDUPS_WEBHOOK` (server-side, not `NEXT_PUBLIC_`). Read it from the **shell environment first**, then fall back to `.env.local` at the repo root. Build the JSON payload with `jq` so newlines and quotes escape correctly:

```bash
WEBHOOK="${SLACK_STANDUPS_WEBHOOK:-$(grep -E '^SLACK_STANDUPS_WEBHOOK=' .env.local 2>/dev/null | cut -d= -f2- | tr -d '"')}"
[ -z "$WEBHOOK" ] && { echo "SLACK_STANDUPS_WEBHOOK not set (checked shell env and .env.local)"; exit 1; }
MSG=$(cat <<'EOF'
<the drafted message, verbatim>
EOF
)
jq -nc --arg t "$MSG" '{text:$t}' | curl -sS -X POST -H 'Content-Type: application/json' --data @- "$WEBHOOK"
```

A successful post returns `ok`. Anything else (e.g. `invalid_payload`, `no_service`) means the webhook is wrong or revoked — report the response to the user, don't claim success.

## Common Mistakes

- **Posting without explicit confirmation.** The draft → review → confirm loop is mandatory. Show the draft in chat, wait, and only post after the user clearly approves. Never auto-post.
- **Fabricating PR numbers or a status line when `gh` is unavailable.** If `gh` can't run, say so and drop the PR/pending parts — don't guess `#`numbers. Likewise omit any status-line part that is genuinely zero rather than writing `0 pending`.
- **Claiming it sent when curl returned non-`ok`.** Report the actual webhook response.
- **Long prose bullets.** This is a standup, not the recap. Keep bullets terse — if you want full themed paragraphs, the user wanted `standup`, not this.
- **Activity-led or jargony bullets.** Lead with the deliverable, not the verb ("X shipped", not "worked on X"), and keep it plain enough for a non-technical teammate — no code paths, library names, or acronyms (RLS/SWR/RPC/SSR). Translate mechanics into their visible effect.
- **Scattering one deliverable across sibling bullets.** Related commits/PRs for the same deliverable nest under one parent bullet; don't list them as separate top-level items.
- **Building the payload with raw string interpolation.** Newlines and `*`/quotes break the JSON — always go through `jq -n --arg`.
- **Hardcoding the webhook URL in the skill.** It's a secret; always read it from `.env.local`.
```
