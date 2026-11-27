import { SHARE_TONE_IDS, DEFAULT_TONE } from "@/lib/share-templates/config";
import type { ShareToneId, ShareTemplateId } from "@/lib/share-templates/types";

/**
 * The `/og` query contract, parsed exactly as `pages/og.tsx`'s
 * `getServerSideProps` did. The screenshot service builds these URLs, so every
 * rule here (which templates exist, the tone fallback, the 200-char cap, a
 * repeated param counting as absent) is part of that contract.
 */

type Query = Record<string, string | string[] | undefined>;

const VALID_TEMPLATES: ShareTemplateId[] = ["guest_share", "speaker_share", "topic_share", "podcast_share"];

export type OgRequest =
  | { template: "guest_share"; toneId: ShareToneId; customText?: string; podcastSlug: string; xHandle: string }
  /** A known template with no renderer yet, a missing identifier, or garbage: a 404. */
  | null;

const str = (value: string | string[] | undefined) => (typeof value === "string" ? value : null);

export function parseOgQuery(query: Query): OgRequest {
  const template = str(query.template);
  if (!template || !VALID_TEMPLATES.includes(template as ShareTemplateId)) return null;

  const tone = str(query.tone);
  const toneId = tone && SHARE_TONE_IDS.includes(tone as ShareToneId) ? (tone as ShareToneId) : DEFAULT_TONE;
  const rawText = str(query.customText);
  const customText = rawText === null ? undefined : rawText.slice(0, 200);

  if (template !== "guest_share") return null;
  const podcastSlug = str(query.podcastSlug);
  const xHandle = str(query.xHandle);
  if (!podcastSlug || !xHandle) return null;
  return { template, toneId, customText, podcastSlug, xHandle };
}
