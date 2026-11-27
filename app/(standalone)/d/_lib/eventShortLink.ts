import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { callService } from "@/lib/services/callService";
import { getPodcastGate } from "@/services/podcasts";
import { podcastEventByFormKey } from "@/constants/podcastEvents";
import { eventDestination } from "@/lib/urlAliases/eventDestination";

/**
 * Send a podcast event's short link (`/d/<name>`) to its form in this
 * environment. A static route per event, not a `url_aliases` row: an alias can
 * only send people to a podcast, profile or nomination page, never to a page
 * under it like an event's form. Being static, each wins over `/d/[alias]`, so
 * an admin alias of the same name would be shadowed. The show's slug differs
 * between production and staging (`eventDestination`).
 *
 * `proxy.ts` answers first with the same decision on its own client: the 307, or a real 404. This
 * runs only when the proxy's read fails or times out (docs/routes/flow-pages.md).
 */
export async function redirectToEvent(formKey: string): Promise<never> {
  const event = podcastEventByFormKey(formKey);
  if (!event) notFound();
  // Per request, never at build: a prerender's read is cut off when the prerender ends.
  await connection();
  const destination = await eventDestination(event, (slug) => podcastExists(slug, event.shortPath));
  if (!destination) notFound();
  redirect(destination);
}

/** Whether this environment has the show (`services/podcasts`' gate). A failed read is a miss, logged. */
async function podcastExists(slug: string, logKey: string): Promise<boolean> {
  try {
    return Boolean((await callService(getPodcastGate, { slug })).data);
  } catch (error) {
    console.error(`[${logKey}] podcast read failed`, error);
    return false;
  }
}
