import type { ShareTarget } from "@/hooks/useShare";

/**
 * What a page's generic share sheet (`ContextShareDialog`) shares: the
 * `ShareContext` union `V3ShareModal` takes, with its copy (label, preview
 * title/description, message) and its analytics target, unchanged.
 *
 * The one change is the LINK: `V3ShareModal` builds it from
 * `window.location`, which carries whatever query string and path the visitor
 * happens to be on (app-router-finalization F12). Here it is built from the
 * page's CANONICAL URL, which the page hands the dialog.
 */
export type ShareContext =
  | { type: "podcast" }
  | { type: "nominee"; name: string; xHandle: string; field: string; voteCount: number; rank: number; imageUrl?: string }
  | { type: "topic"; text: string; topicType: "statement" | "question"; upvotes: number; submitter: string; guestContext?: string }
  | { type: "episode"; title: string; guestName: string; date: string; duration: string }
  | { type: "clip"; title: string; guestName: string; playCount: number }
  | {
      type: "claim";
      claim: string;
      agreeCount: number;
      disagreeCount: number;
      isContrarian?: boolean;
      speakerName?: string;
      podcastName?: string;
      episodeNumber?: number;
    }
  | { type: "dialogue"; title: string; replyCount: number; tags: string[] }
  | { type: "commentary"; text: string; authorName: string; upvotes: number; tags: string[] }
  | { type: "contributor"; name: string; handle: string; points: number; rank: number; badge?: string }
  | { type: "spotlight"; title: string; guestName: string; date: string; duration: string }
  | { type: "highlight"; mediaType: string; title?: string }
  | { type: "poll"; question: string; subjectName: string; roomName?: string; votesCount: number; url: string };

/**
 * The link a context shares, on the page's canonical URL (no query, no hash).
 * Same anchors as `V3ShareModal.getShareUrl`; an episode shared FROM an episode
 * page is that page itself.
 */
export function contextShareUrl(context: ShareContext, pageUrl: string): string {
  const base = pageUrl.split("#")[0].split("?")[0];
  switch (context.type) {
    case "poll":
      return context.url;
    case "nominee":
      return `${base}/guests/${encodeURIComponent(context.xHandle.replace("@", ""))}`;
    case "topic":
      return `${base}#topics`;
    case "episode":
    case "spotlight":
      return base.includes("/episodes/") ? base : `${base}#episodes`;
    case "clip":
      return `${base}#clips`;
    case "claim":
      return `${base}#featured`;
    case "dialogue":
      return `${base}#dialogues`;
    case "commentary":
      return `${base}#commentary`;
    case "contributor":
      return `${base}#community`;
    case "highlight":
      return `${base}#highlights`;
    default:
      return base;
  }
}

export function contextLabel(context: ShareContext): string {
  switch (context.type) {
    case "poll": return "Share Poll";
    case "podcast": return "Share Podcast";
    case "nominee": return `Share ${context.name}`;
    case "topic": return `Share ${context.topicType === "question" ? "Question" : "Topic"}`;
    case "episode": return "Share Episode";
    case "clip": return "Share Clip";
    case "claim": return "Share Claim";
    case "dialogue": return "Share Dialogue";
    case "commentary": return "Share Commentary";
    case "contributor": return `Share ${context.name}`;
    case "spotlight": return "Share Spotlight";
    case "highlight": return "Share Highlight";
  }
}

const clip80 = (s: string) => (s.length > 80 ? s.slice(0, 77) + "..." : s);

export function contextPreviewTitle(context: ShareContext): string {
  switch (context.type) {
    case "poll": return context.question;
    case "podcast": return "Help Shape Who Comes On This Podcast";
    case "nominee": return `Vote for ${context.name} on this Podcast`;
    case "topic": return clip80(context.text);
    case "episode": return context.title;
    case "clip": return context.title;
    case "claim": return clip80(context.claim);
    case "dialogue": return context.title;
    case "commentary": return clip80(context.text);
    case "contributor": return `${context.name} — Top Contributor`;
    case "spotlight": return context.title;
    case "highlight": return context.title || "Community Highlight";
  }
}

export function contextPreviewDescription(context: ShareContext): string {
  switch (context.type) {
    case "poll": {
      const votes = `${context.votesCount} ${context.votesCount === 1 ? "vote" : "votes"}`;
      return context.roomName ? `${context.subjectName} · ${context.roomName} · ${votes}` : `${context.subjectName} · ${votes}`;
    }
    case "podcast": return "Suggest and vote for guests on this podcast. Join the community in shaping conversations that matter.";
    case "nominee": return `#${context.rank} · ${context.field} · ${context.voteCount} votes`;
    case "topic": return `by ${context.submitter}${context.guestContext ? ` · ${context.guestContext}` : ""} · ${context.upvotes} upvotes`;
    case "episode": return `with ${context.guestName} · ${context.date} · ${context.duration}`;
    case "clip": return `${context.guestName} · ${context.playCount.toLocaleString()} plays`;
    case "claim": return `${context.agreeCount} agree · ${context.disagreeCount} disagree`;
    case "dialogue": return `${context.replyCount} replies · ${context.tags.join(", ")}`;
    case "commentary": return `by ${context.authorName} · ${context.upvotes} upvotes`;
    case "contributor": return `#${context.rank}${context.badge ? ` · ${context.badge} tier` : ""} · ${context.points.toLocaleString()} pts`;
    case "spotlight": return `with ${context.guestName} · ${context.date} · ${context.duration}`;
    case "highlight": return `${context.mediaType} highlight from the community`;
  }
}

/** The message, WITHOUT the link (the share chokepoint appends it per platform). */
export function contextShareText(context: ShareContext): string {
  switch (context.type) {
    // The question already invites an answer, so it stands alone.
    case "poll":
      return context.question;
    case "podcast":
      return "Check out this podcast on @dlogosxyz — help shape who comes on next!";
    case "nominee":
      return `I'm voting for ${context.name} (${context.xHandle}) to go on this podcast. ${context.voteCount} votes so far!`;
    case "topic":
      return context.topicType === "question"
        ? `Great question for the podcast: "${context.text}" — upvote it on @dlogosxyz!`
        : `This needs to be discussed on the pod: "${context.text}"`;
    case "episode":
      return `Just listened to "${context.title}" with ${context.guestName} — must listen.`;
    case "clip":
      return `"${context.title}" — incredible clip from this podcast.`;
    case "claim": {
      const speaker = context.speakerName?.trim();
      const podcastName = context.podcastName?.trim();
      const epNum = context.episodeNumber;
      let lead: string;
      if (speaker && podcastName && typeof epNum === "number" && Number.isFinite(epNum)) {
        lead = `Key takeaway from ${speaker} on ${podcastName} (#${epNum}):`;
      } else if (speaker && podcastName) {
        lead = `Key takeaway from ${speaker} on ${podcastName}:`;
      } else if (podcastName) {
        lead = `Key takeaway from ${podcastName}:`;
      } else {
        lead = "Key takeaway:";
      }
      return `${lead}\n\n${context.claim}\n\nAgree or disagree?`;
    }
    case "dialogue":
      return `Interesting debate: "${context.title}" — join the conversation on @dlogosxyz`;
    case "commentary":
      return `"${context.text.slice(0, 100)}${context.text.length > 100 ? "..." : ""}" — community take via @dlogosxyz`;
    case "contributor":
      return `${context.name} is a top community contributor to this podcast on @dlogosxyz!`;
    case "spotlight":
      return `Deep dive: "${context.title}" with ${context.guestName} — full analysis on @dlogosxyz`;
    case "highlight":
      return context.title
        ? `Check out "${context.title}" — community highlight via @dlogosxyz!`
        : "Check out this community highlight via @dlogosxyz!";
  }
}

/**
 * The analytics target, as `V3ShareModal` derives it (guest/podcast carry
 * `podcastId: "unknown"` + the slug — the context has no id; see tech-debt).
 */
export function contextShareTarget(context: ShareContext, podcastSlug?: string): ShareTarget {
  switch (context.type) {
    case "podcast":
      return { kind: "podcast", podcastId: "unknown", podcastSlug };
    case "nominee":
      return {
        kind: "guest",
        podcastId: "unknown",
        nomineeXHandle: context.xHandle,
        podcastSlug,
        nomineeName: context.name,
        voteCount: context.voteCount,
      };
    case "contributor":
      return { kind: "profile", profileType: "fan", xHandle: context.handle };
    case "topic":
      return { kind: "content", contentType: context.topicType === "question" ? "question" : "topic", title: context.text };
    default:
      return { kind: "content", contentType: context.type, title: contextPreviewTitle(context) };
  }
}
