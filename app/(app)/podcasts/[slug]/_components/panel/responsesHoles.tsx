import { connection } from "next/server";
import type { PageHoleRenderer } from "@/app/_shared/lib/viewer/slots";
import { isAppError } from "@/lib/errors";
import { rethrowNextErrors } from "@/lib/errors/next";
import { callService } from "@/lib/services/callService";
import { podcastEventAtPath } from "@/constants/podcastEvents";
import { listPanelResponses } from "@/services/podcasts";
import { loadPodcast } from "../../_lib/loaders";
import { EventResponsesBody } from "./EventResponsesBody";
import type { EventRouteQuery, Route } from "./eventRoutes";

export const RESPONSES_LOAD_FAILED = "Couldn't load the responses. Refresh to try again.";

/**
 * The event at this address and its show, with the viewer's list started beside the show's cached
 * row, never after it: the list finds the show by its slug and checks access in its own statement,
 * so the whole read is one wave (docs/playbooks/services.md §4 rules 1–2). Null when this show has
 * no such event; the show decides first, so a wrong address is never answered by the list's refusal.
 * The responses hole and the CSV action (`responsesActions.tsx`) read through it.
 */
export async function eventAt<T>(slug: string, path: string, list: ((formKey: string) => Promise<T>) | null) {
  const event = podcastEventAtPath(slug, path);
  if (!event) return null;
  const rows = list ? list(event.formKey) : null;
  rows?.catch(() => undefined); // awaited by the caller once the show is known
  const podcast = await loadPodcast(slug);
  return podcast ? { event, podcast, rows } : null;
}

/**
 * THE RESPONSES PAGE'S VIEWER HOLE (docs/playbooks/page.md §6a; docs/routes/events.md): `responses`, the
 * list for the signed-in viewer, read on the server in the page's own response. For a dLogos admin or a
 * manager of the show (`services/podcasts` `listPanelResponses` refuses anyone else with `forbidden`, the
 * denial); the viewer is the identity cookie's address. `?view=` picks the tab. Signed out, the slot keeps
 * its default (the sign-in box, `eventRoutes.tsx`); an address with no event or show keeps it too, and the
 * heading's gate answers the 404. Request time only (`connection()` before the read).
 */
export function eventResponsesViewerHoles(route: Route, searchParams: Promise<EventRouteQuery>): PageHoleRenderer {
  return async function responsesHole(hole, viewer) {
    if (hole.id !== "responses" || !viewer.identity) return null;
    await connection();
    const { slug, path } = await route;
    const email = viewer.identity.email;
    // The list starts with the gate; the query string only picks the tab it renders.
    const reading = eventAt(slug, path, (formKey) =>
      callService(listPanelResponses, { podcastSlug: slug, formKey, actor: { email } }, (r) =>
        r.ok || r.error.code === "forbidden" ? {} : { message: RESPONSES_LOAD_FAILED },
      ),
    );
    const [found, query] = await Promise.all([reading, searchParams]);
    if (!found?.rows) return null;
    const view = query.view === "all" ? "all" : "questions";
    const props = { event: found.event, podcast: found.podcast, slug, view, viewerEmail: email } as const;
    try {
      const { data: rows } = await found.rows;
      return <EventResponsesBody {...props} state={{ kind: "ok", rows }} />;
    } catch (error) {
      rethrowNextErrors(error);
      if (isAppError(error) && error.code === "forbidden") return <EventResponsesBody {...props} state={{ kind: "denied" }} />;
      return <EventResponsesBody {...props} state={{ kind: "error", message: (isAppError(error) && error.userMessage) || RESPONSES_LOAD_FAILED }} />;
    }
  };
}
