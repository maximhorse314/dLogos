import type Mux from "@mux/mux-node";
import { AppError } from "@/lib/errors";
import { isDemoMode } from "@/mocks/demo/flags";

/**
 * The media service's only door to Mux. Fails closed (`media_unavailable`) in demo mode (no real
 * host, demo-mode playbook rule 3) and without credentials. The SDK is loaded on first use, so the
 * modules that only read media rows never load it. Mocked in tests.
 */

/** The longest take we keep. The recorders stop at 300 s; Mux has no duration cap, so the ready event checks it. */
export const MAX_MEDIA_SECONDS = 330;
/** A direct-upload URL Mux accepts bytes on for this long (seconds). */
export const UPLOAD_URL_SECONDS = 900;

export const hasMux = (): boolean => !isDemoMode() && Boolean(process.env.MUX_TOKEN_ID && process.env.MUX_TOKEN_SECRET);

export async function getMux(): Promise<Mux> {
  if (!hasMux()) throw new AppError("media_unavailable", { details: { reason: isDemoMode() ? "demo mode" : "no Mux credentials" } });
  const { default: MuxClient } = await import("@mux/mux-node");
  return new MuxClient({ tokenId: process.env.MUX_TOKEN_ID, tokenSecret: process.env.MUX_TOKEN_SECRET });
}

/**
 * Checks a webhook body against `mux-signature` (and its 5-minute replay window). Needs no API
 * credentials, so it works in every environment. Throws when the signature does not verify.
 */
export async function verifyMuxSignature(rawBody: string, headers: Headers, secret: string): Promise<void> {
  const { default: MuxClient } = await import("@mux/mux-node");
  new MuxClient({ tokenId: "", tokenSecret: "" }).webhooks.verifySignature(rawBody, headers, secret);
}

/** The settings every direct upload gets: one origin, a cost ceiling, test assets off production. */
export function uploadSettings(origin: string) {
  return {
    cors_origin: origin,
    timeout: UPLOAD_URL_SECONDS,
    // Test assets are watermarked, capped at 10 s and deleted after a day: for preview and dev.
    ...(process.env.MUX_TEST_UPLOADS === "1" ? { test: true } : {}),
    new_asset_settings: {
      playback_policy: ["public" as const],
      mp4_support: "standard" as const,
      normalize_audio: true,
      max_resolution_tier: "1080p" as const,
      encoding_tier: "baseline" as const,
    },
  };
}
