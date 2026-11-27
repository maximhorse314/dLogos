import type { Db } from "@/db/client";
import { listTopicsWithStats, type TopicWithStatsRow } from "@/services/topics";
import { requireHubRole, type HubActor } from "../actor";

/**
 * Manage's Topics & Questions sections: a show's or a nomination's topics, every source (admins
 * moderate fan-submitted rows here too, not only AI-seeded ones), through the hub's grant. The rows
 * are `services/topics`'.
 */
export async function hubTopics(
  db: Db,
  input: { podcastId: string; speakerProfileId?: string | null; speakerXHandle?: string | null; actor: HubActor },
): Promise<TopicWithStatsRow[]> {
  await requireHubRole(db, { actor: input.actor, podcastId: input.podcastId });
  return listTopicsWithStats(db, {
    podcastId: input.podcastId,
    speakerProfileId: input.speakerProfileId ?? null,
    speakerXHandle: input.speakerXHandle ?? null,
    limit: 100,
  });
}
