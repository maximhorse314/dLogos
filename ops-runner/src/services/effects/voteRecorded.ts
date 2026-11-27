import type { EffectPayload, VoteEffectSource } from "@/constants/effect_registry";
import { Channel } from "@/constants/slackChannels";
import { callService } from "@/lib/services/callService";
import { notifyNewVotes, type VoteNotifications } from "@/services/notifications";
import { getVoteNotices, type VoteNotice } from "@/services/votes";
import { config } from "../../config";
import { errorMessage } from "../../errorMessage";
import { log } from "../../log";
import type { JobOutcome } from "../../queue/defineBackgroundJob";
import { getSlackClient, isSlackConfigured, postMessage, type SlackBlock } from "../slack";
import { externalSendsEnabled } from "./externalSends";

/**
 * `vote.recorded`: new signatures, by id (one for a fan's vote, a catalyst claim or a campaign's
 * first vote; many for a CSV import or an admin's bulk add). Ports the two edge functions the
 * `nomination_signatures` trigger used to reach through pg_net:
 * - in-app (`notifications.notifyNewVotes`): the signer's NOMINATION_SIGNED row and the milestone
 *   fan-out. Our own rows, never gated.
 * - Slack (`nomination-signatures-slack-notifier`): one message for one vote, ONE summary for a
 *   batch. External: behind `externalSendsEnabled`.
 * A step that fails does not stop the other; the job fails with every step's reason.
 */

/** A vote notice: Block Kit blocks with `text` as the notification fallback. */
export interface VoteSlackMessage {
  text: string;
  blocks: SlackBlock[];
}

export interface VoteRecordedDeps {
  notices: (signatureIds: string[]) => Promise<VoteNotice[]>;
  notify: (notices: VoteNotice[]) => Promise<VoteNotifications>;
  postSlack: (message: VoteSlackMessage) => Promise<void>;
  slackConfigured: boolean;
  externalSends: () => Promise<boolean>;
  appBaseUrl: string;
}

const defaultDeps = (): VoteRecordedDeps => ({
  notices: async (signatureIds) => (await callService(getVoteNotices, { signatureIds })).data,
  notify: async (notices) => (await callService(notifyNewVotes, { notices })).data,
  postSlack: async (message) => {
    await postMessage(getSlackClient(), { channel: Channel.PODCAST_VOTES, ...message });
  },
  slackConfigured: isSlackConfigured(),
  externalSends: () => externalSendsEnabled(),
  appBaseUrl: config.appBaseUrl,
});

export async function runVoteRecorded(payload: EffectPayload<"vote.recorded">, deps: VoteRecordedDeps = defaultDeps()): Promise<JobOutcome> {
  const notices = await deps.notices(payload.signatureIds);
  if (notices.length === 0) {
    log.warn("effect vote.recorded: no signatures found", { asked: payload.signatureIds.length });
    return { result: { signatures: 0, skipped: "no signatures found" } };
  }
  const failures: string[] = [];
  let inApp: VoteNotifications | null = null;
  try {
    inApp = await deps.notify(notices);
  } catch (err) {
    failures.push(`in-app: ${errorMessage(err)}`);
  }

  let slack: string;
  if (!(await deps.externalSends())) {
    slack = "skipped: external sends off";
    log.info("effect vote.recorded: Slack skipped (external sends off)", { signatures: notices.length });
  } else if (!deps.slackConfigured) {
    slack = "skipped: no bot token";
    log.warn("effect vote.recorded: Slack skipped (CAMPAIGN_OPS_SLACK_BOT_TOKEN unset)");
  } else {
    try {
      await deps.postSlack(voteSlackMessage(notices, payload.source, deps.appBaseUrl));
      slack = "sent";
    } catch (err) {
      slack = "failed";
      failures.push(`slack: ${errorMessage(err)}`);
    }
  }

  const result = { signatures: notices.length, source: payload.source, inApp, slack };
  return failures.length ? { error: failures.join("; "), result } : { result };
}

const nominationUrl = (n: VoteNotice, base: string) => `${base.replace(/\/$/, "")}/podcasts/${n.podcast.slug}/guests/${n.nominee.slug}`;
const nomineeName = (n: VoteNotice) => [n.nominee.firstName ?? "", n.nominee.lastName ?? ""].join(" ").trim();
const nomineeInfo = (n: VoteNotice) => [nomineeName(n), n.nominee.xHandle ? `(${n.nominee.xHandle})` : ""].filter(Boolean).join(" ") || "Unnamed guest";
const field = (label: string, value: string) => ({ type: "mrkdwn", text: `*${label}:*\n${value}` });

/** Most nominations one batch summary lists; the rest are counted. */
const BATCH_LINES = 20;

/** The Slack message: the old notifier's for one vote, one summary for a batch. */
export function voteSlackMessage(notices: VoteNotice[], source: VoteEffectSource, base: string): VoteSlackMessage {
  return notices.length === 1 ? oneVote(notices[0], source, base) : batch(notices, source, base);
}

function oneVote(n: VoteNotice, source: VoteEffectSource, base: string): VoteSlackMessage {
  const at = n.createdAt ? new Date(n.createdAt) : new Date();
  const date = at.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "America/Los_Angeles" });
  const time = at.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", timeZone: "America/Los_Angeles" });
  const signerName = `${n.signer.firstName ?? ""} ${n.signer.lastName ?? ""}`.trim();
  const shown = n.signer.isPublic ? n.signer.displayName || signerName : "Anonymous";
  const header = n.rank === 1 ? "🎉 New Nomination Petition Started!" : "✍️ New Petition Signature";
  const blocks: SlackBlock[] = [
    { type: "header", text: { type: "plain_text", text: header, emoji: true } },
    { type: "section", fields: [field("Podcast", n.podcast.name ?? ""), field("Guest Nominee", nomineeInfo(n))] },
    { type: "section", fields: [field("Signature #", `${n.signatureNumber ?? n.rank} of ${n.pairTotal}`), field("Signed on", `${date} at ${time} PST`)] },
    { type: "section", fields: [field("Signer", shown), field("Email", n.signer.email ?? "")] },
  ];
  if (n.referrerCode && n.referrerName) blocks.push({ type: "section", fields: [field("Referred by", n.referrerName), field("Referral Code", n.referrerCode)] });
  if (n.comment) blocks.push({ type: "section", text: { type: "mrkdwn", text: `*Comment:*\n${n.comment}` } });
  blocks.push(
    { type: "section", text: { type: "mrkdwn", text: `*Nomination Page:*\n<${nominationUrl(n, base)}|View Nomination>` } },
    { type: "context", elements: [{ type: "mrkdwn", text: `Signature ID: ${n.signatureId} | Invite Code: ${n.inviteCode ?? ""} | Source: ${source}` }] },
    { type: "divider" },
  );
  return { text: header, blocks };
}

function batch(notices: VoteNotice[], source: VoteEffectSource, base: string): VoteSlackMessage {
  const pairs = new Map<string, { n: VoteNotice; added: number; total: number }>();
  for (const n of notices) {
    const key = `${n.podcastId}:${n.nomineeProfileId}`;
    const pair = pairs.get(key) ?? { n, added: 0, total: n.pairTotal };
    pair.added += 1;
    pairs.set(key, pair);
  }
  const header = `📥 ${notices.length} new votes (${source})`;
  const listed = [...pairs.values()].slice(0, BATCH_LINES);
  const lines = listed.map(({ n, added, total }) => `• *${n.podcast.name ?? ""}* · ${nomineeInfo(n)}: +${added} (${total} total) <${nominationUrl(n, base)}|View>`);
  const blocks: SlackBlock[] = [
    { type: "header", text: { type: "plain_text", text: header, emoji: true } },
    { type: "section", text: { type: "mrkdwn", text: lines.join("\n") } },
  ];
  if (pairs.size > listed.length) blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: `…and ${pairs.size - listed.length} more nominations` }] });
  blocks.push({ type: "divider" });
  return { text: header, blocks };
}
