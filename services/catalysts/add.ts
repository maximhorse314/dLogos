import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationCatalysts as nc, profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import type { CatalystItem } from "@/schemas/seeding";
import { socialLinksOf } from "./list";
import type { SocialLink } from "./types";

/**
 * ADDING A CATALYST TO A NOMINATION (core): the one rule every writer of `nomination_catalysts`
 * follows (the hub's invite, a host's manual add, research, campaign seeding). Each writer resolves
 * the person its own way and hands drafts here; this decides whether a draft is a new row, a row
 * already on the list, or a row the list can't take. It never overwrites a row's content.
 *
 * One row per person per nomination, matched in this order:
 * 1. the same linked profile: "listed";
 * 2. an unlinked row whose X link names the same handle (older research, about one row in five on
 *    staging): linked to the profile and kept, "linked";
 * 3. the same name on another row: "name_taken" ((podcast, name, nominee) is unique), nothing written.
 * Otherwise a new row, "created", carrying the nominee's legacy `x_handle` as their profile has it
 * now (the database's trigger derives the same; demo mode's PGlite runs none).
 */

export interface CatalystDraft {
  name: string;
  /** Their profile; null for a name-only row (debug seeding). */
  catalystProfileId: string | null;
  /** Their bare X handle, to find an unlinked row by its X link. */
  xHandle?: string | null;
  imageUrl?: string | null;
  socialUrl?: string | null;
  socialLinks?: SocialLink[];
  descriptor?: string | null;
  comment?: string | null;
  /** The column's default (0) when absent. */
  displayOrder?: number;
  /** The profile that added them. */
  createdBy?: string | null;
}

export type AddedCatalyst =
  | { status: "created" | "listed" | "linked"; id: string; refCode: string | null; invitedAt: string | null }
  | { status: "name_taken"; id: null };

/** A generated catalyst (research, seeding) as a draft: its profile is the one resolution matched. */
export function draftOfItem(item: CatalystItem, ctx: { displayOrder: number; createdBy: string; xHandle?: string | null }): CatalystDraft {
  return {
    name: item.name,
    catalystProfileId: item.catalyst_profile_id,
    xHandle: ctx.xHandle ?? null,
    comment: item.comment,
    descriptor: item.descriptor,
    socialUrl: item.social_url,
    imageUrl: item.image_url,
    displayOrder: ctx.displayOrder,
    createdBy: ctx.createdBy,
  };
}

/** The bare, lowercase X handle a catalyst row's links point at, or null. */
export function xHandleOfLinks(links: unknown): string | null {
  if (!Array.isArray(links)) return null;
  for (const link of links) {
    const url = (link as { url?: unknown } | null)?.url;
    if (typeof url !== "string") continue;
    const m = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/?(?:[?#].*)?$/i.exec(url.trim());
    if (m) return m[1].toLowerCase();
  }
  return null;
}

/** A jsonb column read back: an array, or text holding one (demo mode's PGlite keeps JSON as text). */
function linksOf(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

const ROW = { id: nc.id, refCode: nc.refCode, invitedAt: nc.invitedAt };

type Pair = { podcastId: string; nomineeProfileId: string };

async function findListed(db: Db, pair: Pair, draft: CatalystDraft): Promise<AddedCatalyst | null> {
  const onPair = and(eq(nc.podcastId, pair.podcastId), eq(nc.nomineeProfileId, pair.nomineeProfileId));
  if (draft.catalystProfileId) {
    const [mine] = await db.select(ROW).from(nc).where(and(onPair, eq(nc.catalystProfileId, draft.catalystProfileId))).limit(1);
    if (mine) return { status: "listed", ...mine };
    const bare = draft.xHandle?.replace(/^@/, "").toLowerCase();
    if (bare) {
      const unlinked = await db.select({ ...ROW, socialLinks: nc.socialLinks, socialUrl: nc.socialUrl }).from(nc).where(and(onPair, isNull(nc.catalystProfileId)));
      const match = unlinked.find((r) => xHandleOfLinks(socialLinksOf(linksOf(r.socialLinks), r.socialUrl)) === bare);
      if (match) {
        await db.update(nc).set({ catalystProfileId: draft.catalystProfileId }).where(eq(nc.id, match.id));
        return { status: "linked", id: match.id, refCode: match.refCode, invitedAt: match.invitedAt };
      }
    }
  }
  const [named] = await db.select({ id: nc.id }).from(nc).where(and(onPair, eq(nc.name, draft.name))).limit(1);
  return named ? { status: "name_taken", id: null } : null;
}

/** The drafts in order, one answer each. */
export async function addCatalysts(db: Db, { podcastId, nomineeProfileId, drafts }: Pair & { drafts: CatalystDraft[] }): Promise<AddedCatalyst[]> {
  const pair = { podcastId, nomineeProfileId };
  const out: AddedCatalyst[] = [];
  let nomineeHandle: string | null | undefined;
  for (const draft of drafts) {
    const listed = await findListed(db, pair, draft);
    if (listed) {
      out.push(listed);
      continue;
    }
    if (nomineeHandle === undefined) {
      nomineeHandle = (await db.select({ xHandle: profiles.xHandle }).from(profiles).where(eq(profiles.id, nomineeProfileId)).limit(1))[0]?.xHandle ?? null;
    }
    const [inserted] = await db
      .insert(nc)
      .values({
        podcastId,
        nomineeProfileId,
        xHandle: nomineeHandle,
        catalystProfileId: draft.catalystProfileId,
        name: draft.name,
        imageUrl: draft.imageUrl || null,
        socialUrl: draft.socialUrl || null,
        socialLinks: draft.socialLinks ?? [],
        descriptor: draft.descriptor || null,
        comment: draft.comment || null,
        ...(draft.displayOrder != null ? { displayOrder: draft.displayOrder } : {}),
        createdBy: draft.createdBy ?? null,
      })
      .onConflictDoNothing()
      .returning(ROW);
    if (inserted) {
      out.push({ status: "created", ...inserted });
      continue;
    }
    // Another writer added the same person or name in between: answer with their row.
    const raced = await findListed(db, pair, draft);
    if (!raced) throw new AppError("internal", { details: { reason: "catalyst insert conflicted" } });
    out.push(raced);
  }
  return out;
}

