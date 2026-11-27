// ops-runner/src/podcastIndex/feeds/schedule.ts
// How often each tracked feed is checked (spec §4.1, §5.1). Realtime intervals
// are the hosts' own measured cache times: polling faster only re-reads a
// cached copy. Push-covered feeds keep a 15-minute safety poll.

export type HostFamily =
  | "megaphone" | "simplecast" | "omny" | "art19" | "libsyn" | "acast"
  | "npr" | "amperwave" | "podbean" | "flightcast" | "buzzsprout" | "other";

export type TrackingTier = "realtime" | "standard" | "paused";

export type FeedCheckError = "timeout" | "network" | "http_4xx" | "http_5xx" | "gone" | "parse_failed";

const HOST_SUFFIXES: Array<[HostFamily, string[]]> = [
  ["megaphone", ["megaphone.fm"]],
  ["simplecast", ["simplecast.com"]],
  ["omny", ["omnycontent.com", "omny.fm"]],
  ["art19", ["art19.com"]],
  ["libsyn", ["libsyn.com"]],
  ["acast", ["acast.com"]],
  ["npr", ["npr.org"]],
  ["amperwave", ["amperwave.net"]],
  ["podbean", ["podbean.com"]],
  ["flightcast", ["flightcast.com"]],
  ["buzzsprout", ["buzzsprout.com"]],
];

export function hostFamilyFor(url: string): HostFamily {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "other";
  }
  for (const [family, suffixes] of HOST_SUFFIXES) {
    if (suffixes.some((s) => host === s || host.endsWith(`.${s}`))) return family;
  }
  return "other";
}

const REALTIME_SECONDS: Record<HostFamily, number> = {
  omny: 60,
  art19: 60,
  libsyn: 120,
  npr: 120,
  amperwave: 120,
  megaphone: 180,
  podbean: 180,
  flightcast: 300,
  acast: 360,
  simplecast: 900, // must push; its CDN serves hour-old copies anyway
  buzzsprout: 900, // pushes through Google's hub
  other: 300,
};
export const PUSH_SAFETY_SECONDS = 900;
export const STANDARD_SECONDS = 21_600;
export const MAX_BACKOFF_SECONDS = 86_400;

export function pollIntervalFor(tier: TrackingTier, family: HostFamily, hasHub: boolean): number {
  if (tier !== "realtime") return STANDARD_SECONDS;
  return hasHub ? PUSH_SAFETY_SECONDS : REALTIME_SECONDS[family];
}

export function nextCheckAt(
  input: { intervalS: number; consecutiveFailures: number; failed: boolean },
  now: Date,
): Date {
  const seconds = input.failed
    ? Math.min(input.intervalS * 2 ** input.consecutiveFailures, MAX_BACKOFF_SECONDS)
    : input.intervalS;
  return new Date(now.getTime() + seconds * 1000);
}
