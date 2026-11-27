import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { serviceHeartbeats } from "@/db/schema";

/** The index process proves it is alive (`service_heartbeats`); ops-runner's `GET /health/index` reads it. */

export const INDEX_SERVICE = "podcast-index";

export async function recordHeartbeat(db: Db, { service, info = {} }: { service: string; info?: Record<string, unknown> }): Promise<void> {
  await db
    .insert(serviceHeartbeats)
    .values({ service, beatAt: sql`now()`, info })
    .onConflictDoUpdate({ target: serviceHeartbeats.service, set: { beatAt: sql`now()`, info } });
}

/** The service's last beat; null when it never beat. */
export async function getHeartbeat(db: Db, { service }: { service: string }): Promise<{ beatAt: string | null }> {
  const [row] = await db.select({ beatAt: serviceHeartbeats.beatAt }).from(serviceHeartbeats).where(eq(serviceHeartbeats.service, service)).limit(1);
  return { beatAt: row?.beatAt ?? null };
}
