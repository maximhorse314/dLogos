import type { DrawJob } from "./types";

/** One draw's identity: a request with no theme is the light one, and ids are in a fixed order. */
export function drawJobKey(job: DrawJob): string {
  const { ref, image, theme, fan, param } = job.request;
  const ids = Object.entries(ref.ids).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([ref.page, ids, image, theme ?? "light", fan ?? null, param ?? null, !!job.compose, !!job.force]);
}
