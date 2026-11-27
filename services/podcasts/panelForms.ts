import { and, desc, eq, sql } from "drizzle-orm";
import { podcastFormResponses, podcastManagers, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import { oneRow, type IdRef } from "@/db/bundle";
import { AppError } from "@/lib/errors";
import { PANEL_INVOLVEMENT, isQuestionTarget, podcastEventFor, type PodcastEvent } from "@/constants/podcastEvents";
import type { PanelFormSubmission } from "@/schemas/podcastFormResponse";
import { isStaffEmail } from "@/services/profiles/identity";
import { canManage, normalizeManagerEmail } from "./managers";
import type { PanelFormResponse } from "./types";

/**
 * A podcast event's question form (`constants/podcastEvents.ts`): the submissions people send at
 * the venue, and the host's live list and CSV. The event comes from the form key and only its own
 * show accepts it; the list is for a dLogos admin or a manager of the show.
 */

/** The SQLSTATE of a driver error (Drizzle wraps it as `cause`). */
const pgCode = (error: unknown): string | undefined => {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

/**
 * Save one submission to the show at `podcastSlug` (the form's page has only its address, so it reads
 * no row). Throws `not_found` (`details.reason: "form"`) for a form that is not this show's or a show
 * that does not exist, `invalid_input` for a honeypot hit or a question addressed to someone the event
 * does not name. A signed-in fan's profile is linked; a profile that no longer exists is dropped, never
 * the submission. Returns the show's id for the caller's capture.
 */
export async function savePanelResponse(
  db: Db,
  { podcastSlug, form, profileId }: { podcastSlug: string; form: PanelFormSubmission; profileId: string | null },
): Promise<{ id: string; podcastId: string; event: PodcastEvent; asked: boolean }> {
  if (form.website) throw new AppError("invalid_input", { details: { field: "website" } });
  const event = podcastEventFor(podcastSlug, form.formKey);
  if (!event) throw new AppError("not_found", { details: { reason: "form" } });
  if (form.question && form.questionFor && !isQuestionTarget(event, form.questionFor)) {
    throw new AppError("invalid_input", { details: { field: "questionFor" } });
  }
  const [show] = await db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.slug, podcastSlug)).limit(1);
  if (!show) throw new AppError("not_found", { details: { reason: "form" } });
  const podcastId = show.id;

  const row = {
    podcastId,
    formKey: event.formKey,
    name: form.name,
    email: form.email,
    occupation: form.occupation,
    involvement: form.involvement,
    question: form.question,
    questionFor: form.question ? form.questionFor : null,
    source: form.source,
    profileId,
    context: form.context,
  };
  const insert = (values: typeof row) => db.insert(podcastFormResponses).values(values).returning({ id: podcastFormResponses.id });
  let saved: { id: string }[];
  try {
    saved = await insert(row);
  } catch (error) {
    // A signed cookie can outlive its profile (a merge deletes the old row): keep the submission.
    if (pgCode(error) !== "23503" || !row.profileId) throw error;
    saved = await insert({ ...row, profileId: null });
  }
  return { id: saved[0].id, podcastId, event, asked: Boolean(form.question) };
}

/** May this address read the show's responses? A dLogos admin, or a manager of the show. */
export async function canViewPanelResponses(db: Db, { email, podcastId }: { email: string | null | undefined; podcastId: string }): Promise<boolean> {
  if (!email) return false;
  if (isStaffEmail(email)) return true;
  return canManage(db, { actor: { email }, podcastId });
}

/** The show: its id, or its slug (the responses page has only the address; the id is found in the statement). */
export type PanelShow = { podcastId: string } | { podcastSlug: string };

/**
 * Every response to one event's form for this show, newest first (the host's live view and CSV).
 * Throws `forbidden` unless the actor may read them (`canViewPanelResponses`). One statement, the
 * access check included (docs/playbooks/services.md §4 rules 1–2); no statement for an actor who
 * cannot be a manager (no or a malformed address).
 */
export async function listPanelResponses(
  db: Db,
  { formKey, actor, ...show }: PanelShow & { formKey: string; actor: { email: string | null | undefined } },
): Promise<PanelFormResponse[]> {
  const forbidden = () => new AppError("forbidden", { details: show });
  const staff = !!actor.email && isStaffEmail(actor.email);
  const managerEmail = staff ? null : normalizeManagerEmail(actor.email);
  if (!staff && !managerEmail) throw forbidden();
  const podcastId: IdRef = "podcastId" in show ? show.podcastId : sql`(select ${podcasts.id} from ${podcasts} where ${podcasts.slug} = ${show.podcastSlug})`;
  const manages = db
    .select({ one: sql`1` })
    .from(podcastManagers)
    .where(and(eq(podcastManagers.podcastId, podcastId), eq(podcastManagers.email, managerEmail ?? "")));
  const access = db.$with("access").as(db.select({ allowed: (staff ? sql<boolean>`true` : sql<boolean>`exists(${manages})`).as("allowed") }).from(oneRow));
  const rows = await db
    .with(access)
    .select({
      allowed: access.allowed,
      response: {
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
      },
    })
    .from(access)
    .leftJoin(podcastFormResponses, and(sql`${access.allowed}`, eq(podcastFormResponses.podcastId, podcastId), eq(podcastFormResponses.formKey, formKey)))
    .orderBy(desc(podcastFormResponses.createdAt))
    .limit(1000);
  if (!rows[0]?.allowed) throw forbidden();
  return rows.flatMap(({ response: r }) => (r ? [{ ...r, involvement: r.involvement ?? [], source: r.source === "widget" ? ("widget" as const) : ("page" as const) }] : []));
}

const PANEL_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/**
 * One CSV cell. Quoted when it holds a comma, quote or line break; a cell that starts like a
 * formula (= + - @, tab, CR) gets a leading apostrophe, so a spreadsheet shows what the attendee
 * typed instead of running it.
 */
export function csvCell(value: string | null | undefined): string {
  let v = value ?? "";
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, "\"\"")}"` : v;
}

/** Every response as a CSV, newest first, with a BOM so Excel reads it as UTF-8. */
export function panelResponsesCsv(rows: PanelFormResponse[]): string {
  const label = new Map<string, string>(PANEL_INVOLVEMENT.map((o) => [o.id, o.label]));
  const header = ["Submitted (Pacific)", "Name", "Email", "What they do", "Interested in", "More context", "Question", "Question for", "Sent from", "Submitted (UTC)"];
  const lines = rows.map((r) =>
    [
      PANEL_TIME.format(new Date(r.createdAt)),
      r.name,
      r.email,
      r.occupation,
      r.involvement.map((id) => label.get(id) ?? id).join("; "),
      r.context,
      r.question,
      r.questionFor,
      r.source === "widget" ? "Podcast page" : "Form page",
      r.createdAt,
    ]
      .map(csvCell)
      .join(","),
  );
  return `﻿${[header.map(csvCell).join(","), ...lines].join("\r\n")}\r\n`;
}
