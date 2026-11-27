"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { SITE_URL } from "@/lib/seo";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { reportError } from "@/lib/errors";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { CatalystIdSchema, CatalystInviteBodySchema, CatalystUpdateBodySchema } from "@/schemas/catalysts";
import { inviteCatalyst, listCatalystInvites, removeCatalyst, setCatalystClaimed, type AdminCatalystRow, type InviteResult, type NominationCatalyst } from "@/services/catalysts";
import { hubKeyCatalysts } from "@/services/admin";
import { HUB_MESSAGES } from "./guard";

/**
 * THE CATALYST CLAIM'S ADMIN ACTIONS (docs/routes/catalyst-claim.md): the Admin Hub's Catalysts
 * section and the catalyst page's "making their card" screen call these over `services/catalysts`.
 * dLogos admins only (`guard` `auth: "admin"`: the admin's deep access token, then a dLogos
 * address), on the retired `/api/v2/admin/catalysts` route's rate limit.
 */

const ROUTE = "/api/v2/admin/catalysts";
const REFUSALS = { sign_in: "Your session has expired. Sign out and sign in again.", forbidden: "This account is not an admin. Sign in with a dLogos address." };
const admin = (token: unknown, invalid: string) => ({ auth: "admin" as const, token, limit: { key: ROUTE, max: 30 }, messages: { ...REFUSALS, invalid_input: invalid } });
const BAD_CATALYST = "That catalyst is not valid.";

/**
 * After the response (`after()`), loaded on demand: the hub's client modules import this file for its
 * action references, and `next/server`, search and the server analytics module have no place in their graph.
 */
async function later(task: () => Promise<unknown>): Promise<void> {
  const { after } = await import("next/server");
  after(task);
}

async function capture(event: string, props: Record<string, unknown>): Promise<void> {
  const analytics = await import("@/lib/analytics/server");
  await analytics.captureServerEvent(event, props);
}

const RefInput = z.object({ podcastId: z.string().uuid(), profileId: z.string().uuid() });

/** A nomination's invited and championing catalysts, with the votes each brought. */
export async function hubCatalystsAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<{ catalysts: AdminCatalystRow[] }>> {
  try {
    const ref = (rawRef ?? {}) as { podcastId?: unknown; profileId?: unknown };
    const { input } = await guard({ podcastId: ref.podcastId, profileId: ref.profileId }, { schema: RefInput, ...admin(rawToken, "That nomination is not valid.") });
    const reply = await callService(listCatalystInvites, { podcastId: input.podcastId, nomineeProfileId: input.profileId }, (r) =>
      r.ok ? {} : { message: "We couldn't load the catalysts. Please try again." },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/**
 * Manage's Key Catalysts: the nomination's whole catalyst list (every row Manage reorders and
 * rewrites). A dLogos admin, or the manager of the nomination's podcast.
 */
export async function hubKeyCatalystsAction(rawToken: unknown, rawRef: unknown): Promise<Envelope<{ catalysts: NominationCatalyst[] }>> {
  const FAILED = "Couldn't load the catalysts. Try again.";
  try {
    const ref = (rawRef ?? {}) as { podcastId?: unknown; profileId?: unknown };
    const { input, admin } = await guard(
      { podcastId: ref.podcastId, profileId: ref.profileId },
      {
        schema: RefInput,
        auth: "hub",
        token: rawToken,
        limit: { key: "/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts", max: 60 },
        messages: { ...HUB_MESSAGES, invalid_input: "That nomination is not valid." },
      },
    );
    const reply = await callService(hubKeyCatalysts, { ...input, actor: admin! }, (r) =>
      r.ok ? { data: { catalysts: r.data.catalysts } } : r.error.code === "forbidden" ? { message: HUB_MESSAGES.forbidden } : { message: FAILED },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** The sentence for an invite the service refused, naming the handle where it helps. */
function inviteRefusal(code: string, details: Record<string, unknown> | undefined): string | undefined {
  const handle = typeof details?.handle === "string" ? details.handle : null;
  if (code === "handle_mismatch") return `That post is by ${String(details?.postAuthor)}, not ${String(details?.given)}.`;
  if (code === "x_account_not_found" && handle) return `We couldn't find ${handle} on X. Check the handle, or paste a link to their post.`;
  if (code === "x_unavailable" && handle) return `We couldn't look up ${handle} on X just now. Paste a link to their post and the card takes their name and photo from it.`;
  if (code === "internal") return "We couldn't create the invite. Please try again.";
  return undefined;
}

/**
 * Invite someone by their post on X (preferred: the page quotes it) or their X handle. Captured on
 * the server (`catalyst_v1:invite_created`) once the invite exists; `from` says which screen asked:
 * "hub" (the Admin Hub) or "link" (an invite link whose handle an admin swapped for someone new).
 */
export async function inviteCatalystAction(rawToken: unknown, body: unknown, rawFrom: unknown): Promise<Envelope<Omit<InviteResult, "madePerson">>> {
  const from = rawFrom === "link" ? "link" : "hub";
  try {
    const { input } = await guard(body, { schema: CatalystInviteBodySchema, ...admin(rawToken, "Paste a link to the person's post on X, or their X handle.") });
    const reply = await callService(
      inviteCatalyst,
      { podcastId: input.podcast_id, nomineeProfileId: input.nominee_profile_id, postUrl: input.post_url || undefined, handle: input.handle, origin: SITE_URL },
      async (r) => {
        if (!r.ok) return { message: inviteRefusal(r.error.code, r.error.details) };
        const made = r.data.madePerson;
        if (made) {
          await later(async () => {
            const { indexPerson } = await import("@/services/search");
            await indexPerson(made).catch((error: unknown) => reportError(error, { where: "catalyst invite: index person" }));
          });
        }
        await later(() =>
          capture(ANALYTICS_EVENTS.catalyst.inviteCreated, {
            catalyst_id: r.data.catalystId,
            handle: r.data.person.handle ?? input.handle ?? null,
            created: r.data.created,
            by: input.post_url ? "post" : "handle",
            from,
          }),
        );
        const { madePerson: _made, ...invite } = r.data;
        return { data: invite, message: r.data.newInvite ? "Invite created." : "Invite updated." };
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const ChampionInput = CatalystUpdateBodySchema.extend({ catalystId: CatalystIdSchema });

/** Mark a catalyst as championing (they said yes somewhere we cannot check), or take it back. */
export async function setCatalystChampionAction(rawToken: unknown, rawId: unknown, body: unknown): Promise<Envelope<{ catalystId: string; claimed: boolean }>> {
  try {
    const { input } = await guard({ catalystId: rawId, claimed: (body as { claimed?: unknown } | null)?.claimed }, { schema: ChampionInput, ...admin(rawToken, BAD_CATALYST) });
    const reply = await callService(setCatalystClaimed, { catalystId: input.catalystId, claimed: input.claimed }, (r) => {
      if (!r.ok) return { message: r.error.code === "catalyst_not_found" ? undefined : "We couldn't update that catalyst. Please try again." };
      const message = r.data.already ? "Already claimed." : r.data.claimed ? "Marked as claimed. They show under Championed by now." : "Claim removed. They no longer show under Championed by.";
      return { data: { catalystId: r.data.catalystId, claimed: r.data.claimed }, message };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Remove the catalyst (a removal request): their credit, their page's nomination and their rally link go. */
export async function removeCatalystAction(rawToken: unknown, rawId: unknown): Promise<Envelope<{ catalystId: string }>> {
  try {
    const { input } = await guard({ catalystId: rawId }, { schema: z.object({ catalystId: CatalystIdSchema }), ...admin(rawToken, BAD_CATALYST) });
    const reply = await callService(removeCatalyst, input, (r) =>
      r.ok ? { message: "Removed. Their credit and rally link are gone." } : { message: "We couldn't remove that catalyst. Please try again." },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
