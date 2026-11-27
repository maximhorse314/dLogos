// ops-runner/src/podcastIndex/jobs/backoff.ts
// Retry timing for episode_jobs (spec §4.9).
export const MAX_ATTEMPTS = 3;

export function retryAt(attempts: number, now: Date): Date {
  return new Date(now.getTime() + 2 ** attempts * 60_000);
}

export function nextUtcMidnight(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}
