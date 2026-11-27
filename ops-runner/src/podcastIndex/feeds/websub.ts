// ops-runner/src/podcastIndex/feeds/websub.ts
// WebSub (PubSubHubbub) push for feeds that advertise a hub (spec §5.2).
// Secrets are derived, not stored: HMAC(WEBSUB_MASTER_SECRET, podcast_id).
import crypto from "crypto";

export const LEASE_SECONDS = 864_000; // 10 days
/** The longest lease a hub may grant us that we will record. */
export const MAX_LEASE_SECONDS = 30 * 86_400;
const RENEW_WITHIN_MS = 2 * 86_400_000;

export function websubSecretFor(master: string, podcastId: string): string {
  return crypto.createHmac("sha256", master).update(podcastId).digest("hex");
}

/**
 * A per-podcast token in the callback path, known only to the hub we sent it to.
 * Without it anyone could "confirm" a subscription for a public feed URL and drop
 * that feed to the slow push-covered poll (final review I1).
 */
export function websubCallbackToken(master: string, podcastId: string): string {
  return crypto.createHmac("sha256", master).update(`callback:${podcastId}`).digest("hex").slice(0, 32);
}

/** X-Hub-Signature: "sha1=<hex>" or "sha256=<hex>". Length-checked before timingSafeEqual (g16). */
export function verifyHubSignature(raw: Buffer, header: string | undefined, secret: string): boolean {
  if (!header) return false;
  const [algo, given] = header.split("=", 2);
  if (!given || (algo !== "sha1" && algo !== "sha256")) return false;
  const expected = crypto.createHmac(algo, secret).update(raw).digest("hex");
  const a = Buffer.from(given, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function subscribe(
  fetchImpl: typeof fetch,
  s: { hub: string; topic: string; callback: string; secret: string; leaseSeconds: number },
): Promise<{ ok: boolean; status: number }> {
  const body = new URLSearchParams({
    "hub.mode": "subscribe",
    "hub.topic": s.topic,
    "hub.callback": s.callback,
    "hub.secret": s.secret,
    "hub.lease_seconds": String(s.leaseSeconds),
  });
  const res = await fetchImpl(s.hub, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() });
  return { ok: res.status === 202 || res.status === 204, status: res.status };
}

export interface WebsubRow {
  podcast_id: string;
  websub_hub: string | null;
  websub_topic: string | null;
  websub_lease_until: string | null;
}

export async function renewWebsubLeases(deps: {
  rows: () => Promise<WebsubRow[]>;
  fetchImpl: typeof fetch;
  publicUrl: string;
  masterSecret: string;
}): Promise<number> {
  const cutoff = Date.now() + RENEW_WITHIN_MS;
  let sent = 0;
  for (const r of await deps.rows()) {
    if (!r.websub_hub || !r.websub_topic) continue;
    if (r.websub_lease_until && Date.parse(r.websub_lease_until) > cutoff) continue;
    const out = await subscribe(deps.fetchImpl, {
      hub: r.websub_hub,
      topic: r.websub_topic,
      callback: `${deps.publicUrl.replace(/\/$/, "")}/webhooks/websub/${r.podcast_id}/${websubCallbackToken(deps.masterSecret, r.podcast_id)}`,
      secret: websubSecretFor(deps.masterSecret, r.podcast_id),
      leaseSeconds: LEASE_SECONDS,
    });
    if (out.ok) sent++;
  }
  return sent;
}
