// Posts the AI-seeding leg's results to the campaign channel: a page-URLs message,
// then a brief status-summary message, then a thread reply under it with the full
// per-section breakdown. Slack's Web API has no batch/multi-message endpoint, so
// these are 3 sequential chat.postMessage calls, not one request. Two more messages
// mirror the same summary + breakdown into a shared team #seeding channel (see
// postSeedingChannelNotification) — same reason they can't be folded into the calls
// above: Slack has no way to address more than one channel in a single postMessage.

import { postMessage } from "../../services/slack";
import type { SlackDeps, PostedMessage } from "../../services/slack";
import type { CampaignVars } from "../types";
import { isSectionSeeded, type CampaignSeedingReport, type SeedPageResult } from "../seeding/runCampaignSeeding";

const PAGE_LABEL: Record<SeedPageResult["page"], string> = {
  podcast: "Podcast",
  nomination: "Nomination",
  speaker: "Guest",
};

/** Podcast, Nomination, Guest — the order every seeding message renders in. */
const PAGE_ORDER: SeedPageResult["page"][] = ["podcast", "nomination", "speaker"];

/**
 * The real dLogos page behind each status line, keyed by the REPORT's page id —
 * not by the display label, since the speaker page is `speaker` in the report and
 * "Guest" on screen. A missing entry renders the bare label (see statusLine).
 */
export type SeedingPageUrls = Partial<Record<SeedPageResult["page"], string | undefined>>;

// Slack chat messages use mrkdwn (`<url|label>`), NOT the canvas' markdown
// (`[label](url)`) — the canvas is document_content.type:"markdown"; a chat
// message is not, and a markdown-style link there renders as inert plain text.
function mrkdwnLink(label: string, url: string | undefined): string {
  return url ? `<${url}|${label}>` : `${label}: _pending…_`;
}

/** Report pages in PAGE_ORDER, skipping any the report doesn't carry. */
function orderedPages(report: CampaignSeedingReport): SeedPageResult[] {
  return PAGE_ORDER.map((p) => report.pages.find((r) => r.page === p)).filter((p): p is SeedPageResult => !!p);
}

/** The three page URLs off the hydrated campaign vars, in the shape statusLine wants. */
function pageUrlsOf(vars: CampaignVars): SeedingPageUrls {
  return { podcast: vars.podcastPageUrl, nomination: vars.nominationPageUrl, speaker: vars.guestPageUrl };
}

export async function postCampaignPageUrls(deps: SlackDeps, channelId: string, vars: CampaignVars): Promise<PostedMessage> {
  const lines = [
    mrkdwnLink("Podcast", vars.podcastPageUrl),
    mrkdwnLink("Nomination", vars.nominationPageUrl),
    mrkdwnLink("Guest", vars.guestPageUrl),
  ];
  return postMessage(deps, { channel: channelId, text: `*Pages*\n${lines.join("\n")}` });
}

/** "🟢 Podcast (7/7)" or "🔴 Nomination (4/5)" — green only when every tracked
 *  section has data. Given a url for that page the label becomes a link; without
 *  one it stays plain text, which is what keeps the canvas caller unchanged. */
function statusLine(page: SeedPageResult, pageUrls?: SeedingPageUrls): string {
  const total = page.sections.length;
  const done = page.sections.filter(isSectionSeeded).length;
  const dot = done === total ? "🟢" : "🔴";
  const label = PAGE_LABEL[page.page];
  const url = pageUrls?.[page.page];
  return `${dot} ${url ? mrkdwnLink(label, url) : label} (${done}/${total})`;
}

/**
 * Podcast/Nomination/Guest status lines, one per line — shared by the Slack status
 * messages and the campaign canvas's "Seeding Status" line (replaces the stale
 * Airtable "Seeding Readiness" formula value once real results are in).
 *
 * `pageUrls` is OPTIONAL and must stay that way: the CANVAS caller passes nothing,
 * because a canvas is document_content markdown and would render the mrkdwn link
 * these produce as inert text. Chat callers pass the map and get clickable page
 * names; the canvas gets byte-identical output to before the map existed.
 */
export function formatSeedingStatusLines(report: CampaignSeedingReport, pageUrls?: SeedingPageUrls): string {
  if (report.disabled) return "⚠️ seeding skipped (admin management disabled in this environment)";
  return orderedPages(report).map((p) => statusLine(p, pageUrls)).join("\n");
}

/** Only sections this run actually touched (freshly seeded or failed) — sections
 *  that already had data are omitted, matching "share details on missing or failed
 *  sections" (already-seeded ones were neither missing nor failed). */
function detailBlock(page: SeedPageResult): string | null {
  const touched = page.sections.filter((s) => s.status !== "already_seeded");
  if (touched.length === 0) return null;
  const lines = touched.map((s) => {
    if (s.status === "seeded") return `✅ ${s.sectionId}`;
    // Distinct from both ✅ and ❌: the generation ran fine but returned nothing,
    // so the section is still empty on the page and someone has to decide whether
    // that's acceptable. Silently rendering this as ✅ is what made a nomination
    // report "5 seeded" while its page was blank.
    if (s.status === "no_content") return `⚠️ ${s.sectionId}: generated nothing — section still empty`;
    return `❌ ${s.sectionId}: ${s.error ?? "unknown error"}`;
  });
  return `*${PAGE_LABEL[page.page]}*\n${lines.join("\n")}`;
}

/**
 * The per-section breakdown posted as a thread reply under a status message, or
 * null when there is nothing to say (every section already had data, or seeding
 * never ran). ONE source for both the campaign channel and the shared seeding
 * channel so the two can't drift — and for a vote-and-seed run the shared
 * channel's copy is the only place this detail exists at all, since that mode
 * creates no campaign channel.
 */
export function formatSeedingDetail(report: CampaignSeedingReport): string | null {
  if (report.disabled) return null;
  const details = orderedPages(report).map(detailBlock).filter((b): b is string => !!b);
  return details.length ? details.join("\n\n") : null;
}

/**
 * Shared by every seeding notification destination — the dedicated campaign channel
 * (#page-seeding today; the Simple-tier channel once promotion exists, for a section
 * re-seeded after the campaign is already live in prod), and the cross-campaign shared
 * channel. `header` is the ONE thing that actually differs between destinations (a
 * shared channel needs to name + link the campaign; a campaign's own channel already
 * has that context implicitly) — everything else (status line + optional thread detail)
 * is byte-identical, so it lives here once rather than being copy-pasted per caller.
 */
async function postSeedingStatusAndDetail(
  deps: SlackDeps,
  channelId: string,
  header: string,
  vars: CampaignVars,
  report: CampaignSeedingReport,
): Promise<{ status: PostedMessage; detail: PostedMessage | null }> {
  const status = await postMessage(deps, {
    channel: channelId,
    text: `${header}\n${formatSeedingStatusLines(report, pageUrlsOf(vars))}`,
  });

  const detailText = formatSeedingDetail(report);
  if (!detailText) return { status, detail: null };

  const detail = await postMessage(deps, { channel: channelId, text: detailText, thread_ts: status.ts });
  return { status, detail };
}

/**
 * Posts to a campaign's OWN dedicated Slack channel — used both at Lite-seeding time
 * (via #page-seeding today, since Lite has no dedicated channel of its own) and, once
 * promotion exists, for re-seeding a section after the campaign is already live in prod,
 * where `channelId` is the Simple-tier channel instead. Same shape either way; only the
 * channel id differs.
 */
export async function postCampaignSeedingReport(
  deps: SlackDeps,
  channelId: string,
  vars: CampaignVars,
  report: CampaignSeedingReport,
): Promise<{ status: PostedMessage; detail: PostedMessage | null }> {
  return postSeedingStatusAndDetail(deps, channelId, "*Seeding*", vars, report);
}

export interface SeedingChannelNotificationInput {
  /** The shared channel's ID (config.slackSeedingChannelId) — never its name. */
  channelId: string;
  vars: CampaignVars;
  report: CampaignSeedingReport;
  /**
   * Link back to the campaign's own Slack channel. OPTIONAL: a vote-and-seed run
   * creates no campaign channel, so there is nothing to link to and the segment is
   * omitted rather than rendering a dead placeholder.
   */
  campaignChannelUrl?: string;
  /** Slack user ids to @-mention (see ./ids.ts). Resolved by the caller and passed
   *  in so this module stays env-free and testable. Empty/omitted mentions nobody. */
  mentionUserIds?: string[];
}

/**
 * Mirrors the seeding status into a shared team channel (#page-seeding), so it's
 * visible without joining every individual campaign channel. Unlike the in-channel
 * report, this one names the campaign and links back to its channel — the reader
 * has no other context for which campaign this is about — and @-mentions whoever
 * triages seeding.
 *
 * Posts the SAME thread reply the campaign channel gets. That is the point of it:
 * the main message says a page is 0/5, the thread says why. Before this existed the
 * shared channel showed two real campaigns at "Nomination (0/5)" for days while the
 * reason (a prompt template referencing a variable that is no longer hydrated) sat
 * only in the per-campaign channels.
 *
 * Takes an options object rather than positional args: campaignChannelUrl is now
 * optional and mentionUserIds joins it, and a run of bare positional values is
 * exactly how the wrong one ends up set.
 */
export async function postSeedingChannelNotification(
  deps: SlackDeps,
  input: SeedingChannelNotificationInput,
): Promise<{ status: PostedMessage; detail: PostedMessage | null }> {
  const { channelId, vars, report, campaignChannelUrl, mentionUserIds } = input;

  const mentions = (mentionUserIds ?? []).filter(Boolean).map((id) => `<@${id}>`).join(" ");
  // Campaign name FIRST, mention last: this channel is a stack of these
  // notifications, and the name is what a reader scans for.
  let header = `*${vars.campaignName}*`;
  if (campaignChannelUrl) header += ` — ${mrkdwnLink("campaign channel", campaignChannelUrl)}`;
  if (mentions) header += ` · cc ${mentions}`;

  return postSeedingStatusAndDetail(deps, channelId, header, vars, report);
}
