import { logEvent } from "@/lib/errors";
import { isDemoMode } from "@/mocks/demo/flags";
import { speakerHandles } from "./writes";
import type { FeedbackAttachment, InquiryKind, PodcastSuggestion, SlackMeta, SpeakerSuggestion } from "./types";

/**
 * THE TEAM'S SLACK FEEDBACK CHANNEL: one message per stored feedback row or inquiry. Always a side
 * effect, run from the caller's `effects` inside `after()`; a Slack failure is logged and never
 * touches the fan's submission (the row is the operation). Each post resolves to true when Slack
 * took it and never throws.
 */

type Block = Record<string, unknown>;
const field = (text: string) => ({ type: "mrkdwn", text });

/** Slack mrkdwn control characters, so a visitor's text cannot ping a channel or forge a link. */
const escapeMrkdwn = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function frame(title: string, meta: SlackMeta, body: Block[]): Block[] {
  const { user } = meta;
  const ua = meta.userAgent || "unknown";
  return [
    { type: "header", text: { type: "plain_text", text: title, emoji: true } },
    user
      ? { type: "section", fields: [field(`*User:* ${escapeMrkdwn(user.name)} (${user.email || "no email"})`), field(`*User ID:* ${meta.profileId || "unknown"}`)] }
      : { type: "section", text: field("*User:* Anonymous visitor") },
    ...body,
    { type: "divider" },
    { type: "section", fields: [field(`*Page:*\n${meta.pageUrl || "unknown"}`), field(`*IP:*\n${meta.ip.split(",")[0]}`)] },
    { type: "section", text: field(`*User Agent:*\n\`${ua.substring(0, 100)}${ua.length > 100 ? "..." : ""}\``) },
  ];
}

const who = (meta: SlackMeta) => (meta.user ? `from ${meta.user.name} (${meta.user.email || "no email"})` : "from anonymous user");

async function post(blocks: Block[], fallbackText: string): Promise<boolean> {
  // Demo mode never reaches the team's real channel (demo-mode playbook, external boundaries).
  if (isDemoMode()) return false;
  const webhook = process.env.SLACK_FEEDBACK_WEBHOOK || process.env.NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK;
  if (!webhook) {
    logEvent("warn", "[feedback] Slack webhook URL is not configured");
    return false;
  }
  try {
    const rich = await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ blocks }) });
    if (rich.ok) return true;
    logEvent("error", "[feedback] Slack rejected the formatted message", { status: rich.status });
    const plain = await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: fallbackText }) });
    if (!plain.ok) logEvent("error", "[feedback] Slack rejected the plain message", { status: plain.status });
    return plain.ok;
  } catch (error) {
    logEvent("error", "[feedback] Slack post failed", { error: String(error) });
    return false;
  }
}

/**
 * A plain-text message to the feedback channel, for a side effect that is not a feedback row (the
 * episodes' comment-report ping). The one door to that webhook: demo mode never posts.
 */
export async function postToFeedbackChannel(text: string): Promise<boolean> {
  return post([{ type: "section", text: field(escapeMrkdwn(text).slice(0, 2900)) }], text.slice(0, 2900));
}

const INQUIRY_TITLE: Record<InquiryKind, string> = {
  sponsor_brief: "📣 Sponsor brief",
  podcast_claim: "🎙️ Podcast claim inquiry",
  podcast_suggestion: "🎙️ Podcast Suggestion",
  speaker_suggestion: "🎤 Speaker Request",
};

/** A marketing page's inquiry (a sponsor brief, a podcast claim), posted under its own heading. */
export async function postInquiry(kind: InquiryKind, comment: string, meta: SlackMeta): Promise<boolean> {
  const text = escapeMrkdwn(comment).slice(0, 2900);
  return post(frame(INQUIRY_TITLE[kind], meta, [{ type: "section", text: field(text) }]), `${INQUIRY_TITLE[kind]}: ${text} - ${who(meta)}`);
}

const RATING_EMOJI: Record<number, string> = { 1: "😡", 2: "🙁", 3: "😐", 4: "🙂", 5: "😊" };

function attachmentBlocks(attachments: FeedbackAttachment[]): Block[] {
  const images = attachments.filter((a) => a.mime.startsWith("image/"));
  const others = attachments.filter((a) => !a.mime.startsWith("image/"));
  return [
    ...images.map((a, i) => ({ type: "image", image_url: a.url, alt_text: `Attachment ${i + 1}` })),
    ...(others.length
      ? [{ type: "section", text: field(`*Other attachments (${others.length}):*\n${others.map((a, i) => `<${a.url}|File ${i + 1}>`).join("\n")}`) }]
      : []),
  ];
}

/** The site's Feedback dialog: a rating, a comment and any attachments, posted as "New Feedback Received". */
export async function postFeedback(rating: number, comment: string, meta: SlackMeta, attachments: FeedbackAttachment[] = []): Promise<boolean> {
  const emoji = RATING_EMOJI[rating] ?? "⭐";
  const text = escapeMrkdwn(comment).slice(0, 2900);
  return post(
    frame(`${emoji} New Feedback Received`, meta, [
      { type: "section", fields: [field(`*Rating:*\n${rating}/5 ${emoji}`), field(`*Time:*\n${new Date().toLocaleString()}`)] },
      { type: "section", text: field(`*Comment:*\n${text || "No comment provided"}`) },
      ...attachmentBlocks(attachments),
    ]),
    `New Feedback (${rating}/5 ${emoji}): "${text || "No comment"}" - ${who(meta)} - ${meta.pageUrl}`,
  );
}

/** "Suggest a podcast". */
export async function postPodcastSuggestion(input: PodcastSuggestion, meta: SlackMeta): Promise<boolean> {
  const name = escapeMrkdwn(input.podcastName);
  const url = input.podcastUrl ? escapeMrkdwn(input.podcastUrl) : "";
  const reason = escapeMrkdwn(input.reason || "No reason provided");
  return post(
    frame(INQUIRY_TITLE.podcast_suggestion, meta, [
      { type: "section", fields: [field(`*Podcast Name:*\n${name}`), field(`*Time:*\n${new Date().toLocaleString()}`)] },
      ...(url ? [{ type: "section", text: field(`*Podcast URL:*\n${url}`) }] : []),
      { type: "section", text: field(`*Reason:*\n${reason}`) },
    ]),
    `${INQUIRY_TITLE.podcast_suggestion}: "${name}" ${url ? `(${url})` : ""} - ${who(meta)} - Reason: ${reason}`,
  );
}

/** "Add a speaker". */
export async function postSpeakerSuggestion(input: SpeakerSuggestion, meta: SlackMeta): Promise<boolean> {
  const name = escapeMrkdwn(input.speakerName);
  const handles = escapeMrkdwn(speakerHandles(input));
  const reason = escapeMrkdwn(input.reason || "No reason provided");
  return post(
    frame(INQUIRY_TITLE.speaker_suggestion, meta, [
      { type: "section", fields: [field(`*Speaker Name:*\n${name}`), field(`*Time:*\n${new Date().toLocaleString()}`)] },
      { type: "section", text: field(`*Social Handles:*\n${handles}`) },
      { type: "section", text: field(`*Reason:*\n${reason}`) },
    ]),
    `${INQUIRY_TITLE.speaker_suggestion}: "${name}" [${handles}] - ${who(meta)} - Reason: ${reason}`,
  );
}
