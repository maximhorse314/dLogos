import { log } from "../../log";
import type {
  SlackDeps,
  CreateChannelInput,
  CreatedChannel,
  SetChannelCanvasInput,
  CreatedCanvas,
  UpdateChannelCanvasInput,
  PostMessageInput,
  PostedMessage,
  SlackBlock,
} from "./types";

export { getSlackClient, isSlackConfigured } from "./client";
export { postWebhookMessage } from "./webhook";
export type {
  SlackDeps,
  CreateChannelInput,
  CreatedChannel,
  SetChannelCanvasInput,
  CreatedCanvas,
  UpdateChannelCanvasInput,
  PostMessageInput,
  PostedMessage,
  SlackBlock,
} from "./types";

const SLACK_NAME_MAX = 80;
// conversations.invite accepts at most 1000 user ids per call.
const INVITE_BATCH_SIZE = 1000;

/**
 * Every real, active human workspace member — excludes bots, deactivated accounts,
 * and Slackbot itself. Paginates users.list to cover workspaces of any size.
 */
export async function listWorkspaceMemberIds(deps: SlackDeps): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const res = await deps.web.users.list({ cursor, limit: 200 });
    for (const member of res.members ?? []) {
      if (!member.id || member.deleted || member.is_bot || member.id === "USLACKBOT") continue;
      ids.push(member.id);
    }
    cursor = res.response_metadata?.next_cursor || undefined;
  } while (cursor);
  return ids;
}

/** Invite users to a channel, batched to conversations.invite's 1000-per-call limit. */
async function inviteMembers(deps: SlackDeps, channelId: string, userIds: string[]): Promise<void> {
  for (let i = 0; i < userIds.length; i += INVITE_BATCH_SIZE) {
    const batch = userIds.slice(i, i + INVITE_BATCH_SIZE);
    await deps.web.conversations.invite({ channel: channelId, users: batch.join(",") });
  }
}

/**
 * Coerce an arbitrary label (e.g. "SPEAKER_NAME x PODCAST") into a legal Slack channel
 * name: lowercase; only letters/digits/hyphen/underscore; spaces & invalid chars → a
 * single hyphen; trimmed; ≤80 chars. Slack rejects anything else.
 */
export function normalizeChannelName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, SLACK_NAME_MAX);
}

/** Create a channel (+ invite users if given). `name` must already be normalized. */
export async function createChannel(
  deps: SlackDeps,
  input: CreateChannelInput
): Promise<CreatedChannel> {
  const res = await deps.web.conversations.create({
    name: input.name,
    is_private: input.isPrivate,
  });
  const channel = res.channel;
  if (!channel?.id) throw new Error("Slack conversations.create returned no channel");
  if (input.inviteUserIds?.length) {
    await inviteMembers(deps, channel.id, input.inviteUserIds);
  }
  log.info("slack channel created", { id: channel.id, name: channel.name });
  return { id: channel.id, name: channel.name ?? input.name };
}

/**
 * Attach a channel canvas (the channel's canvas tab) with markdown content. The markdown
 * is passed through verbatim — the caller builds the links list. Note: Slack errors
 * channel_canvas_already_exists if one exists; idempotency handling belongs with the job.
 */
export async function setChannelCanvas(
  deps: SlackDeps,
  input: SetChannelCanvasInput
): Promise<CreatedCanvas> {
  const res = await deps.web.conversations.canvases.create({
    channel_id: input.channelId,
    document_content: { type: "markdown", markdown: input.markdown },
    ...(input.title ? { title: input.title } : {}),
  });
  const canvasId = res.canvas_id;
  if (!canvasId) throw new Error("Slack conversations.canvases.create returned no canvas_id");
  log.info("slack channel canvas created", { channelId: input.channelId, canvasId });
  return { canvasId };
}

/**
 * Replace an existing channel canvas' whole content. `canvases.create` errors
 * channel_canvas_already_exists on a channel that already has one — this is the
 * update path for re-rendering the canvas (e.g. swapping placeholder links for
 * real ones once the rest of activation finishes).
 */
export async function updateChannelCanvas(
  deps: SlackDeps,
  input: UpdateChannelCanvasInput
): Promise<void> {
  await deps.web.canvases.edit({
    canvas_id: input.canvasId,
    changes: [{ operation: "replace", document_content: { type: "markdown", markdown: input.markdown } }],
  });
  log.info("slack channel canvas updated", { canvasId: input.canvasId });
}

/**
 * Append a channel to a Slack User Group's default channels (usergroups.update replaces
 * the whole list, so the current set has to be read first via usergroups.list). No-op if
 * the channel is already there; an unknown usergroup id is treated as having none.
 */
export async function addChannelToUsergroup(
  deps: SlackDeps,
  usergroupId: string,
  channelId: string
): Promise<void> {
  const res = await deps.web.usergroups.list({});
  const group = res.usergroups?.find((g) => g.id === usergroupId);
  const existing = group?.prefs?.channels ?? [];
  if (existing.includes(channelId)) return;
  const channels = [...existing, channelId].join(",");
  await deps.web.usergroups.update({ usergroup: usergroupId, channels });
  log.info("slack usergroup channels updated", { usergroupId, channelId });
}

/** Post a message to a channel as the bot (the path for dynamically-created channels). */
export async function postMessage(
  deps: SlackDeps,
  input: PostMessageInput
): Promise<PostedMessage> {
  const res = await deps.web.chat.postMessage({
    channel: input.channel,
    text: input.text,
    ...(input.thread_ts ? { thread_ts: input.thread_ts } : {}),
    ...(input.blocks ? { blocks: input.blocks } : {}),
  });
  if (!res.ts) throw new Error("Slack chat.postMessage returned no ts");
  log.info("slack message posted", { channel: input.channel, ts: res.ts, thread_ts: input.thread_ts });
  return { ts: res.ts };
}
