import { parseShareToken, SHARE_PAGES } from "@/lib/share-templates/registry";
import type { ToneType, VoteResult, TopicAction, TopicKind, EpisodeResult, ContributorResult, HighlightResult } from "./shareTypes";
import type { Podcast } from "@/interfaces/podcast";

/** Flat shape data for share message generation */
interface ShareShapeData {
  topicText: string;
  topicType: TopicKind;
  topicAction: TopicAction;
  upvotes: number;
  speakerXHandle?: string | null;
}

export interface ShareMessageOptions {
  tone: ToneType;
  podcast: Podcast;
  voteResult?: VoteResult | null;
  shapeResult?: ShareShapeData | null;
  episodeResult?: EpisodeResult | null;
  contributorResult?: ContributorResult | null;
  highlightResult?: HighlightResult | null;
  includeVoterCount: boolean;
  includeTopic: boolean;
  includeQuestion: boolean;
  includePledge?: boolean;
  pledgeAmountCents?: number;
  pledgeOrganizationName?: string;
  sharePodcast?: boolean;
  shareUrl?: string;
  /** The voter's own reason/comment from the vote step. */
  comment?: string | null;
  /** Whether to fold `comment` into the message. Defaults to true whenever a comment is present. */
  includeWhyItMatters?: boolean;
}

/**
 * @param nomineeIdentifier Profile slug (preferred) or legacy x_handle — the
 *   guest-page route resolves either via `resolveNomineeIdentifier` server-side.
 * @param origin The site origin to build on. The App Router passes the
 *   canonical `SITE_URL`; omitted, it is the current window origin.
 */
export function getShareUrl(podcast: Podcast, nomineeIdentifier?: string, templateParam?: string, refCode?: string, origin?: string): string {
  const base = origin ?? (typeof window !== "undefined" ? window.location.origin : "https://dlogos.xyz");
  const path = nomineeIdentifier
    ? `${base}/podcasts/${podcast.slug}/guests/${nomineeIdentifier.replace(/^@/, "").toLowerCase()}`
    : `${base}/podcasts/${podcast.slug}`;
  const params = new URLSearchParams();
  // Only what the page reads: a podcast page reads no ?t=, and a nomination's default (or an
  // unregistered code) is what a bare link unfurls to anyway (lib/share-templates/registry.ts).
  const token = nomineeIdentifier ? parseShareToken("nomination", templateParam) : null;
  const isDefault = token?.kind === "image" && token.image === SHARE_PAGES.nomination.defaultImage && token.theme === "light";
  if (token && !isDefault) params.set("t", templateParam!);
  // The sharer's own invite code — attributes signups back to them when a
  // referred visitor votes (the signatures endpoint reads ?ref=).
  if (refCode) params.set("ref", refCode);
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * The display form of a podcast's name for share copy: the name alone, or
 * "name (@handle)" when the primary host (podcast.hosts[0]) has an X handle.
 * Single source for this pattern — every share-message builder imports this
 * instead of re-deriving it.
 */
export function getPodcastShareTag(podcast: Pick<Podcast, "name" | "hosts">): string {
  const podcastName = podcast.name || "this podcast";
  const handle = podcast.hosts?.[0]?.x_handle?.replace(/^@/, "");
  const hostHandle = handle ? `@${handle}` : null;
  return hostHandle ? `${podcastName} (${hostHandle})` : podcastName;
}

/**
 * Format a nominee display name: prefer @x_handle, fall back to first_name.
 */
function getNomineeDisplay(voteResult: VoteResult): string {
  if (voteResult.nominee.x_handle) {
    return `@${voteResult.nominee.x_handle.replace(/^@/, "")}`;
  }
  return voteResult.nominee.first_name || "this guest";
}

/**
 * Build an optional voter-count snippet.
 */
function buildVoterSnippet(voteResult: VoteResult | null | undefined, include: boolean): string {
  if (!include || !voteResult || !voteResult.votesCount) return "";
  const count = voteResult.votesCount;
  return `\n\n${count} ${count === 1 ? "person has" : "people have"} voted so far.`;
}

/**
 * Build an optional topic snippet from shapeResult when the topic is a statement.
 */
function buildTopicSnippet(shapeResult: ShareShapeData | null | undefined, include: boolean): string {
  if (!include || !shapeResult || shapeResult.topicType !== "statement") return "";
  return `\n\n\u{1F4CC} Topic: "${shapeResult.topicText}"`;
}

/**
 * Build an optional question snippet from shapeResult when the topic is a question.
 */
function buildQuestionSnippet(shapeResult: ShareShapeData | null | undefined, include: boolean): string {
  if (!include || !shapeResult || shapeResult.topicType !== "question") return "";
  return `\n\n\u{2753} "${shapeResult.topicText}"`;
}

/**
 * Build the voter's own comment as a trailing clause spliced into the
 * opening line (e.g. "...to appear on X — {comment}!") instead of a
 * separate paragraph, so it reads as part of the same sentence — blended
 * into whatever tone is selected — rather than a bolted-on quote.
 */
function buildCommentClause(comment: string | null | undefined, include: boolean): string {
  const trimmed = comment?.trim().replace(/[.!?]+$/, "");
  if (!include || !trimmed) return "";
  return ` — ${trimmed}`;
}

/**
 * Build an optional pledge snippet. When a beneficiary organization is named,
 * surface it in the message so the reader knows where the capital is directed.
 */
function buildPledgeSnippet(
  include: boolean,
  amountCents?: number,
  organizationName?: string
): string {
  if (!include || !amountCents) return "";
  const dollars = `$${(amountCents / 100).toLocaleString()}`;
  const org = organizationName?.trim();
  return org
    ? `\n\nI backed this conversation with a ${dollars} pledge to ${org}.`
    : `\n\nI backed this conversation with a ${dollars} pledge.`;
}

/** Single-source footer appended to every generated share message. */
export const POWERED_BY_FOOTER = "Powered by @dlogosxyz";

/** Append the footer on a fresh paragraph. */
export function withFooter(body: string): string {
  return `${body}\n\n${POWERED_BY_FOOTER}`;
}

/**
 * Generate a share message tailored to the selected tone.
 *
 * Each tone produces a distinct voice while incorporating the same optional
 * data points (voter count, topic, question). All branches finish with the
 * shared `Powered by @dlogosxyz` footer so attribution is consistent across
 * every share surface — universal share, post-vote rally, KOL/fan profile,
 * etc.
 */
export function generateShareMessage(options: ShareMessageOptions): string {
  const { tone, podcast, voteResult, shapeResult, episodeResult, contributorResult, highlightResult, includeVoterCount, includeTopic, includeQuestion, includePledge, pledgeAmountCents, pledgeOrganizationName, sharePodcast, shareUrl, comment, includeWhyItMatters } = options;

  const podcastTag = getPodcastShareTag(podcast);

  // Determine nominee display
  const nomineeDisplay = voteResult ? getNomineeDisplay(voteResult) : null;

  // Build optional content snippets
  const voterSnippet = buildVoterSnippet(voteResult, includeVoterCount);
  const topicSnippet = buildTopicSnippet(shapeResult, includeTopic);
  const questionSnippet = buildQuestionSnippet(shapeResult, includeQuestion);
  const pledgeSnippet = buildPledgeSnippet(includePledge ?? false, pledgeAmountCents, pledgeOrganizationName);
  const contentSnippet = topicSnippet + questionSnippet + voterSnippet + pledgeSnippet;

  // Build the body once per branch, then suffix the shared footer at the end.
  let body: string;

  // Episode-only messages
  if (episodeResult && !voteResult && !shapeResult) {
    const t = episodeResult.title.length > 60
      ? `${episodeResult.title.slice(0, 57)}...`
      : episodeResult.title;
    switch (tone) {
      case "casual":
        body = `ok just finished "${t}" with ${episodeResult.guestName} on ${podcastTag}. don't sleep on this`;
        break;
      case "hype":
        body = `🔥 "${t}" with ${episodeResult.guestName} on ${podcastTag} — ESSENTIAL listening 🎙️`;
        break;
      case "thoughtful":
        body = `"${t}" — what ${episodeResult.guestName} said on ${podcastTag} keeps coming back to me.`;
        break;
      default:
        body = `Just listened to "${t}" with ${episodeResult.guestName} on ${podcastTag}. Don't sleep on this one.`;
    }
    return withFooter(body);
  }

  // Contributor-only messages
  if (contributorResult && !voteResult && !shapeResult) {
    switch (tone) {
      case "casual":
        body = `shoutout to ${contributorResult.name} for being one of the top fans of ${podcastTag}. #${contributorResult.rank}`;
        break;
      case "hype":
        body = `🚨 TOP FAN ALERT 🚨 ${contributorResult.name} is #${contributorResult.rank} on the ${podcastTag} leaderboard. RESPECT.`;
        break;
      case "thoughtful":
        body = `Real community is built by people like ${contributorResult.name} — #${contributorResult.rank} contributor on ${podcastTag}.`;
        break;
      default:
        body = `${contributorResult.name} is #${contributorResult.rank} on the ${podcastTag} fan leaderboard. This is what real engagement looks like.`;
    }
    return withFooter(body);
  }

  // Highlight-only messages
  if (highlightResult && !voteResult && !shapeResult) {
    const label = highlightResult.title
      ? `"${highlightResult.title}"`
      : `this ${highlightResult.mediaType} highlight`;
    switch (tone) {
      case "casual":
        body = `this ${highlightResult.mediaType} from the ${podcastTag} community is everything`;
        break;
      case "hype":
        body = `🔥 ${podcastTag} community content is UNREAL — check out ${label}!`;
        break;
      case "thoughtful":
        body = `This is what happens when a community actually cares — ${label} from ${podcastTag}.`;
        break;
      default:
        body = `Check out ${label} from the ${podcastTag} community.`;
    }
    return withFooter(body);
  }

  // Shape-only messages (no nominee)
  if (!nomineeDisplay && shapeResult) {
    const actionVerb = shapeResult.topicAction === "submitted" ? "suggested" : "upvoted";
    const itemLabel = shapeResult.topicType === "question" ? "a question" : "a topic";

    switch (tone) {
      case "casual":
        body = `Just ${actionVerb} ${itemLabel} for ${podcastTag}!${contentSnippet}\n\nHelp shape the conversation!`;
        break;
      case "hype":
        body = `\u{1F525} THIS CONVERSATION NEEDS YOUR INPUT \u{1F525}\n\nI ${actionVerb} ${itemLabel} for ${podcastTag}!${contentSnippet}\n\nAdd yours NOW! \u{1F680}`;
        break;
      case "thoughtful":
        body = `The best conversations are shaped by the audience. I just ${actionVerb} ${itemLabel} for ${podcastTag}.${contentSnippet}\n\nWhat would you want discussed?`;
        break;
      default:
        body = `I ${actionVerb} ${itemLabel} for ${podcastTag}.${contentSnippet}`;
    }
    return withFooter(body);
  }

  // Podcast-only share (no nominee, shape, episode, contributor, or highlight)
  if (sharePodcast && !nomineeDisplay && !shapeResult && !episodeResult && !contributorResult && !highlightResult) {
    const baseLine = `Check out who fans want to see on "${podcastTag}" on dLogos!`;
    body = shareUrl ? `${baseLine}\n${shareUrl}` : baseLine;
    return withFooter(body);
  }

  // Vote-based messages (with nominee)
  const speakerLine = nomineeDisplay ? `${nomineeDisplay} and ${podcastTag}` : podcastTag;

  // BLD-2138: switch verbs when the user just boosted.
  const boosted = !!voteResult?.boostedAmountCents && voteResult.boostedAmountCents > 0;
  /**
   * S5: the same treatment for a pledge.
   *
   * PLEDGED WINS WHEN BOTH ARE SET. The two are not exclusive and a fan can do both, but the
   * verb is one phrase and "voted and boosted and pledged" is not copy anyone would write.
   * Pledging is the larger commitment, so it is the one the sentence names.
   *
   * The AMOUNT is deliberately not in the verb. `generateShareMessage` already accepts the
   * pledge trio for a caller that wants the snippet; a verb that quoted a figure would put a
   * money amount in every tone whether the caller asked for it or not.
   */
  const pledged = !!voteResult?.pledgedAmountCents && voteResult.pledgedAmountCents > 0;
  const verb = pledged ? "voted and pledged" : boosted ? "voted and boosted" : "voted";
  const votedVerb = verb;
  const justVotedVerb = verb;
  // The tone branches below fork on whether there is anything extra to say at all.
  const didMore = boosted || pledged;
  // Spliced into the opening line's own punctuation (see buildCommentClause)
  // so the voter's reason reads as part of that sentence in every tone.
  const commentClause = buildCommentClause(comment, includeWhyItMatters ?? true);

  switch (tone) {
    case "casual":
      body = didMore
        ? `Just ${justVotedVerb} for ${nomineeDisplay || "a guest"} to appear on ${podcastTag}${commentClause}!${contentSnippet}\n\nJoin me in making this happen!`
        : `Just voted for ${nomineeDisplay || "a guest"} to appear on ${podcastTag}${commentClause}!${contentSnippet}\n\nJoin me in making this happen!`;
      break;
    case "hype":
      body = didMore
        ? `\u{1F525} THIS NEEDS TO HAPPEN \u{1F525}\n\n${nomineeDisplay || "This guest"} on ${podcastTag} would be LEGENDARY${commentClause}!${contentSnippet}\n\nI ${justVotedVerb} ⚡ — who's with me? \u{1F680}`
        : `\u{1F525} THIS NEEDS TO HAPPEN \u{1F525}\n\n${nomineeDisplay || "This guest"} on ${podcastTag} would be LEGENDARY${commentClause}!${contentSnippet}\n\nWho's with me? Vote NOW! \u{1F680}`;
      break;
    case "thoughtful":
      body = didMore
        ? `Imagine the conversation between ${speakerLine}. The insights would be incredible${commentClause}.${contentSnippet}\n\nI ${votedVerb} to make it happen. Will you join me?`
        : `Imagine the conversation between ${speakerLine}. The insights would be incredible${commentClause}.${contentSnippet}\n\nI voted to make it happen. Will you join me?`;
      break;
    default:
      body = `I ${votedVerb} for ${nomineeDisplay || "a guest"} on ${podcastTag}${commentClause}.${contentSnippet}`;
  }
  return withFooter(body);
}
