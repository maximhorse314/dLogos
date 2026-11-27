"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { AppError, isAppError } from "@/lib/errors";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { listPanelResponses, panelResponsesCsv } from "@/services/podcasts";
import { eventAt } from "./responsesHoles";

/**
 * The host's CSV of an event's responses, for a dLogos admin or a manager of the show
 * (`services/podcasts` `listPanelResponses` refuses anyone else with `forbidden`); the viewer is the
 * identity cookie. The event and show are resolved here from the slug and path, never taken from the
 * client. The list itself is the page's viewer hole (`responsesHoles.tsx`).
 */

const Address = z.object({ slug: z.string().trim().min(1).max(200), path: z.string().trim().min(1).max(100) });
const LIST_LIMIT = { key: "podcast-event-responses", max: 60 } as const;

/** Every response to the event as a CSV file's text (newest first, BOM for Excel), for the host's download. */
export async function exportEventResponsesCsv(raw: unknown): Promise<Envelope<{ filename: string; csv: string }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: Address,
      auth: "viewer",
      limit: LIST_LIMIT,
      messages: { sign_in: "Sign in with an email that has access to this show, then try the download again." },
    });
    const day = new Date().toISOString().slice(0, 10);
    const found = await eventAt(input.slug, input.path, (formKey) =>
      callService(listPanelResponses, { podcastSlug: input.slug, formKey, actor: { email: viewer!.email } }, (r) => {
        if (!r.ok) return { message: r.error.code === "forbidden" ? "Sign in with an email that has access to this show, then try the download again." : "Couldn't prepare the download. Try again." };
        return { data: { filename: `${formKey}-responses-${day}.csv`, csv: panelResponsesCsv(r.data) } };
      }),
    );
    if (!found?.rows) throw new AppError("not_found", { details: { reason: "form" } });
    return ok(await found.rows);
  } catch (error) {
    if (isAppError(error) && error.code === "not_found") error.userMessage = "That form isn't available.";
    return toEnvelope(error);
  }
}
