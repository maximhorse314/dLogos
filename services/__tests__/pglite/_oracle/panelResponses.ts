// FROZEN 2026-10-21: `services/podcasts/panelForms.ts` `listPanelResponses` before it became one statement
// keyed by the show's id or slug (the access check inside it). The parity oracle for `eventBundles.pglite.ts`.
// Never edit.
import { and, desc, eq } from "drizzle-orm";
import { podcastFormResponses } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { isStaffEmail } from "@/services/profiles/identity";
import { canManage } from "@/services/podcasts/managers";
import type { PanelFormResponse } from "@/services/podcasts/types";

async function canViewPanelResponses(db: Db, { email, podcastId }: { email: string | null | undefined; podcastId: string }): Promise<boolean> {
  if (!email) return false;
  if (isStaffEmail(email)) return true;
  return canManage(db, { actor: { email }, podcastId });
}

export async function listPanelResponses(
  db: Db,
  { podcastId, formKey, actor }: { podcastId: string; formKey: string; actor: { email: string | null | undefined } },
): Promise<PanelFormResponse[]> {
  if (!(await canViewPanelResponses(db, { email: actor.email, podcastId }))) throw new AppError("forbidden", { details: { podcastId } });
  const rows = await db
    .select({
      id: podcastFormResponses.id,
      name: podcastFormResponses.name,
      email: podcastFormResponses.email,
      occupation: podcastFormResponses.occupation,
      involvement: podcastFormResponses.involvement,
      context: podcastFormResponses.context,
      question: podcastFormResponses.question,
      questionFor: podcastFormResponses.questionFor,
      source: podcastFormResponses.source,
      createdAt: podcastFormResponses.createdAt,
    })
    .from(podcastFormResponses)
    .where(and(eq(podcastFormResponses.podcastId, podcastId), eq(podcastFormResponses.formKey, formKey)))
    .orderBy(desc(podcastFormResponses.createdAt))
    .limit(1000);
  return rows.map((r) => ({ ...r, involvement: r.involvement ?? [], source: r.source === "widget" ? "widget" : "page" }));
}
