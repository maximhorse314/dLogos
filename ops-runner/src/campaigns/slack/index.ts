import {
  createChannel,
  setChannelCanvas,
  updateChannelCanvas,
  postMessage,
  normalizeChannelName,
  addChannelToUsergroup,
} from "../../services/slack";
import type { SlackDeps, CreatedChannel, CreatedCanvas } from "../../services/slack";
import { log } from "../../log";
import { substitutePlaceholders } from "../substitutePlaceholders";
import type { CampaignVars } from "../types";
import { CANVAS_TEMPLATE } from "./template";

export {
  postCampaignPageUrls,
  postCampaignSeedingReport,
  postSeedingChannelNotification,
  formatSeedingStatusLines,
  formatSeedingDetail,
} from "./seedingReport";
export type { SeedingPageUrls, SeedingChannelNotificationInput } from "./seedingReport";
export { SEEDING_MENTION_USER_IDS } from "./ids";

/** Shown for any link not resolved yet — swapped for the real URL once it's ready. */
export const CANVAS_LINK_PENDING = "_pending…_";

/** A link's url is omitted/undefined while its integration is still building. */
export type CampaignCanvasLinks = Record<string, string | undefined>;

export interface BuildSlackCampaignChannelOptions {
  inviteUserIds?: string[];
  /** "- [Label](url)" lines under the canvas' Links section; missing url renders a placeholder. */
  links?: CampaignCanvasLinks;
  /** Slack User Group (subteam) id — the new channel is appended to its default channels. */
  usergroupId?: string;
}

export interface BuiltSlackCampaignChannel {
  channel: CreatedChannel;
  canvas: CreatedCanvas;
}

/** Every known link label always renders a line — pending ones show a placeholder
 *  instead of being dropped, so the canvas reflects activation progress at any point.
 *  A resolved url renders as a real markdown link `[Label](url)` (Slack canvases are
 *  document_content.type:"markdown", not chat mrkdwn, so this is what makes it
 *  clickable — a bare "Label: https://..." string renders as inert plain text). */
export function buildCampaignCanvasMarkdown(vars: CampaignVars, links?: CampaignCanvasLinks): string {
  const body = substitutePlaceholders(CANVAS_TEMPLATE, vars);
  const linkLines = Object.entries(links ?? {}).map(
    ([label, url]) => (url ? `- [${label}](${url})` : `- ${label}: ${CANVAS_LINK_PENDING}`)
  );
  return linkLines.length ? `${body}${linkLines.join("\n")}\n` : body;
}

/**
 * Create the campaign's Slack channel, invite the team roster, attach the canvas, and
 * post a welcome message. Mirrors buildLinearCampaignFromTemplate's shape (one entry
 * point per integration, all reading the same CampaignVars).
 */
export async function buildSlackCampaignChannel(
  deps: SlackDeps,
  vars: CampaignVars,
  opts: BuildSlackCampaignChannelOptions = {}
): Promise<BuiltSlackCampaignChannel> {
  const channelName = normalizeChannelName(vars.campaignName);

  const channel = await createChannel(deps, {
    name: channelName,
    inviteUserIds: opts.inviteUserIds,
  });

  if (opts.usergroupId) {
    await addChannelToUsergroup(deps, opts.usergroupId, channel.id);
  }

  const canvas = await setChannelCanvas(deps, {
    channelId: channel.id,
    markdown: buildCampaignCanvasMarkdown(vars, opts.links),
    title: channelName,
  });

  await postMessage(deps, {
    channel: channel.id,
    text: `Campaign channel is live for ${vars.campaignName} — see the canvas tab for details and links.`,
  });

  log.info("slack campaign channel built", { channelId: channel.id, channelName });

  return { channel, canvas };
}

/** Re-render the canvas once more links have resolved (e.g. swap pending placeholders
 *  for the real Linear/Drive/PostHog URLs after the rest of activation finishes). */
export async function updateCampaignChannelCanvas(
  deps: SlackDeps,
  canvasId: string,
  vars: CampaignVars,
  links: CampaignCanvasLinks
): Promise<void> {
  await updateChannelCanvas(deps, { canvasId, markdown: buildCampaignCanvasMarkdown(vars, links) });
}
