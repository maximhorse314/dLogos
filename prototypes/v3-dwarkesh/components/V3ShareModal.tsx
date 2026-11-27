"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Copy, Check, Share2, Link2 } from "lucide-react";

// ─── Share Context Types ───
export type ShareContext =
  | { type: "podcast" }
  | { type: "nominee"; name: string; xHandle: string; field: string; voteCount: number; rank: number }
  | { type: "topic"; text: string; topicType: "statement" | "question"; upvotes: number; submitter: string; guestContext?: string }
  | { type: "episode"; title: string; guestName: string; date: string; duration: string }
  | { type: "clip"; title: string; guestName: string; playCount: number }
  | { type: "claim"; claim: string; agreeCount: number; disagreeCount: number; isContrarian?: boolean }
  | { type: "dialogue"; title: string; replyCount: number; tags: string[] }
  | { type: "commentary"; text: string; authorName: string; upvotes: number; tags: string[] }
  | { type: "contributor"; name: string; handle: string; points: number; rank: number; badge?: string }
  | { type: "spotlight"; title: string; guestName: string; date: string; duration: string };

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
const BASE_URL = "https://dlogos.xyz/podcasts/dwarkesh-podcast-9e1ec162";

function getShareUrl(context: ShareContext): string {
  switch (context.type) {
    case "nominee":
      return `${BASE_URL}/guests/${encodeURIComponent(context.xHandle.replace("@", ""))}`;
    case "topic":
      return `${BASE_URL}#topics`;
    case "episode":
    case "spotlight":
      return `${BASE_URL}#episodes`;
    case "clip":
      return `${BASE_URL}#clips`;
    case "claim":
      return `${BASE_URL}#featured`;
    case "dialogue":
      return `${BASE_URL}#dialogues`;
    case "commentary":
      return `${BASE_URL}#commentary`;
    case "contributor":
      return `${BASE_URL}#community`;
    default:
      return BASE_URL;
  }
}

function getContextLabel(context: ShareContext): string {
  switch (context.type) {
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
  }
}

function getPreviewTitle(context: ShareContext): string {
  switch (context.type) {
    case "podcast": return "Help Dwarkesh Find His Next Great Guest";
    case "nominee": return `Vote for ${context.name} on Dwarkesh Podcast`;
    case "topic": return context.text.length > 80 ? context.text.slice(0, 77) + "..." : context.text;
    case "episode": return context.title;
    case "clip": return context.title;
    case "claim": return context.claim.length > 80 ? context.claim.slice(0, 77) + "..." : context.claim;
    case "dialogue": return context.title;
    case "commentary": return context.text.length > 80 ? context.text.slice(0, 77) + "..." : context.text;
    case "contributor": return `${context.name} — Top Contributor`;
    case "spotlight": return context.title;
  }
}

function getPreviewDescription(context: ShareContext): string {
  switch (context.type) {
    case "podcast": return "Suggest and vote for guests on the Dwarkesh Podcast. Join the community in shaping conversations that matter.";
    case "nominee": return `#${context.rank} · ${context.field} · ${context.voteCount} votes`;
    case "topic": return `by ${context.submitter}${context.guestContext ? ` · ${context.guestContext}` : ""} · ${context.upvotes} upvotes`;
    case "episode": return `with ${context.guestName} · ${context.date} · ${context.duration}`;
    case "clip": return `${context.guestName} · ${context.playCount.toLocaleString()} plays`;
    case "claim": return `${context.agreeCount} agree · ${context.disagreeCount} disagree`;
    case "dialogue": return `${context.replyCount} replies · ${context.tags.join(", ")}`;
    case "commentary": return `by ${context.authorName} · ${context.upvotes} upvotes`;
    case "contributor": return `#${context.rank}${context.badge ? ` · ${context.badge} tier` : ""} · ${context.points.toLocaleString()} pts`;
    case "spotlight": return `with ${context.guestName} · ${context.date} · ${context.duration}`;
  }
}

function getShareText(context: ShareContext): string {
  switch (context.type) {
    case "podcast":
      return `Check out the Dwarkesh Podcast on @dlogosxyz — help shape who comes on next!`;
    case "nominee":
      return `I'm voting for ${context.name} (${context.xHandle}) to go on @dwarkesh_sp's podcast. ${context.voteCount} votes so far!`;
    case "topic":
      return context.topicType === "question"
        ? `Great question for @dwarkesh_sp: "${context.text}" — upvote it on @dlogosxyz!`
        : `This needs to be discussed on @dwarkesh_sp's pod: "${context.text}"`;
    case "episode":
      return `Just listened to "${context.title}" with ${context.guestName} on @dwarkesh_sp — must listen.`;
    case "clip":
      return `"${context.title}" — incredible clip from @dwarkesh_sp's pod.`;
    case "claim":
      return `Hot take from @dwarkesh_sp's pod: ${context.claim} — agree or disagree?`;
    case "dialogue":
      return `Interesting debate: "${context.title}" — join the conversation on @dlogosxyz`;
    case "commentary":
      return `"${context.text.slice(0, 100)}${context.text.length > 100 ? "..." : ""}" — community take on @dwarkesh_sp's pod via @dlogosxyz`;
    case "contributor":
      return `${context.name} is a top community contributor to the Dwarkesh Podcast on @dlogosxyz!`;
    case "spotlight":
      return `Deep dive: "${context.title}" with ${context.guestName} on @dwarkesh_sp — full analysis on @dlogosxyz`;
  }
}

// ─── Share Content (shared between desktop modal & mobile drawer) ───
function ShareContent({
  context,
  previewImageUrl,
  onClose,
}: {
  context: ShareContext;
  previewImageUrl?: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const shareUrl = getShareUrl(context);
  const displayUrl = shareUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const canNativeShare = typeof navigator !== "undefined" && !!navigator.share;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // silent fail
    }
  };

  const handleShareToX = () => {
    const text = encodeURIComponent(`${getShareText(context)}\n\n${shareUrl}`);
    window.open(`https://twitter.com/intent/tweet?text=${text}`, "_blank", "width=550,height=420");
  };

  const handleShareToFacebook = () => {
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, "_blank", "width=550,height=420");
  };

  const handleShareToWhatsApp = () => {
    const text = encodeURIComponent(`${getShareText(context)} ${shareUrl}`);
    window.open(`https://wa.me/?text=${text}`, "_blank");
  };

  const handleShareToTelegram = () => {
    window.open(`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(getShareText(context))}`, "_blank");
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: getPreviewTitle(context), text: getShareText(context), url: shareUrl });
      } catch {
        // user cancelled
      }
    }
  };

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
        <div className="border border-gray-200 dark:border-dld-white/10 rounded-xl overflow-hidden">
          {previewImageUrl && (
            <div className="relative w-full aspect-[1.91/1] bg-gray-100 dark:bg-gray-900">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewImageUrl} alt="" className="w-full h-full object-cover" />
            </div>
          )}
          <div className="p-3 bg-gray-50 dark:bg-dld-white/[0.03]">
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
        <div className="flex items-center gap-2 p-2 bg-gray-50 dark:bg-dld-white/[0.04] rounded-xl border border-gray-200 dark:border-dld-white/10">
          <div className="flex-1 px-3 py-1.5 text-sm text-gray-500 dark:text-gray-400 truncate">
            {displayUrl}
          </div>
          <button
            onClick={handleCopyLink}
            className="flex items-center gap-2 px-4 py-2 bg-gray-100 dark:bg-dld-white/[0.08] text-gray-700 dark:text-gray-200 rounded-lg font-medium hover:bg-gray-200 dark:hover:bg-dld-white/[0.12] transition-colors"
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
}

export function V3ShareModal({ isOpen, onClose, context, previewImageUrl }: V3ShareModalProps) {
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
      <div className="fixed inset-0 bg-black/40 dark:bg-black/60 dark:backdrop-blur-sm" onClick={onClose} />

      {/* Desktop Modal */}
      <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          className="bg-white dark:bg-[#111] rounded-2xl overflow-hidden shadow-2xl border border-gray-200 dark:border-dld-white/10 max-w-md w-full pointer-events-auto relative flex flex-col max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <ShareContent context={context} previewImageUrl={previewImageUrl} onClose={onClose} />
        </motion.div>
      </div>

      {/* Mobile Drawer */}
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-[#111] rounded-t-2xl shadow-2xl border-t border-gray-200 dark:border-dld-white/10 pointer-events-auto max-h-[90vh] flex flex-col overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
        </div>
        <ShareContent context={context} previewImageUrl={previewImageUrl} onClose={onClose} />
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
