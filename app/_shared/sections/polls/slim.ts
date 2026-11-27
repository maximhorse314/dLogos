import type { Poll } from "@/services/polls";

/**
 * A poll as it crosses into a client island. The card never renders an
 * option's linked entity (name, image, href per option), so it is dropped
 * before the props are serialized — the RSC payload carries every island prop
 * a second time next to the HTML (migration §13).
 */
export function slimPoll(poll: Poll): Poll {
  return { ...poll, options: poll.options.map((o) => ({ ...o, entity: null })) };
}
