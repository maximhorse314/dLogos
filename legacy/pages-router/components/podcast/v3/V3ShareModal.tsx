import React, { useState, useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Copy, Check, Share2, Link2 } from "lucide-react";
import { ShareImagePreview } from "@/components/share/ShareImagePreview";
import { useShare } from "@/hooks/useShare";
import type { ShareTarget } from "@/hooks/useShare";

import Image from "next/image";
// ─── Share Context Types ───
export type ShareContext =
  | { type: "podcast" }
  | { type: "nominee"; name: string; xHandle: string; field: string; voteCount: number; rank: number; imageUrl?: string }
  | { type: "topic"; text: string; topicType: "statement" | "question"; upvotes: number; submitter: string; guestContext?: string }
  | { type: "episode"; title: string; guestName: string; date: string; duration: string }
  | { type: "clip"; title: string; guestName: string; playCount: number }
  | { type: "claim"; claim: string; agreeCount: number; disagreeCount: number; isContrarian?: boolean; speakerName?: string; podcastName?: string; episodeNumber?: number }
  | { type: "dialogue"; title: string; replyCount: number; tags: string[] }
  | { type: "commentary"; text: string; authorName: string; upvotes: number; tags: string[] }
  | { type: "contributor"; name: string; handle: string; points: number; rank: number; badge?: string }
  | { type: "spotlight"; title: string; guestName: string; date: string; duration: string }
  | { type: "highlight"; mediaType: string; title?: string }
  | {
      type: "poll";
      question: string;
      subjectName: string;
      roomName?: string;
      votesCount: number;
      /** The poll's permalink. Unlike the other variants this is not derived
       *  from the current page: a poll is shared from a board of many. */
      url: string;
    };

// ─── Social Icons ───
const XIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const FacebookIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);

const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path fillRule="evenodd" clipRule="evenodd" d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

const TelegramIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
  </svg>
);

// ─── Helpers ───
const BASE_URL = typeof window !== "undefined" ? window.location.href.split("#")[0] : "https://dlogos.xyz";

export function getShareUrl(context: ShareContext): string {
  const base = typeof window !== "undefined" ? window.location.href.split("#")[0] : BASE_URL;
  const onEpisodePage =
    typeof window !== "undefined" && window.location.pathname.includes("/episodes/");
  switch (context.type) {
    case "poll":
      return context.url;
    case "nominee":
      return `${base}/guests/${encodeURIComponent(context.xHandle.replace("@", ""))}`;
    case "topic":
      return `${base}#topics`;
    case "episode":
    case "spotlight":
      // From an episode page the page URL IS the episode; from the podcast
      // page, anchor to its episodes section.
      return onEpisodePage ? base.split("?")[0] : `${base}#episodes`;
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

function getContextLabel(context: ShareContext): string {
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

function getPreviewTitle(context: ShareContext): string {
  switch (context.type) {
    case "poll": return context.question;
    case "podcast": return "Help Shape Who Comes On This Podcast";
    case "nominee": return `Vote for ${context.name} on this Podcast`;
    case "topic": return context.text.length > 80 ? context.text.slice(0, 77) + "..." : context.text;
    case "episode": return context.title;
    case "clip": return context.title;
    case "claim": return context.claim.length > 80 ? context.claim.slice(0, 77) + "..." : context.claim;
    case "dialogue": return context.title;
    case "commentary": return context.text.length > 80 ? context.text.slice(0, 77) + "..." : context.text;
    case "contributor": return `${context.name} — Top Contributor`;
    case "spotlight": return context.title;
    case "highlight": return context.title || "Community Highlight";
  }
}

function getPreviewDescription(context: ShareContext): string {
  switch (context.type) {
    case "poll":
      return context.roomName
        ? `${context.subjectName} · ${context.roomName} · ${context.votesCount} ${context.votesCount === 1 ? "vote" : "votes"}`
        : `${context.subjectName} · ${context.votesCount} ${context.votesCount === 1 ? "vote" : "votes"}`;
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

function getShareText(context: ShareContext): string {
  switch (context.type) {
    // The question already invites an answer, so it stands alone. The card
    // and the link carry the rest, and no exclamation mark (docs/german-copy).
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
        : `Check out this community highlight via @dlogosxyz!`;
  }
}

// ─── Share Image Preview (server-generated for podcast/guest/speaker) ───
function SharePreviewImage({
  context,
  podcastSlug,
  fallbackImageUrl,
  previewNode,
}: {
  context: ShareContext;
  podcastSlug?: string;
  fallbackImageUrl?: string;
  previewNode?: ReactNode;
}) {
  // A caller-supplied card wins: it is the real artwork, not a stand-in.
  if (previewNode) return <>{previewNode}</>;
  // Podcast share → podcast_share default image
  if (context.type === "podcast" && podcastSlug) {
    return (
      <ShareImagePreview
        podcastSlug={podcastSlug}
        xHandle=""
      />
    );
  }

  // Nominee share → guest_share default image
  if (context.type === "nominee" && podcastSlug) {
    return (
      <ShareImagePreview
        podcastSlug={podcastSlug}
        xHandle={context.xHandle ?? ""}
      />
    );
  }

  // Fallback: static image
  if (fallbackImageUrl) {
    return (
      <Image src={fallbackImageUrl} alt="" fill sizes="(min-width: 640px) 560px, 92vw" className="object-cover" />
    );
  }

  return null;
}

// Map a ShareContext to the analytics ShareTarget. ShareContext carries no
// podcastId (only a slug via prop), so guest/podcast use podcastId:"unknown" +
// podcastSlug for identity — see tech-debt to thread the real id through.
function shareTargetFromContext(context: ShareContext, podcastSlug?: string): ShareTarget {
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
      // episode | clip | claim | dialogue | commentary | spotlight | highlight
      return { kind: "content", contentType: context.type, title: getPreviewTitle(context) };
  }
}

// ─── Share Content (shared between desktop modal & mobile drawer) ───
function ShareContent({
  context,
  previewImageUrl,
  podcastSlug,
  previewNode,
  onClose,
}: {
  context: ShareContext;
  previewImageUrl?: string;
  podcastSlug?: string;
  previewNode?: ReactNode;
  onClose: () => void;
}) {
  const shareUrl = getShareUrl(context);
  const displayUrl = shareUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");

  // One share chokepoint for every ShareContext variant — covers all
  // V3ShareModal call sites at once. The mechanics + share_v1:* event both live
  // in `useShare`, so no platform button here can ever miss tracking.
  const { share, copied, canNativeShare } = useShare({
    target: shareTargetFromContext(context, podcastSlug),
    surface: "v3_share_modal",
    url: shareUrl,
    text: getShareText(context),
    title: getPreviewTitle(context),
  });

  const handleCopyLink = () => share("copy_link");
  const handleShareToX = () => share("x");
  const handleShareToFacebook = () => share("facebook");
  const handleShareToWhatsApp = () => share("whatsapp");
  const handleShareToTelegram = () => share("telegram");
  const handleNativeShare = () => share("native");

  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between px-5 pt-5 pb-4">
        <div className="flex items-center gap-2">
          <Share2 className="w-4 h-4 text-dld-violet" />
          <h2 className="text-base font-bold text-gray-900 dark:text-white">{getContextLabel(context)}</h2>
        </div>
        <button onClick={onClose} className="text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors p-1">
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* OG Preview Card */}
      <div className="px-5 pb-4">
        <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
          <div className="relative w-full aspect-[1.91/1] bg-gray-100 dark:bg-gray-900">
            <SharePreviewImage
              context={context}
              podcastSlug={podcastSlug}
              fallbackImageUrl={previewImageUrl}
              previewNode={previewNode}
            />
          </div>
          <div className="p-3 bg-gray-50 dark:bg-gray-900">
            <p className="text-sm font-medium text-gray-900 dark:text-white line-clamp-1">
              {getPreviewTitle(context)}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2">
              {getPreviewDescription(context)}
            </p>
            <p className="text-xs text-gray-400 dark:text-gray-600 mt-1 flex items-center gap-1">
              <Link2 className="w-3 h-3" />
              dlogos.xyz
            </p>
          </div>
        </div>
      </div>

      {/* Share on X */}
      <div className="px-5 pb-3">
        <button
          onClick={handleShareToX}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-white text-gray-900 rounded-xl font-medium hover:bg-gray-100 transition-colors"
        >
          <XIcon />
          Share on X
        </button>
      </div>

      {/* Copy Link */}
      <div className="px-5 pb-4">
        <div className="flex items-center gap-2 p-2 bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800">
          <div className="flex-1 px-3 py-1.5 text-sm text-gray-500 dark:text-gray-400 truncate">
            {displayUrl}
          </div>
          <button
            onClick={handleCopyLink}
            className="flex items-center gap-2 px-4 py-2 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 rounded-lg font-medium hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
          >
            {copied ? (
              <><Check className="w-4 h-4 text-green-400" />Copied</>
            ) : (
              <><Copy className="w-4 h-4" />Copy</>
            )}
          </button>
        </div>
      </div>

      {/* Other Sharing Options */}
      <div className="px-5 pb-6">
        <p className="text-xs text-gray-400 dark:text-gray-600 mb-3 text-center">Other sharing options</p>
        <div className="flex items-center justify-center gap-3">
          <button onClick={handleShareToFacebook} className="flex items-center justify-center w-11 h-11 rounded-full bg-blue-600 text-white hover:bg-blue-700 transition-colors" title="Facebook">
            <FacebookIcon />
          </button>
          <button onClick={handleShareToWhatsApp} className="flex items-center justify-center w-11 h-11 rounded-full bg-green-500 text-white hover:bg-green-600 transition-colors" title="WhatsApp">
            <WhatsAppIcon />
          </button>
          <button onClick={handleShareToTelegram} className="flex items-center justify-center w-11 h-11 rounded-full bg-sky-500 text-white hover:bg-sky-600 transition-colors" title="Telegram">
            <TelegramIcon />
          </button>
          {canNativeShare && (
            <button onClick={handleNativeShare} className="flex items-center justify-center w-11 h-11 rounded-full bg-dld-violet/20 text-dld-violet hover:bg-dld-violet/30 transition-colors" title="More options">
              <Share2 className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </>
  );
}

// ─── Main Share Modal ───
interface V3ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  context: ShareContext;
  previewImageUrl?: string;
  podcastSlug?: string;
  /** Rendered artwork, when the caller has a card of its own to show. */
  previewNode?: ReactNode;
}

export function V3ShareModal({ isOpen, onClose, context, previewImageUrl, podcastSlug, previewNode }: V3ShareModalProps) {
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") setPortalContainer(document.body);
  }, []);

  // Body scroll lock
  useEffect(() => {
    if (isOpen) {
      const scrollY = window.scrollY;
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.overflow = "";
        window.scrollTo(0, scrollY);
      };
    }
  }, [isOpen]);

  // ESC key
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen || !portalContainer) return null;

  const modalContent = (
    <div className="fixed inset-0 z-[100] flex flex-col">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/40 dark:bg-black/60" onClick={onClose} />

      {/* Desktop Modal */}
      <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          className="bg-white dark:bg-gray-900 rounded-2xl overflow-hidden shadow-2xl border border-gray-200 dark:border-gray-800 max-w-md w-full pointer-events-auto relative flex flex-col max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <ShareContent context={context} previewImageUrl={previewImageUrl} podcastSlug={podcastSlug} previewNode={previewNode} onClose={onClose} />
        </motion.div>
      </div>

      {/* Mobile Drawer */}
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-gray-900 rounded-t-2xl shadow-2xl border-t border-gray-200 dark:border-gray-800 pointer-events-auto max-h-[90vh] flex flex-col overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
        </div>
        <ShareContent context={context} previewImageUrl={previewImageUrl} previewNode={previewNode} onClose={onClose} />
      </motion.div>
    </div>
  );

  return createPortal(
    <AnimatePresence mode="wait">{isOpen && modalContent}</AnimatePresence>,
    portalContainer
  );
}

// ─── Small Share Button (reusable across sections) ───
export function ShareButton({ onClick, size = "sm" }: { onClick: () => void; size?: "sm" | "xs" }) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`inline-flex items-center gap-1 text-gray-500 hover:text-dld-violet transition-colors ${
        size === "xs" ? "text-[10px]" : "text-xs"
      }`}
      title="Share"
    >
      <Share2 className={size === "xs" ? "w-3 h-3" : "w-3.5 h-3.5"} />
      {size !== "xs" && <span>Share</span>}
    </button>
  );
}
