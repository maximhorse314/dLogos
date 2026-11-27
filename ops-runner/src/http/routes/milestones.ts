import { Router } from "express";
import { createHash } from "crypto";
import { z } from "zod";
import { successResponse, errorResponse } from "../respond";
import { log } from "../../log";
import { MILESTONE_RULES, type MilestoneRuleKey } from "@/constants/milestone_registry";
import { milestonePostJob, type MilestonePostBody } from "../../queue/jobs/milestonePost";
import { milestoneReconcileJob } from "../../queue/jobs/milestoneReconcile";
import { MAX_POST_LENGTH } from "../../services/milestones/render";
import type { ManualPostInput } from "../../services/milestones/post";

const router = Router();

const RULE_KEYS = MILESTONE_RULES.map((r) => r.key) as [string, ...string[]];

/**
 * The per-kind ref shape mirrors the `*_refs_match_type` CHECK every milestone
 * table carries. Rejecting a mismatched pair here means the insert can only fail
 * on a genuine race, never on a caller sending nonsense.
 */
const entitySchema = z
  .object({
    kind: z.enum(["podcast", "speaker", "nomination"]),
    podcastId: z.string().uuid().nullish(),
    profileId: z.string().uuid().nullish(),
  })
  .superRefine((value, ctx) => {
    const needsPodcast = value.kind !== "speaker";
    const needsProfile = value.kind !== "podcast";
    if (needsPodcast && !value.podcastId) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${value.kind} needs podcastId` });
    if (needsProfile && !value.profileId) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${value.kind} needs profileId` });
    if (!needsPodcast && value.podcastId) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "speaker carries no podcastId" });
    if (!needsProfile && value.profileId) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "podcast carries no profileId" });
  });

const manualSchema = z.object({
  entity: entitySchema,
  // A composer post may stand alone, but when it names a rule it must be a real
  // one: milestone_posts.rule_key is a FK, and a typo would 500 on insert.
  ruleKey: z.enum(RULE_KEYS).nullish(),
  text: z.string().trim().min(1).max(MAX_POST_LENGTH),
  cardUrl: z.string().url().nullish(),
  test: z.boolean(),
  postedBy: z.string().trim().min(1),
});

const postBodySchema = z
  .object({
    eventIds: z.array(z.string().uuid()).min(1).max(50).optional(),
    manual: manualSchema.optional(),
    requestedBy: z.string().optional(),
  })
  .refine((b) => Boolean(b.eventIds) !== Boolean(b.manual), {
    message: "exactly one of eventIds or manual is required",
  });

/**
 * Dedupe key for a posting run.
 *
 * Scoped to WHAT is being posted, not to "milestone-post": enqueueJob dedupes
 * only queued|running rows, so this collapses a re-dispatch of the same claimed
 * events (or an admin's double-click on the same text) into the in-flight job —
 * which is the one moment a duplicate post could otherwise be created — while a
 * finished run never blocks the next one.
 */
export function milestonePostDedupeKey(body: MilestonePostBody): string {
  if (body.manual) {
    // `test` is part of the identity: a test rehearsal and the real post carry the
    // same text, and collapsing them would swallow the real one.
    const fingerprint = `${body.manual.postedBy}:${body.manual.test}:${body.manual.text}:${body.manual.cardUrl ?? ""}`;
    return `manual:${createHash("sha256").update(fingerprint, "utf8").digest("hex").slice(0, 32)}`;
  }
  return `events:${[...(body.eventIds ?? [])].sort().join(",")}`;
}

/**
 * POST /jobs/milestone-post — post claimed milestone events, or one hand-written
 * composer post. Async: a batch is a sequence of network calls to X, well past a
 * caller's patience, so it returns a jobId to poll.
 */
router.post("/jobs/milestone-post", async (req, res) => {
  const parsed = postBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
    res.status(400).json(errorResponse(detail, "That post request was not something we could act on."));
    return;
  }

  // Normalize absent to null rather than undefined: the body is stored as JSON in
  // background_jobs, where an undefined key simply vanishes, and these are read
  // straight into columns whose per-kind CHECK compares against NULL.
  const data = parsed.data;
  // zod validated ruleKey against the registry's own keys; z.enum over a string[]
  // just cannot carry the literal union back out.
  const manual: ManualPostInput | undefined = data.manual
    ? {
        entity: {
          kind: data.manual.entity.kind,
          podcastId: data.manual.entity.podcastId ?? null,
          profileId: data.manual.entity.profileId ?? null,
        },
        ruleKey: (data.manual.ruleKey ?? null) as MilestoneRuleKey | null,
        text: data.manual.text,
        cardUrl: data.manual.cardUrl ?? null,
        test: data.manual.test,
        postedBy: data.manual.postedBy,
      }
    : undefined;
  const body: MilestonePostBody = manual
    ? { manual, requestedBy: data.requestedBy }
    : { eventIds: data.eventIds, requestedBy: data.requestedBy };

  try {
    const out = await milestonePostJob.submit(body, milestonePostDedupeKey(body));
    res.status(202).json(successResponse(out, "Posting job queued."));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    log.error(`[milestones] post submit failed: ${message}`);
    res.status(500).json(errorResponse(message, "Could not queue the posting job."));
  }
});

/**
 * POST /jobs/milestone-reconcile — resolve posts whose send never answered by
 * matching the account's own timeline. Safe to call repeatedly; it only ever
 * promotes ambiguous rows to sent.
 */
router.post("/jobs/milestone-reconcile", async (req, res) => {
  const requestedBy = typeof req.body?.requestedBy === "string" ? req.body.requestedBy : undefined;
  try {
    // One sweep at a time is the whole point, so every caller shares one key.
    const out = await milestoneReconcileJob.submit({ requestedBy }, "sweep");
    res.status(202).json(successResponse(out, "Reconcile job queued."));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    log.error(`[milestones] reconcile submit failed: ${message}`);
    res.status(500).json(errorResponse(message, "Could not queue the reconcile job."));
  }
});

export default router;
