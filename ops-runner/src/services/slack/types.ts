import type { WebClient } from "@slack/web-api";

// Inject the bot WebClient (mirrors resend's ResendDeps { resend }). The WebClient
// rejects on ok:false, so failed calls throw for free — the surface never checks ok.
export interface SlackDeps {
  web: WebClient;
}

export interface CreateChannelInput {
  /** Must be a legal Slack channel name — run it through normalizeChannelName first. */
  name: string;
  isPrivate?: boolean;
  inviteUserIds?: string[];
}

export interface CreatedChannel {
  id: string;
  name: string;
}

export interface SetChannelCanvasInput {
  channelId: string;
  /** Slack-markdown canvas body, passed through verbatim (the caller builds the links). */
  markdown: string;
  title?: string;
}

export interface CreatedCanvas {
  canvasId: string;
}

export interface UpdateChannelCanvasInput {
  canvasId: string;
  /** Slack-markdown canvas body, passed through verbatim — replaces the whole canvas. */
  markdown: string;
}

export interface PostMessageInput {
  channel: string;
  text: string;
  /** Post as a threaded reply under an existing message (that message's `ts`). */
  thread_ts?: string;
  /** Block Kit blocks; `text` stays the notification fallback. */
  blocks?: SlackBlock[];
}

/** One Block Kit block, as `chat.postMessage` takes it. */
export type SlackBlock = { type: string; [field: string]: unknown };

export interface PostedMessage {
  ts: string;
}
