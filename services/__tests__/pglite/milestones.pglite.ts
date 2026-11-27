// The Admin Hub's milestone view and writes against real SQL (PGlite): the page's picture, the
// override patch, mark-posted and retry's refusals. ops-runner is never reached: the worker env is
// cleared first (a shell that exports it would otherwise send real posts), so a submit answers
// `unavailable`. `npm run test:pglite`.
delete process.env.OPS_RUNNER_URL;
delete process.env.WORKER_API_KEY;
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { milestoneEntityOverrides, milestoneEvents, milestonePosts, milestoneRules } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { rulesFor } from "@/constants/milestone_registry";
import { getHubMilestoneView, markHubPostPosted, retryHubPost, saveMilestoneOverride } from "@/services/milestones";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const admin = { email: "ops@dlogos.xyz", userId: null };
const manager = { email: "host@show.fm", userId: null };
const { podcast_id: podcastId, nominee_profile_id: profileId } = signatures[0] as { podcast_id: string; nominee_profile_id: string };
const ref = { kind: "nomination" as const, podcastId, profileId };
const rejectsWith = (code: string) => (e: unknown) => isAppError(e) && e.code === code;
const rule = rulesFor("nomination").find((r) => r.trigger.kind === "ladder")!;

async function post(values: Partial<typeof milestonePosts.$inferInsert>) {
  const db = await getDemoDb();
  const [row] = await db
    .insert(milestonePosts)
    .values({ entityType: "nomination", podcastId, profileId, content: "hello", contentHash: crypto.randomUUID(), status: "failed", source: "manual", ruleKey: null, ...values })
    .returning({ id: milestonePosts.id });
  return row.id;
}

test("the view: every nomination rule, the vote figure from the counts, history newest first; admins only", async () => {
  const db = await getDemoDb();
  await db.insert(milestoneRules).values({ ruleKey: rule.key, entityType: "nomination", enabled: true, ladder: [1, 1000000] }).onConflictDoNothing();
  const older = await post({ content: "older", createdAt: "2026-01-01T00:00:00Z" });
  const newer = await post({ content: "newer", createdAt: "2026-02-01T00:00:00Z", status: "sent", tweetId: "123" });
  const view = await getHubMilestoneView(db, { ref, actor: admin });
  assert.deepEqual(view.rules.map((r) => r.ruleKey), rulesFor("nomination").map((r) => r.key));
  assert.equal(view.config.testMode, true);
  const history = view.history.filter((h) => h.id === older || h.id === newer).map((h) => h.id);
  assert.deepEqual(history, [newer, older]);
  assert.equal(view.history.find((h) => h.id === newer)?.tweetUrl, "https://x.com/i/web/status/123");
  if (rule.metric === "signatures_total") {
    assert.equal(view.rules.find((r) => r.ruleKey === rule.key)?.current, signatures.filter((s) => s.podcast_id === podcastId && s.nominee_profile_id === profileId).length);
  }
  await assert.rejects(getHubMilestoneView(db, { ref, actor: manager }), rejectsWith("forbidden"));
  await db.delete(milestonePosts).where(eq(milestonePosts.podcastId, podcastId));
});

test("override: a patch (mute and text are separate), blank resets, unknown tokens refused, the admin recorded", async () => {
  const db = await getDemoDb();
  const muted = await saveMilestoneOverride(db, { ref, ruleKey: rule.key, muted: true, actor: admin });
  assert.deepEqual(muted, { ruleKey: rule.key, override: null, muted: true });
  const texted = await saveMilestoneOverride(db, { ref, ruleKey: rule.key, override: "  Big day  ", actor: admin });
  assert.deepEqual(texted, { ruleKey: rule.key, override: "Big day", muted: true });
  const reset = await saveMilestoneOverride(db, { ref, ruleKey: rule.key, override: "   ", actor: admin });
  assert.equal(reset.override, null);
  const rows = await db.select().from(milestoneEntityOverrides).where(eq(milestoneEntityOverrides.ruleKey, rule.key));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].updatedBy, admin.email);
  await assert.rejects(saveMilestoneOverride(db, { ref, ruleKey: rule.key, override: "{{not_a_token}}", actor: admin }), rejectsWith("milestone_unknown_token"));
  await assert.rejects(saveMilestoneOverride(db, { ref, ruleKey: rule.key, muted: false, actor: manager }), rejectsWith("forbidden"));
  await db.delete(milestoneEntityOverrides).where(eq(milestoneEntityOverrides.ruleKey, rule.key));
});

test("mark posted: only an ambiguous (or stale posting) row, a real tweet link, the admin vouches", async () => {
  const db = await getDemoDb();
  const ambiguous = await post({ status: "ambiguous", error: "timeout" });
  const sent = await post({ status: "sent" });
  const fresh = await post({ status: "posting" });
  await assert.rejects(markHubPostPosted(db, { postId: ambiguous, tweetUrl: "not a link", actor: admin }), rejectsWith("invalid_tweet_url"));
  await assert.rejects(markHubPostPosted(db, { postId: sent, tweetUrl: "https://x.com/a/status/1234567890123456789", actor: admin }), (e) => isAppError(e) && e.code === "milestone_post_unresolvable" && e.details?.status === "sent");
  await assert.rejects(markHubPostPosted(db, { postId: fresh, tweetUrl: "https://x.com/a/status/1234567890123456789", actor: admin }), rejectsWith("milestone_post_unresolvable"));
  await assert.rejects(markHubPostPosted(db, { postId: crypto.randomUUID(), tweetUrl: "https://x.com/a/status/1234567890123456789", actor: admin }), rejectsWith("not_found"));
  assert.deepEqual(await markHubPostPosted(db, { postId: ambiguous, tweetUrl: "https://x.com/a/status/1234567890123456789", actor: admin }), { id: ambiguous, status: "sent", tweetId: "1234567890123456789" });
  const [row] = await db.select().from(milestonePosts).where(eq(milestonePosts.id, ambiguous));
  assert.equal(row.postedBy, admin.email);
  assert.equal(row.error, "timeout");
  await db.delete(milestonePosts).where(eq(milestonePosts.podcastId, podcastId));
});

test("retry: refuses a sent post and one the poster still holds; a retryable one reaches the poster", async () => {
  const db = await getDemoDb();
  const sent = await post({ status: "sent" });
  await assert.rejects(retryHubPost(db, { postId: sent, actor: admin }), (e) => isAppError(e) && e.code === "milestone_post_not_retryable" && e.details?.status === "sent");
  const [event] = await db
    .insert(milestoneEvents)
    .values({ ruleKey: rule.key, entityType: "nomination", podcastId, profileId, dedupeKey: crypto.randomUUID(), status: "pending" })
    .returning({ id: milestoneEvents.id });
  const held = await post({ status: "failed", eventId: event.id });
  await assert.rejects(retryHubPost(db, { postId: held, actor: admin }), rejectsWith("milestone_event_live"));
  const failed = await post({ status: "failed", error: "boom" });
  await assert.rejects(retryHubPost(db, { postId: failed, actor: admin }), rejectsWith("unavailable"));
  const [untouched] = await db.select({ error: milestonePosts.error }).from(milestonePosts).where(eq(milestonePosts.id, failed));
  assert.equal(untouched.error, "boom");
  await db.delete(milestonePosts).where(eq(milestonePosts.podcastId, podcastId));
  await db.delete(milestoneEvents).where(eq(milestoneEvents.id, event.id));
});
