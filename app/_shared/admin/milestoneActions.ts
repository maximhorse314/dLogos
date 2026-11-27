"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { getHubMilestoneView, markHubPostPosted, retryHubPost, saveMilestoneOverride, submitHubPost } from "@/services/milestones";
import type { HubMilestoneView } from "@/services/admin/hub/types";
import type { MilestoneRuleKey } from "@/constants/milestone_registry";
import { HubEntityRefSchema, HubMarkPostedSchema, HubMilestoneOverrideSchema, HubPostSchema } from "@/schemas/adminHub";
import { HUB_MESSAGES } from "./guard";

/**
 * THE ADMIN HUB'S MILESTONE ACTIONS, over `services/milestones`: dLogos admins only (`auth: "admin"`;
 * the posts go out from the platform's X account). Each keeps its former route's rate limit; the
 * admin who acts is the verified caller, never an input.
 */

const admin = (token: unknown, key: string, max: number, invalid?: string) => ({
  auth: "admin" as const,
  token,
  limit: { key, max },
  messages: { ...HUB_MESSAGES, forbidden: "This account is not an admin. Sign in with a dLogos address.", ...(invalid ? { invalid_input: invalid } : {}) },
});

const POSTER_DOWN = "Couldn't reach the poster. Nothing was sent. Try again.";
const PostId = z.string().uuid();

export async function hubMilestonesAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<HubMilestoneView>> {
  try {
    const g = await guard({ ref: rawRef }, { schema: z.object({ ref: HubEntityRefSchema }), ...admin(rawToken, "/api/v2/admin/hub/milestones", 60) });
    return ok(await callService(getHubMilestoneView, { ref: g.input.ref, actor: g.admin! }, (r) => (r.ok ? {} : { message: "Could not load the milestones for this page." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Only the field the admin changed is in `patch`: the mute switch and the text editor share one row. */
export async function saveMilestoneOverrideAction(
  rawToken: unknown,
  rawRef: unknown,
  ruleKey: unknown,
  patch: { override?: unknown; muted?: unknown },
): Promise<Envelope<{ ruleKey: MilestoneRuleKey; override: string | null; muted: boolean }>> {
  try {
    const g = await guard(
      { ...(rawRef as object), ruleKey, ...(patch ?? {}) },
      { schema: HubMilestoneOverrideSchema, ...admin(rawToken, "/api/v2/admin/hub/milestone-override", 30, "Those milestone settings could not be read, or the rule does not belong to this page. Reload and try again.") },
    );
    const { ruleKey: key, override, muted, ...ref } = g.input;
    const reply = await callService(saveMilestoneOverride, { ref, ruleKey: key, override, muted, actor: g.admin! }, (r) => {
      if (r.ok) return { message: "Saved." };
      if (r.error.code === "milestone_unknown_token") {
        const tokens = (r.error.details?.tokens as string[] | undefined) ?? [];
        return { message: tokens.map((t) => `Unknown token {{${t}}} for this rule.`).join(" ") || undefined };
      }
      return { message: "That did not save. Try again." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function submitHubPostAction(
  rawToken: unknown,
  rawRef: unknown,
  post: { ruleKey?: unknown; text?: unknown; cardUrl?: unknown; test?: unknown },
): Promise<Envelope<{ jobId: string; deduped: boolean; test: boolean }>> {
  try {
    const g = await guard(
      { ...(rawRef as object), ...(post ?? {}) },
      { schema: HubPostSchema, ...admin(rawToken, "/api/v2/admin/hub/post", 20, "That post could not be read. Check the text (280 characters at most) and the card link.") },
    );
    const { ruleKey, text, cardUrl, test, ...ref } = g.input;
    const reply = await callService(submitHubPost, { ref, ruleKey, text, cardUrl, test, actor: g.admin! }, (r) => {
      if (!r.ok) return { message: r.error.code === "unavailable" ? POSTER_DOWN : undefined };
      return { message: r.data.test ? "Queued as a test. Nothing goes to X." : "Queued." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function markHubPostPostedAction(rawToken: unknown, postId: unknown, tweetUrl: unknown): Promise<Envelope<{ id: string; status: "sent"; tweetId: string }>> {
  try {
    const g = await guard(
      { postId, tweetUrl },
      { schema: HubMarkPostedSchema.extend({ postId: PostId }), ...admin(rawToken, "/api/v2/admin/hub/posts/[id]/mark-posted", 30, "That post could not be identified. Reload and try again.") },
    );
    const reply = await callService(markHubPostPosted, { ...g.input, actor: g.admin! }, (r) => {
      if (r.ok) return { message: "Marked as posted." };
      const status = r.error.details?.status;
      if (r.error.code === "milestone_post_unresolvable") return { message: status === "sent" ? "That post already has its tweet." : `Only a post whose outcome is unknown can be marked posted. This one is ${status}.` };
      if (r.error.code === "conflict") return { message: "That post was already resolved. Reload." };
      if (r.error.code === "not_found") return { message: "That post is no longer here. Reload the page." };
      return { message: r.error.code === "invalid_tweet_url" ? undefined : "That did not save. Try again." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function retryHubPostAction(
  rawToken: unknown,
  postId: unknown,
): Promise<Envelope<{ jobId: string; deduped: boolean; originalPostId: string; originalStatus: string }>> {
  try {
    const g = await guard({ postId }, { schema: z.object({ postId: PostId }), ...admin(rawToken, "/api/v2/admin/hub/posts/[id]/retry", 20, "That post could not be identified. Reload and try again.") });
    const reply = await callService(retryHubPost, { ...g.input, actor: g.admin! }, (r) => {
      if (r.ok) {
        return {
          message:
            r.data.originalStatus === "ambiguous"
              ? "Queued a new post. The first one's outcome is still unknown, so this may end up as a second post."
              : "Queued a new post. The failed one stays on the record.",
        };
      }
      const status = r.error.details?.status;
      if (r.error.code === "milestone_post_not_retryable") return { message: status === "sent" ? "That post is already live. Use the composer to write a new one." : `Only a failed post can be sent again. This one is ${status}.` };
      if (r.error.code === "not_found") return { message: "That post is no longer here. Reload the page." };
      if (r.error.code === "unavailable") return { message: POSTER_DOWN };
      return r.error.code === "milestone_event_live" ? {} : { message: "That did not go through. Try again." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
