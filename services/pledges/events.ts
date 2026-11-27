import { podcastPledgeEvents } from "@/db/schema";
import type { Db } from "@/db/client";
import type { PledgeEvent } from "@/interfaces/pledge";
import { pgErrorCode, UNIQUE_VIOLATION } from "./rows";

export interface PledgeEventInput {
  pledgeId: string;
  eventType: PledgeEvent["event_type"];
  description: string;
  actorType?: string;
  actorId?: string | null;
  payload?: Record<string, unknown>;
}

/**
 * One row on a pledge's timeline (`podcast_pledge_events`, what the dashboard renders). A webhook
 * event recorded twice (Stripe redelivers) collides on the event-id unique index and is a no-op;
 * any other failure throws, and each caller decides whether its event is operative or bookkeeping.
 */
export async function insertPledgeEvent(db: Db, input: PledgeEventInput): Promise<void> {
  try {
    await db.insert(podcastPledgeEvents).values({
      pledgeId: input.pledgeId,
      eventType: input.eventType,
      description: input.description,
      actorType: input.actorType ?? null,
      actorId: input.actorId ?? null,
      payload: input.payload ?? {},
    });
  } catch (error) {
    if (input.payload?.stripe_event_id && pgErrorCode(error) === UNIQUE_VIOLATION) return;
    throw error;
  }
}
