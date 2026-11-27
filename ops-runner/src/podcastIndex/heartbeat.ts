// ops-runner/src/podcastIndex/heartbeat.ts
// The index process proves it is alive (spec §7): GET /health/index reads it.
import { callService } from "@/lib/services/callService";
import { INDEX_SERVICE, recordHeartbeat } from "@/services/podcastIndex";

export { INDEX_SERVICE };

export async function beat(info: Record<string, unknown> = {}): Promise<void> {
  await callService(recordHeartbeat, { service: INDEX_SERVICE, info });
}
