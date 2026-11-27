import { AppError } from "@/lib/errors";
import { isStaffEmail } from "@/services/profiles/identity";
import { canManage } from "@/services/podcasts";
import type { Db } from "@/db/client";
import type { PageEditor } from "./types";

/**
 * Who may change a nomination page's details and updates: a dLogos admin, or a manager of the show
 * (`podcasts.canManage`). The actor comes from `guard` (the hub's verified token), never from the
 * request body. Throws `forbidden`.
 */
export async function requirePageEditor(db: Db, actor: PageEditor, podcastId: string): Promise<void> {
  if (isStaffEmail(actor.email)) return;
  if (await canManage(db, { actor, podcastId })) return;
  throw new AppError("forbidden");
}
