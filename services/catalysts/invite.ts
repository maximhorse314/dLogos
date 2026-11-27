import { and, eq, gte } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationCatalysts as nc, nominationSignatures as ns, podcasts, profiles } from "@/db/schema";
import { AppError, logEvent } from "@/lib/errors";
import { catalystInvitePath } from "@/lib/catalysts/paths";
import { newRefCode } from "@/lib/catalysts/refCode";
import { catalystReplyDraft } from "@/lib/catalysts/copy";
import { bareHandle, personName, toHandle } from "@/services/profiles/identity";
import { fetchXPost, type XPostDeps } from "./xPost";
import { findOrCreateCatalystProfile, type CatalystAuthor, type CatalystProfileDeps } from "./profiles";
import { countSignatures, inPair } from "./db";
import { catalystInviteDeps } from "./inviteDeps";
import { addCatalysts } from "./add";
import type { InviteResult, XPost } from "./types";

/**
 * AN INVITE: ops attach a person's own post (or just their handle) to a nomination.
 * The person becomes a catalyst row with `invited_at`, the post and a rally code, and
 * gets a page at `/c/<handle>` that speaks to them. Nothing is posted anywhere: the
 * reply draft is for a person to send.
 *
 * A variant of `addCatalysts` (`add.ts`, one row per person per nomination): inviting someone
 * already listed (say, a researched catalyst) marks that row, it never adds a second. Re-inviting
 * keeps the rally code, so links already shared keep counting.
 */

export interface InviteInput {
  podcastId: string;
  nomineeProfileId: string;
  postUrl?: string;
  /** `@handle`; required without a post, must match the post's author with one. */
  handle?: string;
  origin: string;
}

/** What an invite reaches outside the database (`inviteDeps.ts`); tests pass their own. */
export interface InviteDeps extends XPostDeps, CatalystProfileDeps {
  now?: () => Date;
}

const POST_FAILURES = { invalid_url: "invalid_post_url", not_found: "post_not_found", unavailable: "x_unavailable" } as const;

type NomineeRow = { id: string; firstName: string | null; lastName: string | null; slug: string | null; xHandle: string | null };

/**
 * Throws `nomination_not_found`, `nomination_empty` (nobody voted yet), the post's failures
 * (`invalid_post_url`, `post_not_found`, `x_unavailable`), `handle_mismatch` (details: the post's
 * author and the handle given), `handle_required`, `catalyst_name_taken` (another row has their
 * name), and the profile's (`x_account_not_found`, `x_unavailable`, details: the handle).
 */
export async function inviteCatalyst(db: Db, input: InviteInput & { deps?: InviteDeps }): Promise<InviteResult> {
  const deps = input.deps ?? catalystInviteDeps();
  const now = deps.now ?? (() => new Date());

  const [[podcast], [nominee], voteCount] = await Promise.all([
    db.select({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, input.podcastId)).limit(1),
    db
      .select({ id: profiles.id, firstName: profiles.firstName, lastName: profiles.lastName, slug: profiles.slug, xHandle: profiles.xHandle })
      .from(profiles)
      .where(eq(profiles.id, input.nomineeProfileId))
      .limit(1),
    countSignatures(db, inPair(input.podcastId, input.nomineeProfileId)),
  ]);
  if (!podcast || !nominee) throw new AppError("nomination_not_found");
  if (voteCount === 0) throw new AppError("nomination_empty");

  let post: XPost | null = null;
  if (input.postUrl) {
    const read = await fetchXPost(input.postUrl, deps);
    if (!read.ok) throw new AppError(POST_FAILURES[read.reason]);
    post = read.post;
  }
  const givenHandle = toHandle(input.handle);
  if (post && givenHandle && givenHandle !== post.author.handle) {
    throw new AppError("handle_mismatch", { details: { postAuthor: post.author.handle, given: givenHandle } });
  }
  const author: CatalystAuthor | null = post
    ? { handle: post.author.handle, name: post.author.name, avatarUrl: post.author.avatarUrl, fromPost: true }
    : givenHandle
      ? { handle: givenHandle }
      : null;
  if (!author) throw new AppError("handle_required");

  const { person, made } = await findOrCreateCatalystProfile(db, author, deps);

  const invitedAt = now().toISOString();
  const postFields = post ? { supportProofUrl: post.url, supportQuote: post.text.slice(0, 1000), supportPostedAt: post.postedAt } : {};
  const bare = bareHandle(person.handle ?? author.handle);

  const [added] = await addCatalysts(db, {
    podcastId: podcast.id,
    nomineeProfileId: nominee.id,
    drafts: [
      {
        name: person.name,
        catalystProfileId: person.profileId,
        xHandle: bare,
        imageUrl: person.imageUrl,
        socialLinks: [{ platform: "x", url: `https://x.com/${bare}` }],
      },
    ],
  });
  if (added.status === "name_taken") throw new AppError("catalyst_name_taken", { details: { name: person.name } });
  const catalystId = added.id;
  const refCode = added.refCode ?? newRefCode();
  const created = added.status === "created";
  const newInvite = !added.invitedAt;
  await db
    .update(nc)
    .set({ invitedAt: added.invitedAt ?? invitedAt, refCode, ...postFields })
    .where(eq(nc.id, catalystId));

  // The link names the nomination, so the card leads with it and ops can swap the handle in it.
  const invitePath = catalystInvitePath(
    { x_handle: person.handle ?? author.handle, slug: person.slug },
    nominee.slug ? { podcastSlug: podcast.slug, guestSlug: nominee.slug } : null,
  )!;
  const inviteUrl = `${input.origin.replace(/\/+$/, "")}${invitePath}`;
  // "N people have voted for it since" counts from their post's own date.
  const sinceAsked = post?.postedAt
    ? await countSignatures(db, and(inPair(podcast.id, nominee.id), gte(ns.createdAt, post.postedAt))).catch((error: unknown) => {
        logEvent("warn", "[catalysts] invite: votes since the post failed", { error });
        return 0;
      })
    : null;
  return {
    catalystId,
    created,
    newInvite,
    person,
    madePerson: made ?? null,
    refCode,
    invitePath,
    inviteUrl,
    replyDraft: catalystReplyDraft({
      handle: person.handle ?? author.handle,
      guestName: personName(nominee.firstName, nominee.lastName, nominee.xHandle),
      podcastName: podcast.name,
      voteCount,
      votesSinceAsked: sinceAsked,
      url: inviteUrl,
    }),
  };
}
