import { and, count, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { milestoneEntityOverrides, milestoneEvents, milestonePosts, milestoneRules, milestoneTemplates, milestoneTweetConfig, podcasts, profiles, topicVotes, topics } from "@/db/schema";
import { logEvent } from "@/lib/errors";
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
import { milestoneRuleState } from "./ladder";
import type { HubEntityRef } from "@/schemas/adminHub";
import type { HubMilestoneRuleState, HubMilestoneView, HubPost, HubPostStatus } from "@/services/admin/hub/types";
import { hubCounts, type HubCounts } from "@/services/admin/hub/overview";
import { requireDlogosAdmin, type HubActor } from "@/services/admin/actor";

/**
 * One page's whole milestone picture: the master switch, every rule that applies to this kind with
 * its ladder position and the text that would post, and the posts that already went out.
 *
 * A figure nobody counted stays `null` (the overview's rule). Several rules have metrics this read
 * cannot count cheaply and honestly (see `currentFor`); each reports `current: null` rather than a
 * zero, and the figure tokens in the preview go blank with it.
 *
 * A PODCAST PAGE SCOPES BY `podcast_id` ALONE, with no `entity_type` filter: `podcast.new_nomination`
 * is a podcast rule written PAIR-TYPED (`entity_type = 'nomination'`, both ids set), so filtering on
 * the type would hide it from the page it belongs to. A speaker page keeps the type filter (as
 * `podcast_id IS NULL`), because no speaker rule is pair-typed.
 *
 * THIS NEVER DISPATCHES ANYTHING. It reads; the pending backlog is the dispatcher's to claim.
 */

interface PodcastRow { name: string | null; slug: string | null }
interface ProfileRow { firstName: string | null; lastName: string | null; username: string | null; slug: string | null; xHandle: string | null }
interface EventRow { ruleKey: string; threshold: number | null; createdAt: string; status: string; error: string | null }

/**
 * The label a terminal event wears in front of the poster's error. The same `firedNote` field
 * carries the retryable notes, so a bare message would read as one more thing waiting to resolve.
 */
const FAILED_NOTE_LABEL = "Failed, will not retry.";

function firedNoteFor(row: EventRow | null): string | null {
  if (!row) return null;
  if (row.status !== "failed") return row.error ?? null;
  return row.error ? `${FAILED_NOTE_LABEL} ${row.error}` : FAILED_NOTE_LABEL;
}

/** Every template token that is a FIGURE, blanked when the metric did not answer. */
const FIGURE_TOKENS = new Set(["vote_count", "pledged_total", "shows_count", "nominations_count", "top3"]);

/** Newest-first history depth. Deep enough to answer "did we post this already?". */
const HISTORY_LIMIT = 50;

type Scoped = typeof milestoneEntityOverrides | typeof milestoneEvents | typeof milestonePosts;

/** The ref filter every milestone read shares (see the header for the podcast page's rule). */
function onRef(table: Scoped, ref: HubEntityRef): SQL | undefined {
  if (ref.kind === "podcast") return eq(table.podcastId, ref.podcastId!);
  if (ref.kind === "speaker") return and(eq(table.profileId, ref.profileId!), isNull(table.podcastId));
  return and(eq(table.podcastId, ref.podcastId!), eq(table.profileId, ref.profileId!));
}

/**
 * The current value of a rule's metric, or null when it cannot be read honestly. The four that
 * resolve come from `hubCounts`, the same counting the overview uses. `question_upvotes` is its own
 * read; event triggers, the top-3 set, a new guest's first votes and the undetected pledge total
 * have no running figure.
 */
function currentFor(metric: MilestoneMetric, counts: HubCounts, topQuestion: number | null): number | null {
  switch (metric) {
    case "signatures_total": return counts.votes;
    case "signatures_7d": return counts.votes7d;
    case "shows_count": return counts.shows ?? null;
    case "nominations_count": return counts.nominations ?? null;
    case "question_upvotes": return topQuestion;
    default: return null;
  }
}

/**
 * Upvotes on this nomination's most-upvoted question, the metric `milestone_topic_vote_added` fires
 * on, counted the same way (one aggregate, exact).
 */
async function readTopQuestionUpvotes(db: Db, ref: HubEntityRef): Promise<number | null> {
  if (ref.kind !== "nomination") return null;
  const votes = count(topicVotes.id);
  const [top] = await db
    .select({ votes })
    .from(topics)
    .innerJoin(topicVotes, eq(topicVotes.topicId, topics.id))
    .where(and(eq(topics.podcastId, ref.podcastId!), eq(topics.speakerProfileId, ref.profileId!), eq(topics.type, "question")))
    .groupBy(topics.id)
    .orderBy(desc(votes))
    .limit(1);
  return top ? Number(top.votes) : 0;
}

function displayName(profile: ProfileRow | null): string {
  if (!profile) return "";
  const composed = [profile.firstName, profile.lastName].filter(Boolean).join(" ").trim();
  return composed || profile.username || "";
}

/**
 * The link the post will carry, built the way the POSTER builds it
 * (ops-runner/src/services/milestones/render.ts::hrefFor), so the preview cannot promise another page.
 */
function hrefFor(ref: HubEntityRef, podcast: PodcastRow | null, profile: ProfileRow | null): string {
  const root = SITE_URL.replace(/\/$/, "");
  const guest = profile?.slug ?? profile?.xHandle?.replace(/^@/, "") ?? "";
  if (ref.kind === "nomination") return podcast?.slug && guest ? `${root}/podcasts/${podcast.slug}/guests/${guest}` : "";
  if (ref.kind === "podcast") return podcast?.slug ? `${root}/podcasts/${podcast.slug}` : "";
  return guest ? `${root}${profileUrl(guest)}` : "";
}

/**
 * The five statuses `milestone_posts` CHECKs, mapped explicitly (not a cast: `posting` is the row's
 * first state). A value outside the CHECK means the schema moved, so it degrades to `failed`.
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
  logEvent("error", "milestones: unknown milestone_posts.status", { status: raw });
  return "failed";
}

type PostRow = Pick<typeof milestonePosts.$inferSelect, "id" | "ruleKey" | "content" | "cardUrl" | "tweetId" | "status" | "isTest" | "source" | "postedBy" | "createdAt">;

function toPost(row: PostRow): HubPost {
  const ruleKey = (row.ruleKey as MilestoneRuleKey | null) ?? null;
  return {
    id: row.id,
    ruleKey,
    // A podcast page's history is show-wide, so a row names its own rule.
    ruleLabel: ruleKey ? MILESTONE_RULES.find((r) => r.key === ruleKey)?.label ?? null : null,
    content: row.content,
    cardUrl: row.cardUrl,
    postedAt: row.createdAt,
    status: postStatus(row.status),
    // Rebuilt from the id: /i/web/status/<id> resolves for any handle.
    tweetUrl: row.tweetId ? `https://x.com/i/web/status/${row.tweetId}` : null,
    isTest: row.isTest,
    source: row.source === "manual" ? "manual" : "auto",
    postedBy: row.postedBy,
  };
}

/** The page's milestone picture. dLogos admins only (the posts go out from the platform's X account). */
export async function getHubMilestoneView(db: Db, input: { ref: HubEntityRef; actor: HubActor }): Promise<HubMilestoneView> {
  const { ref } = input;
  requireDlogosAdmin(input.actor);
  const rules = rulesFor(ref.kind);
  const ruleKeys = rules.map((r) => r.key);
  const [[config], ruleRows, templateRows, overrideRows, eventRows, postRows, counts, [podcastRow], [profileRow], topQuestion] = await Promise.all([
    db.select({ xPostingEnabled: milestoneTweetConfig.xPostingEnabled, testMode: milestoneTweetConfig.testMode }).from(milestoneTweetConfig).limit(1),
    db.select({ ruleKey: milestoneRules.ruleKey, enabled: milestoneRules.enabled, ladder: milestoneRules.ladder }).from(milestoneRules).where(inArray(milestoneRules.ruleKey, ruleKeys)),
    db
      .select({ ruleKey: milestoneTemplates.ruleKey, template: milestoneTemplates.template })
      .from(milestoneTemplates)
      .where(and(inArray(milestoneTemplates.ruleKey, ruleKeys), eq(milestoneTemplates.isDefault, true))),
    db
      .select({ ruleKey: milestoneEntityOverrides.ruleKey, templateOverride: milestoneEntityOverrides.templateOverride, muted: milestoneEntityOverrides.muted })
      .from(milestoneEntityOverrides)
      .where(onRef(milestoneEntityOverrides, ref)),
    // `done`, `baseline` and `failed` are history; `pending`/`claimed` are in flight and draw no
    // rung. `error` on a done event is the poster's reason for declining to send it. NEWEST FIRST,
    // because momentum rules re-fire weekly and one threshold accumulates a row per week.
    db
      .select({ ruleKey: milestoneEvents.ruleKey, threshold: milestoneEvents.threshold, createdAt: milestoneEvents.createdAt, status: milestoneEvents.status, error: milestoneEvents.error })
      .from(milestoneEvents)
      .where(and(onRef(milestoneEvents, ref), inArray(milestoneEvents.status, ["done", "baseline", "failed"])))
      .orderBy(desc(milestoneEvents.createdAt)),
    db
      .select({
        id: milestonePosts.id,
        ruleKey: milestonePosts.ruleKey,
        content: milestonePosts.content,
        cardUrl: milestonePosts.cardUrl,
        tweetId: milestonePosts.tweetId,
        status: milestonePosts.status,
        isTest: milestonePosts.isTest,
        source: milestonePosts.source,
        postedBy: milestonePosts.postedBy,
        createdAt: milestonePosts.createdAt,
      })
      .from(milestonePosts)
      .where(onRef(milestonePosts, ref))
      .orderBy(desc(milestonePosts.createdAt))
      .limit(HISTORY_LIMIT),
    hubCounts(db, ref),
    ref.podcastId ? db.select({ name: podcasts.name, slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, ref.podcastId)).limit(1) : Promise.resolve([] as PodcastRow[]),
    ref.profileId
      ? db
          .select({ firstName: profiles.firstName, lastName: profiles.lastName, username: profiles.username, slug: profiles.slug, xHandle: profiles.xHandle })
          .from(profiles)
          .where(eq(profiles.id, ref.profileId))
          .limit(1)
      : Promise.resolve([] as ProfileRow[]),
    readTopQuestionUpvotes(db, ref),
  ]);

  const ruleByKey = new Map(ruleRows.map((r) => [r.ruleKey, r]));
  const templateByKey = new Map(templateRows.map((t) => [t.ruleKey, t.template]));
  const overrideByKey = new Map(overrideRows.map((o) => [o.ruleKey, o]));
  const eventsByKey = new Map<string, EventRow[]>();
  for (const event of eventRows) {
    const list = eventsByKey.get(event.ruleKey) ?? [];
    list.push(event);
    eventsByKey.set(event.ruleKey, list);
  }

  const podcast: PodcastRow | null = podcastRow ?? null;
  const profile: ProfileRow | null = profileRow ?? null;
  const entityName =
    ref.kind === "nomination" ? `${displayName(profile)} on ${podcast?.name ?? ""}`.trim() : ref.kind === "podcast" ? podcast?.name ?? "" : displayName(profile);
  const href = hrefFor(ref, podcast, profile);

  const ruleStates: HubMilestoneRuleState[] = rules.map((rule) => {
    const row = ruleByKey.get(rule.key);
    const ladder = row?.ladder ?? null;
    // Only rows carrying a threshold are ladder history; an event rule's row would read "fired at NaN".
    const fired = (eventsByKey.get(rule.key) ?? []).filter((e) => typeof e.threshold === "number");
    const state = milestoneRuleState(rule, ladder, currentFor(rule.metric, counts, topQuestion), fired.map((e) => e.threshold as number));
    const firedRow = state.firedAt === null ? null : fired.find((e) => e.threshold === state.firedAt) ?? null;
    const override = overrideByKey.get(rule.key) ?? null;

    const value = state.current ?? state.firedAt ?? 0;
    const variables = hydrateMilestoneVariables(
      rule.key,
      {
        entityName,
        podcastName: podcast?.name ?? undefined,
        speakerName: displayName(profile) || undefined,
        speakerHandle: profile?.xHandle ?? null,
        href,
        value,
        // top3 is a set this does not read; it renders as a visible hole.
        extras: { top3: "", showsCount: String(state.current ?? ""), nominationsCount: String(state.current ?? "") },
      },
      // The hub is a PREVIEW, so a half-filled one still renders; the poster fails loudly instead.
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
      firedOn: firedRow?.createdAt ?? null,
      firedNote: firedNoteFor(firedRow),
      nextAt: state.nextAt,
      // A rule disabled globally is muted on every page: the poster's own gate refuses it.
      muted: override?.muted === true || row?.enabled === false,
      template: templateByKey.get(rule.key) ?? DEFAULT_MILESTONE_TEMPLATES[rule.key],
      override: override?.templateOverride ?? null,
      variables,
    };
  });

  return {
    config: {
      enabled: config?.xPostingEnabled === true,
      // Absent config is the safe reading: every post is a rehearsal.
      testMode: config?.testMode !== false,
    },
    rules: ruleStates,
    history: postRows.map(toPost),
  };
}
