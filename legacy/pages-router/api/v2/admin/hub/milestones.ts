// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/hub/milestones 404s. Its logic lives in services/milestones getHubMilestoneView, called in process by hubMilestonesAction (app/_shared/admin/milestoneActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { SITE_URL } from "@/lib/seo";
import { profileUrl } from "@/lib/seo/profileUrl";
import {
  DEFAULT_MILESTONE_TEMPLATES,
  MILESTONE_RULES,
  hydrateMilestoneVariables,
  rulesFor,
  type MilestoneMetric,
  type MilestoneRuleKey,
} from "@/constants/milestone_registry";
import { milestoneRuleState } from "@/components/admin/hub/logic";
import { parseEntityRef } from "@/lib/api/hub/entityRef";
import type { HubEntityRef } from "@/schemas/adminHub";
import type {
  HubMilestoneRuleState,
  HubMilestoneView,
  HubPost,
  HubPostStatus,
} from "@/components/admin/hub/types";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/admin/hub/milestones?kind=&podcast=&profile=
 *
 * One page's whole milestone picture: the master switch, every rule that applies
 * to this kind with its ladder position and the text that would post, and the
 * posts that already went out.
 *
 * THE RULE THIS FILE KEEPS, inherited from overview.ts: a figure nobody counted
 * stays `null`. Several rules have metrics this route cannot read cheaply and
 * honestly (see `currentFor`), and every one of them reports `current: null`
 * rather than a zero the hub would render as a fact about the page — the figure
 * tokens in the preview go blank with it, so an admin sees the hole instead of a
 * number to trust.
 *
 * A PODCAST PAGE SCOPES BY `podcast_id` ALONE, deliberately, with no
 * `entity_type` filter. `podcast.new_nomination` is a podcast rule written
 * PAIR-TYPED (`entity_type = 'nomination'`, both ids set), so filtering on the
 * type would hide the rule from the page it belongs to. A speaker page keeps the
 * type filter (as `podcast_id IS NULL`), because no speaker rule is pair-typed
 * and dropping it would pull every nomination this guest appears in onto their
 * own page.
 *
 * THIS ROUTE NEVER DISPATCHES ANYTHING. It reads. The pending backlog is the
 * dispatcher's to claim, and the flip route baselines it (task 8) — an admin
 * read must not be a way around that.
 */

type Counts = Record<string, unknown>;

interface RuleRow { rule_key: string; enabled: boolean; ladder: number[] | null; cadence: string | null }
interface TemplateRow { rule_key: string; template: string }
interface OverrideRow { rule_key: string; template_override: string | null; muted: boolean }
interface EventRow { rule_key: string; threshold: number | null; created_at: string; status: string; error: string | null }
interface PostRow {
  id: string;
  rule_key: string | null;
  content: string;
  card_url: string | null;
  tweet_id: string | null;
  status: string;
  is_test: boolean;
  source: string;
  posted_by: string | null;
  created_at: string;
}
interface PodcastRow { name: string | null; slug: string | null }
interface ProfileRow { first_name: string | null; last_name: string | null; username: string | null; slug: string | null; x_handle: string | null }

/**
 * The label a terminal event wears in front of the poster's error.
 *
 * The same `firedNote` field carries the retryable notes ("prior attempt
 * unresolved…"), so a bare message here would read as one more thing waiting to
 * resolve itself. This one never will.
 */
const FAILED_NOTE_LABEL = "Failed, will not retry.";

function firedNoteFor(row: EventRow | null): string | null {
  if (!row) return null;
  if (row.status !== "failed") return row.error ?? null;
  return row.error ? `${FAILED_NOTE_LABEL} ${row.error}` : FAILED_NOTE_LABEL;
}

/** Every template token that is a FIGURE — blanked when the metric did not answer. */
const FIGURE_TOKENS = new Set(["vote_count", "pledged_total", "shows_count", "nominations_count", "top3"]);

/** Newest-first history depth. Deep enough to answer "did we post this already?". */
const HISTORY_LIMIT = 50;

/**
 * A row budget for the top-question read, and a truncation guard rather than a
 * cap: PostgREST tops out at 1000 rows, and a silently truncated count is a WRONG
 * number on the ladder. Over the budget the metric reports unknown instead.
 */
const TOPIC_VOTE_ROW_BUDGET = 1000;
/** The same guard on the question side. See `readTopQuestionUpvotes`. */
const TOPIC_ROW_BUDGET = 200;

const num = (counts: Counts, key: string): number | null =>
  typeof counts[key] === "number" ? (counts[key] as number) : null;

/**
 * The ref filters every milestone read shares, applied to an already-built query
 * so the table name stays a LITERAL at the call site — `client.from(variable)` is
 * invisible to mocks/demo's coverage scanner, which is how a table quietly ends
 * up with no demo decision.
 *
 * `.is` for the NULL half — `.eq(col, null)` matches no row in SQL. And see the
 * file header for why a podcast page carries no `entity_type` filter.
 */
interface RefScopable {
  eq(column: string, value: unknown): RefScopable;
  is(column: string, value: unknown): RefScopable;
}

/**
 * `T` is the builder's own type so the caller keeps `.in`/`.order`/`.limit`; the
 * filters go on through a minimal structural view, because constraining `T` to a
 * self-referential builder interface makes tsc give up (TS2589) on postgrest's
 * generics.
 */
function scopeRef<T>(query: T, ref: HubEntityRef): T {
  const q = query as unknown as RefScopable;
  const scopedQuery =
    ref.kind === "podcast"
      ? q.eq("podcast_id", ref.podcastId!)
      : ref.kind === "speaker"
        ? q.eq("profile_id", ref.profileId!).is("podcast_id", null)
        : q.eq("podcast_id", ref.podcastId!).eq("profile_id", ref.profileId!);
  return scopedQuery as unknown as T;
}

/**
 * The current value of a rule's metric, or null when this route cannot read one
 * honestly.
 *
 * The four that resolve come from `hub_overview_counts`, which is the same
 * counting the overview stats use, so the two cannot disagree. The rest:
 *
 *   · `question_upvotes` — a per-rule read, below; null when it truncates.
 *   · `comment_featured` / `catalyst_added` — event triggers. There is no running
 *     figure to be at; "fired / not fired" is the whole state.
 *   · `leaderboard_top3` — a SET, not a number. metric_value cannot hold it and
 *     neither can this field.
 *   · `first_votes` — "a NEW guest reached their first N votes" is a fact about
 *     one guest, not a level the show sits at.
 *   · `pledge_total_cents` — nothing detects it (the rule ships disabled), so
 *     reporting a total here would promise a ladder that cannot fire.
 */
function currentFor(metric: MilestoneMetric, counts: Counts, topQuestion: number | null): number | null {
  switch (metric) {
    case "signatures_total": return num(counts, "votes");
    case "signatures_7d": return num(counts, "votes_7d");
    case "shows_count": return num(counts, "shows");
    case "nominations_count": return num(counts, "nominations");
    case "question_upvotes": return topQuestion;
    default: return null;
  }
}

/**
 * Upvotes on this nomination's most-upvoted question — the metric
 * `milestone_topic_vote_added` fires on, counted the same way.
 *
 * Correct or null, never approximate: if the vote rows reach the budget the read
 * may be truncated, and a ladder position derived from a truncated count would
 * read as a real figure.
 */
async function readTopQuestionUpvotes(client: SupabaseClient, ref: HubEntityRef): Promise<number | null> {
  if (ref.kind !== "nomination") return null;
  const { data: topics, error: topicsError } = await client
    .from("topics")
    .select("id")
    .eq("podcast_id", ref.podcastId!)
    .eq("speaker_profile_id", ref.profileId!)
    .eq("type", "question")
    .limit(TOPIC_ROW_BUDGET + 1);
  if (topicsError) throw topicsError;
  const ids = (topics ?? []).map((t) => (t as { id: string }).id);
  // Past the budget the question list is truncated, and the MOST-upvoted one is
  // as likely to be outside it as in — there is no server-side ordering by vote
  // count to lean on here. Unknown beats understated: an understated maximum
  // draws a ladder rung the nomination has already passed.
  if (ids.length > TOPIC_ROW_BUDGET) return null;
  if (ids.length === 0) return 0;

  const { data: votes, error: votesError } = await client
    .from("topic_votes")
    .select("topic_id")
    .in("topic_id", ids)
    .limit(TOPIC_VOTE_ROW_BUDGET + 1);
  if (votesError) throw votesError;
  const rows = (votes ?? []) as Array<{ topic_id: string }>;
  if (rows.length > TOPIC_VOTE_ROW_BUDGET) return null;

  const perTopic: Record<string, number> = {};
  let max = 0;
  for (const row of rows) {
    const next = (perTopic[row.topic_id] ?? 0) + 1;
    perTopic[row.topic_id] = next;
    if (next > max) max = next;
  }
  return max;
}

function displayName(profile: ProfileRow | null): string {
  if (!profile) return "";
  const composed = [profile.first_name, profile.last_name].filter(Boolean).join(" ").trim();
  return composed || profile.username || "";
}

/**
 * The link the post will carry — built the way the POSTER builds it
 * (ops-runner/src/services/milestones/render.ts::hrefFor), from the same slugs,
 * so the preview cannot promise a different page from the one that ships.
 */
function hrefFor(ref: HubEntityRef, podcast: PodcastRow | null, profile: ProfileRow | null): string {
  const root = SITE_URL.replace(/\/$/, "");
  const guest = profile?.slug ?? profile?.x_handle?.replace(/^@/, "") ?? "";
  if (ref.kind === "nomination") {
    return podcast?.slug && guest ? `${root}/podcasts/${podcast.slug}/guests/${guest}` : "";
  }
  if (ref.kind === "podcast") return podcast?.slug ? `${root}/podcasts/${podcast.slug}` : "";
  return guest ? `${root}${profileUrl(guest)}` : "";
}

/**
 * The five statuses `milestone_posts` CHECKs, mapped explicitly.
 *
 * NOT a cast. `posting` is the row's first state — the worker writes the row
 * before it calls X — so an unchecked `as HubPostStatus` was handing the hub a
 * value its own chip map had no entry for, and the chip rendered blank for
 * exactly the window an admin is watching a send. A value outside the CHECK can
 * only mean the schema moved, so it degrades to `failed` (the reading that makes
 * an admin look) and says so in the log rather than passing itself off as fine.
 */
const POST_STATUS: Record<string, HubPostStatus> = {
  posting: "posting",
  sent: "sent",
  failed: "failed",
  ambiguous: "ambiguous",
  test_mode: "test_mode",
};

function postStatus(raw: string): HubPostStatus {
  const known = POST_STATUS[raw];
  if (known) return known;
  console.error(`[admin/hub/milestones] unknown milestone_posts.status ${JSON.stringify(raw)}`);
  return "failed";
}

function toPost(row: PostRow): HubPost {
  const ruleKey = (row.rule_key as MilestoneRuleKey | null) ?? null;
  return {
    id: row.id,
    ruleKey,
    // A podcast page's history is show-wide, so a row has to name its own rule.
    ruleLabel: ruleKey ? MILESTONE_RULES.find((r) => r.key === ruleKey)?.label ?? null : null,
    content: row.content,
    cardUrl: row.card_url,
    postedAt: row.created_at,
    status: postStatus(row.status),
    // Rebuilt from the id rather than stored: the account handle can change and
    // a stored URL would rot, while /i/web/status/<id> resolves for any handle.
    tweetUrl: row.tweet_id ? `https://x.com/i/web/status/${row.tweet_id}` : null,
    isTest: row.is_test,
    source: row.source === "manual" ? "manual" : "auto",
    postedBy: row.posted_by,
  };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["GET"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!gate) return;

  const ref = parseEntityRef(req);
  if (!ref) {
    return res.status(400).json(errorResponse("bad_request", "That page could not be identified. Reload and try again."));
  }

  const client = gate.serviceClient;
  const rules = rulesFor(ref.kind);
  const ruleKeys = rules.map((r) => r.key);

  try {
    const [config, ruleRows, templateRows, overrideRows, eventRows, postRows, counts, podcast, profile, topQuestion] =
      await Promise.all([
        client.from("milestone_tweet_config").select("x_posting_enabled, test_mode").limit(1).maybeSingle(),
        client.from("milestone_rules").select("rule_key, enabled, ladder, cadence").in("rule_key", ruleKeys),
        client.from("milestone_templates").select("rule_key, template").in("rule_key", ruleKeys).eq("is_default", true),
        scopeRef(client.from("milestone_entity_overrides").select("rule_key, template_override, muted"), ref),
        // `done` and `baseline` are both HISTORY: one posted, one was already
        // true when the system was switched on. `failed` is history too, of the
        // worst kind — the poster spent its three attempts and nothing will try
        // again — and it was the ONE terminal state no admin surface showed:
        // there may be no post row to find in the log, so the milestone read as
        // one that never fired. `pending`/`claimed` are still in flight and must
        // not draw a rung.
        scopeRef(
          // `error` is not a failure here: the poster closes an event DONE with a
          // reason when it declines to send one (an unresolved earlier attempt, a
          // superseded rung). The rung is recorded either way, so without the note
          // the row reads "Fired at 300" for a post nobody can prove went out.
          client.from("milestone_events").select("rule_key, threshold, created_at, status, error"),
          ref,
        )
          .in("status", ["done", "baseline", "failed"])
          // NEWEST FIRST, because a rung can fire more than once: momentum rules
          // re-fire weekly while the level holds, so one threshold accumulates a
          // row per week. Unordered, the `find` below takes whichever the DB
          // returned first and reports a months-old date and a note about an
          // attempt long since resolved as the rule's current state.
          .order("created_at", { ascending: false }),
        scopeRef(
          client
            .from("milestone_posts")
            .select("id, rule_key, content, card_url, tweet_id, status, is_test, source, posted_by, created_at"),
          ref,
        )
          .order("created_at", { ascending: false })
          .limit(HISTORY_LIMIT),
        client.rpc("hub_overview_counts", {
          p_kind: ref.kind,
          p_podcast_id: ref.podcastId ?? null,
          p_profile_id: ref.profileId ?? null,
        }),
        ref.podcastId
          ? client.from("podcasts").select("name, slug").eq("id", ref.podcastId).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        ref.profileId
          ? client.from("profiles").select("first_name, last_name, username, slug, x_handle").eq("id", ref.profileId).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        readTopQuestionUpvotes(client, ref),
      ]);

    const failed = [config, ruleRows, templateRows, overrideRows, eventRows, postRows, counts, podcast, profile].find(
      (r) => (r as { error?: unknown }).error,
    );
    if (failed) {
      console.error("[admin/hub/milestones] read failed:", (failed as { error?: unknown }).error);
      return res.status(500).json(errorResponse("read_failed", "Could not load the milestones for this page."));
    }

    const ruleByKey = new Map((((ruleRows.data ?? []) as RuleRow[])).map((r) => [r.rule_key, r]));
    const templateByKey = new Map((((templateRows.data ?? []) as TemplateRow[])).map((t) => [t.rule_key, t.template]));
    const overrideByKey = new Map(((overrideRows.data ?? []) as unknown as OverrideRow[]).map((o) => [o.rule_key, o]));
    const eventsByKey = new Map<string, EventRow[]>();
    for (const event of (eventRows.data ?? []) as unknown as EventRow[]) {
      const list = eventsByKey.get(event.rule_key) ?? [];
      list.push(event);
      eventsByKey.set(event.rule_key, list);
    }

    const countsJson = (counts.data && typeof counts.data === "object" ? counts.data : {}) as Counts;
    const podcastRow = (podcast.data ?? null) as PodcastRow | null;
    const profileRow = (profile.data ?? null) as ProfileRow | null;
    const entityName =
      ref.kind === "nomination"
        ? `${displayName(profileRow)} on ${podcastRow?.name ?? ""}`.trim()
        : ref.kind === "podcast"
          ? podcastRow?.name ?? ""
          : displayName(profileRow);
    const href = hrefFor(ref, podcastRow, profileRow);

    const ruleStates: HubMilestoneRuleState[] = rules.map((rule) => {
      const row = ruleByKey.get(rule.key);
      const ladder = row?.ladder ?? null;
      // Only rows carrying a threshold are ladder history; an event rule's row
      // has none and would read as "fired at NaN".
      const fired = (eventsByKey.get(rule.key) ?? []).filter((e) => typeof e.threshold === "number");
      const state = milestoneRuleState(rule, ladder, currentFor(rule.metric, countsJson, topQuestion), fired.map((e) => e.threshold as number));
      const firedRow = state.firedAt === null ? null : fired.find((e) => e.threshold === state.firedAt) ?? null;
      const override = overrideByKey.get(rule.key) ?? null;

      const value = state.current ?? state.firedAt ?? 0;
      const variables = hydrateMilestoneVariables(
        rule.key,
        {
          entityName,
          podcastName: podcastRow?.name ?? undefined,
          speakerName: displayName(profileRow) || undefined,
          speakerHandle: profileRow?.x_handle ?? null,
          href,
          value,
          // top3 is a set this route does not read; it renders as a visible hole
          // rather than as three names nobody ranked.
          extras: { top3: "", showsCount: String(state.current ?? ""), nominationsCount: String(state.current ?? "") },
        },
        // The hub is a PREVIEW, so a half-filled one still renders. The poster job
        // does not pass this and fails loudly instead.
        { allowEmpty: true },
      );
      for (const token of Object.keys(variables)) {
        if (FIGURE_TOKENS.has(token) && state.current === null) variables[token] = "";
      }

      return {
        ruleKey: rule.key,
        label: rule.label,
        description: rule.description,
        ladder: state.ladder,
        current: state.current,
        firedAt: state.firedAt,
        firedOn: firedRow?.created_at ?? null,
        firedNote: firedNoteFor(firedRow),
        nextAt: state.nextAt,
        // A rule disabled globally is muted on every page: the hub shows one
        // switch per rule per page, and reporting an off rule as live here would
        // promise a post that the poster's own gate refuses.
        muted: override?.muted === true || row?.enabled === false,
        template: templateByKey.get(rule.key) ?? DEFAULT_MILESTONE_TEMPLATES[rule.key],
        override: override?.template_override ?? null,
        variables,
      };
    });

    const view: HubMilestoneView = {
      config: {
        enabled: (config.data as { x_posting_enabled?: boolean } | null)?.x_posting_enabled === true,
        // Absent config is the safe reading: nothing is configured, so treat every
        // post as a rehearsal rather than telling an admin the live wire is armed.
        testMode: (config.data as { test_mode?: boolean } | null)?.test_mode !== false,
      },
      rules: ruleStates,
      history: ((postRows.data ?? []) as unknown as PostRow[]).map(toPost),
    };
    return res.status(200).json(successResponse(view));
  } catch (error) {
    console.error("[admin/hub/milestones] GET error:", error);
    return res.status(500).json(errorResponse("read_failed", "Could not load the milestones for this page."));
  }
}
