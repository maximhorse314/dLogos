"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronUp, Copy, MessageCircle, Pencil, Share2 } from "lucide-react";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/utils/utils";
import type { Podcast } from "@/interfaces/podcast";
import { useShare, type ShareTarget } from "@/hooks/useShare";
import type { ShareImageRequest } from "@/lib/share-templates/registry";
import { readLocalBoostCents } from "@/lib/nomination/localBoost";
import { SITE_URL } from "@/lib/seo";
import { generateShareMessage, getShareUrl, withFooter } from "@/lib/share/shareMessageUtils";
import { TONES } from "@/lib/share/tones";
import type { ContributorResult, EpisodeResult, FanResult, HighlightResult, ShapeResult, SpeakerResult, ToneType, VoteResult } from "@/lib/share/shareTypes";
import { ShareImagePreview } from "./ShareImagePreview";
import type { ShownSlide } from "./ShareImageCarousel";
import { loadMyBoostCents } from "@/app/_shared/pledges/actions";
import m from "./shareSheet.module.css";

/**
 * The rally step of `UniversalShare` (`StepRally`) for the App Router: the
 * drawn share card, the message card (tone + include toggles, editable), the
 * rotating headline and the platform row. Same markup, copy and `share_v1:*`
 * target (surface `universal_rally`) as the original.
 *
 * What changed:
 * - The link is built on `SITE_URL` (canonical), never the window's origin.
 * - The fan's boost for this nominee (it goes on the share event) is one
 *   `loadMyBoostCents` Server Action read, not an SWR hook.
 * - No invite code or signer stats: no App Router caller has them, so the
 *   boosted card and the referral line (both gated on them) are not carried.
 * - The card is the page's stored share card (`ShareImagePreview`), asked of the
 *   server when the sheet opens; the link names it (`?t=`) only once it is in
 *   storage, and only when it is not the page's own default. A fan profile has no
 *   share card (its link unfurls to the fan's photo), so it shows none.
 * - Motion is CSS (`shareSheet.module.css`), not framer-motion.
 *
 * Text / Instagram / WhatsApp / Facebook open their intents here directly and
 * fire no event, exactly as the original does (docs/tech-debt.md).
 */

export interface RallyShareSubject {
  podcast?: Podcast;
  voteResult?: VoteResult | null;
  shapeResult?: ShapeResult | null;
  sharePodcast?: boolean;
  shareEpisode?: EpisodeResult;
  shareContributor?: ContributorResult;
  shareHighlight?: HighlightResult;
  shareSpeaker?: SpeakerResult;
  shareFan?: FanResult;
}

const SHARE_HEADLINES = [
  { header: "Important conversations don't happen by accident", subheader: "Share this with your network and help create a dialogue the culture needs." },
  { header: "Don't let your friends miss this", subheader: "This would be an incredible conversation and everyone should know about it." },
  { header: "Champion dialogue that matters", subheader: "The conversations we amplify shape the culture we create." },
  { header: "Turn your vote into real impact", subheader: "Sharing creates visibility. Visibility creates pressure. Let's make this happen." },
  { header: "One share reaches ~200 people on average", subheader: "Your vote alone = 1 voice. Your vote + 1 share = 200+ potential voices." },
];

const X_PATH =
  "M18.244 2H21l-6.552 7.486L22 22h-6.797l-4.93-6.453L4.6 22H1.84l7.02-8.022L1.5 2h6.93l4.46 5.892L18.244 2zm-2.4 18h1.83L7.244 4H5.3l10.544 16z";

/** Spotify-style share tile for the mobile horizontal scroll. */
function MobileShareTile({ onClick, label, iconClass, icon }: { onClick: () => void; label: string; iconClass: string; icon: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="flex flex-col items-center gap-2 shrink-0 group/tile focus:outline-none">
      <span className={cn("w-14 h-14 rounded-full flex items-center justify-center group-active/tile:scale-95 transition-transform", iconClass)}>{icon}</span>
      <span className="text-[11px] text-gray-600 dark:text-gray-400 leading-none whitespace-nowrap">{label}</span>
    </button>
  );
}

/** The fan's own boost on this nominee (`useNominationBoostSummary`'s read), for the share event. */
function useMyBoostCents(podcastId: string | undefined, nominee: VoteResult["nominee"] | undefined): number {
  const [cents, setCents] = useState(0);
  const nomineeProfileId = nominee?.id ?? null;
  const xHandle = nomineeProfileId ? null : (nominee?.x_handle ?? null);
  useEffect(() => {
    if (!podcastId || (!nomineeProfileId && !xHandle)) return;
    let live = true;
    loadMyBoostCents({ podcastId, nomineeProfileId, xHandle })
      .then((result) => {
        if (live) setCents(result.success ? result.data : 0);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [podcastId, nomineeProfileId, xHandle]);
  return cents;
}

export function RallyStep({
  podcast,
  voteResult,
  shapeResult,
  sharePodcast,
  shareEpisode,
  shareContributor,
  shareHighlight,
  shareSpeaker,
  shareFan,
  onDone,
}: RallyShareSubject & { onDone: () => void }) {
  // Rotating headline (random start, then every 5s).
  const [headlineIndex, setHeadlineIndex] = useState(() => Math.floor(Math.random() * SHARE_HEADLINES.length));
  useEffect(() => {
    const interval = setInterval(() => setHeadlineIndex((prev) => (prev + 1) % SHARE_HEADLINES.length), 5000);
    return () => clearInterval(interval);
  }, []);
  const currentHeadline = SHARE_HEADLINES[headlineIndex] || SHARE_HEADLINES[0];

  // Customize panel
  const [selectedTone, setSelectedTone] = useState<ToneType>("casual");
  const [includeVoterCount, setIncludeVoterCount] = useState(true);
  const [includeTopic, setIncludeTopic] = useState(true);
  const [includeQuestion, setIncludeQuestion] = useState(true);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);

  // Editing
  const [isEditing, setIsEditing] = useState(false);
  const [customMessage, setCustomMessage] = useState<string | null>(null);
  const [editedMessage, setEditedMessage] = useState("");

  const [copiedLink, setCopiedLink] = useState(false);

  // The card the sheet shows: the page's stored default (a fan profile has none). Share images are
  // addressed by slugs only, never an X handle; the link itself still falls back to the handle URL.
  const nomineeIdentity = voteResult?.nominee.slug || voteResult?.nominee.x_handle || undefined;
  const nomineeSlug = voteResult?.nominee.slug || null;
  const speakerSlug = shareSpeaker?.slug || null;
  const cardRequest: ShareImageRequest | null = shareSpeaker
    ? speakerSlug
      ? { ref: { page: "speaker", ids: { person: speakerSlug } }, image: "speaker.default" }
      : null
    : shareFan
      ? null
      : voteResult && nomineeSlug && podcast?.slug
        ? { ref: { page: "nomination", ids: { podcast: podcast.slug, person: nomineeSlug } }, image: "nomination.default" }
        : sharePodcast && podcast?.slug
          ? { ref: { page: "podcast", ids: { podcast: podcast.slug } }, image: "podcast.default" }
          : null;
  // The link's ?t=: a custom slide's slot, else the card's token once it is in storage (none for a page's default).
  // The link names the slide on screen only once its image exists.
  const [shown, setShown] = useState<ShownSlide | null>(null);
  const linkToken = shown?.ready ? shown.token : null;

  const shareUrl = useMemo(() => {
    if (shareSpeaker) return shareSpeaker.profileUrl;
    if (shareFan) return shareFan.profileUrl;
    if (!podcast) return SITE_URL;
    return getShareUrl(podcast, nomineeIdentity, linkToken ?? undefined, undefined, SITE_URL);
  }, [shareSpeaker, shareFan, podcast, nomineeIdentity, linkToken]);

  const myBoostCents = useMyBoostCents(voteResult ? podcast?.id : undefined, voteResult?.nominee);
  const effectiveBoostCents = Math.max(
    voteResult?.boostedAmountCents ?? 0,
    myBoostCents,
    readLocalBoostCents(podcast?.id, voteResult?.nominee?.x_handle),
  );

  const firstShapeItem = shapeResult?.items[0];
  const flatShapeResult = firstShapeItem ? { ...firstShapeItem, speakerXHandle: shapeResult?.speakerXHandle } : null;

  // Which include-toggles have data to act on ("Why it matters" never does here).
  const hasVoterCount = !!voteResult && (voteResult.votesCount ?? 0) > 0;
  const hasTopic = !!flatShapeResult && flatShapeResult.topicType === "statement";
  const hasQuestion = !!flatShapeResult && flatShapeResult.topicType === "question";

  const generatedMessage = useMemo(() => {
    if (shareSpeaker) {
      const handle = shareSpeaker.xHandle ? `@${shareSpeaker.xHandle.replace(/^@/, "")}` : shareSpeaker.name;
      const body = {
        casual: `yo, ${handle} should be on more podcasts. vote for them on dLogos`,
        hype: `🔥 ${handle} NEEDS TO BE ON A PODCAST — vote now! 🚀`,
        thoughtful: `The conversations ${handle} could have are worth fighting for. Vote to make them happen.`,
        rally: `I voted for ${handle} to appear on podcasts. Help make it happen.`,
      }[selectedTone];
      return withFooter(body);
    }
    if (shareFan) {
      const handle = shareFan.xHandle ? `@${shareFan.xHandle.replace(/^@/, "")}` : shareFan.name;
      const body = {
        casual: `${handle} is shaping which guests appear on podcasts. check out their profile`,
        hype: `🔥 ${handle} is out here deciding who gets on podcasts — see their picks! 🚀`,
        thoughtful: `${handle} is helping shape the conversations worth having. See who they're championing.`,
        rally: `Check out ${handle}'s fan profile — they're helping decide which guests appear on podcasts.`,
      }[selectedTone];
      return withFooter(body);
    }
    if (!podcast) return "";
    return generateShareMessage({
      tone: selectedTone,
      podcast,
      voteResult,
      shapeResult: flatShapeResult,
      episodeResult: shareEpisode ?? null,
      contributorResult: shareContributor ?? null,
      highlightResult: shareHighlight ?? null,
      includeVoterCount,
      includeTopic,
      includeQuestion,
      // The pledge snippet is off in this flow, as in the original (P5).
      includePledge: false,
      sharePodcast,
      shareUrl,
    });
  }, [shareSpeaker, shareFan, selectedTone, podcast, voteResult, flatShapeResult?.topicText, shareEpisode, shareContributor, shareHighlight, includeVoterCount, includeTopic, includeQuestion, sharePodcast, shareUrl]);

  const shareMessage = customMessage ?? generatedMessage;
  const messageHasUrl = !!shareUrl && shareMessage.includes(shareUrl);
  const messageWithUrl = messageHasUrl ? shareMessage : `${shareMessage}\n\n${shareUrl}`;

  // What is being shared — drives the share_v1:* event (as StepRally derives it).
  const shareTarget = useMemo<ShareTarget>(() => {
    if (shareSpeaker) return { kind: "profile", profileType: "speaker", xHandle: shareSpeaker.xHandle, profileSlug: shareSpeaker.profileUrl };
    if (shareFan) return { kind: "profile", profileType: "fan", xHandle: shareFan.xHandle, profileSlug: shareFan.profileUrl };
    if (shareContributor) return { kind: "profile", profileType: "fan", xHandle: shareContributor.handle };
    if (shareEpisode) return { kind: "content", contentType: "episode", title: shareEpisode.title };
    if (shareHighlight) return { kind: "content", contentType: shareHighlight.mediaType || "highlight", title: shareHighlight.title };
    if (voteResult)
      return {
        kind: "guest",
        podcastId: podcast?.id ?? "unknown",
        nomineeSlug: voteResult.nominee.slug ?? undefined,
        nomineeXHandle: voteResult.nominee.x_handle ?? "@unknown",
        podcastName: podcast?.name ?? undefined,
        podcastSlug: podcast?.slug ?? undefined,
        nomineeProfileId: voteResult.nominee.id ?? undefined,
        nomineeName: voteResult.nominee.first_name ?? undefined,
        voteCount: voteResult.votesCount ?? undefined,
        boostAmountCents: effectiveBoostCents > 0 ? effectiveBoostCents : undefined,
      };
    return { kind: "podcast", podcastId: podcast?.id ?? "unknown", podcastName: podcast?.name ?? undefined, podcastSlug: podcast?.slug ?? undefined };
  }, [shareSpeaker, shareFan, shareContributor, shareEpisode, shareHighlight, voteResult, podcast, effectiveBoostCents]);

  // Strip the URL from the text so the chokepoint appends it exactly once.
  const { share, canNativeShare } = useShare({
    target: shareTarget,
    surface: "universal_rally",
    url: shareUrl,
    text: messageHasUrl ? shareMessage.replace(shareUrl, "").trim() : shareMessage,
  });

  const handleToggle = (key: "voterCount" | "topic" | "question") => {
    setCustomMessage(null);
    if (key === "voterCount") setIncludeVoterCount((v) => !v);
    else if (key === "topic") setIncludeTopic((v) => !v);
    else setIncludeQuestion((v) => !v);
  };

  const handleToneChange = (tone: ToneType) => {
    setSelectedTone(tone);
    setCustomMessage(null);
  };

  const handleShareToX = () => {
    void share("x");
  };

  const handleCopyLink = async () => {
    await share("copy_link");
    setCopiedLink(true);
    toast({ title: "Copied to clipboard!" });
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleNativeShare = async () => {
    await share("native");
  };

  const handleText = () => {
    window.location.href = `sms:?body=${encodeURIComponent(messageWithUrl)}`;
  };

  const handleInstagram = () => {
    navigator.clipboard.writeText(messageWithUrl);
    toast({ title: "Copied — paste into Instagram" });
  };

  const handleWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(messageWithUrl)}`, "_blank");
  };

  const handleFacebook = () => {
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, "_blank");
  };

  const guestName = voteResult
    ? `${voteResult.nominee.first_name ?? ""} ${voteResult.nominee.last_name ?? ""}`.trim() ||
      voteResult.nominee.x_handle ||
      voteResult.nominee.slug ||
      ""
    : "";
  const cardName = speakerSlug || nomineeIdentity || podcast?.slug || "share";

  return (
    <div className="text-left px-5 py-5 sm:py-3 flex-1 flex flex-col justify-evenly sm:justify-start">
      {/* Share image first, then the message (Brian, 2026-09-26): the card is what goes out,
          so it leads. ~20% smaller. */}
      {cardRequest ? (
        <div className="flex justify-center mb-6 sm:mb-4">
          <div className="w-4/5">
            <ShareImagePreview
              request={cardRequest}
              customSlidesFor={podcast?.id && (voteResult?.nominee.id || voteResult?.nominee.slug) ? { podcastId: podcast.id, nominee: (voteResult!.nominee.id || voteResult!.nominee.slug)! } : undefined}
              onShown={setShown}
              downloadName={`dlogos-${cardName.replace(/^@/, "").replace(/[^a-zA-Z0-9_-]+/g, "-").toLowerCase()}-default.jpg`}
              alt={shareSpeaker ? `Share card for ${shareSpeaker.name}` : voteResult ? `Share card for ${guestName} on ${podcast?.name ?? "this podcast"}` : `Share card for ${podcast?.name ?? "this podcast"}`}
            />
          </div>
        </div>
      ) : null}

      {/* Message card */}
      <div className="border border-gray-200 dark:border-dld-white/10 rounded-xl overflow-hidden mb-4 sm:mb-2">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-200 dark:border-dld-white/10">
          <span className="text-[10px] uppercase tracking-wider text-gray-500 dark:text-gray-400 font-medium">Your message</span>
          <button
            onClick={() => setIsCustomizeOpen(!isCustomizeOpen)}
            aria-expanded={isCustomizeOpen}
            className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-dld-goldInk dark:hover:text-dld-goldInk transition-colors"
          >
            <Pencil className="w-3 h-3" />
            Customize
            {isCustomizeOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {/* Customize dropdown */}
        <div className={cn(m.collapse, isCustomizeOpen && "border-b border-gray-200 dark:border-dld-white/10")} data-open={isCustomizeOpen} inert={!isCustomizeOpen}>
          <div className={m.collapseInner}>
            <div className="px-4 py-3 space-y-3">
              <div>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mb-2">Tone</p>
                <div className="flex gap-1.5">
                  {TONES.map((tone) => (
                    <button
                      key={tone.id}
                      onClick={() => handleToneChange(tone.id)}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-xs font-medium transition-colors",
                        selectedTone === tone.id
                          ? "bg-dld-violet/15 text-dld-violet border border-dld-violet/30"
                          : "text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300",
                      )}
                    >
                      {tone.emoji} {tone.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Include toggles — nomination context only */}
              {(voteResult || flatShapeResult) && (
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mb-2">Include in message</p>
                  {[
                    { key: "voterCount" as const, label: "Voter count", checked: includeVoterCount, available: hasVoterCount },
                    { key: "topic" as const, label: "Topic", checked: includeTopic, available: hasTopic },
                    { key: "question" as const, label: "Question", checked: includeQuestion, available: hasQuestion },
                    { key: null, label: "Why it matters", checked: false, available: false },
                  ].map((item) => (
                    <button
                      key={item.label}
                      onClick={() => item.available && item.key && handleToggle(item.key)}
                      disabled={!item.available}
                      className={cn("flex items-center gap-2.5 py-1.5 w-full text-left", !item.available && "opacity-40 cursor-not-allowed")}
                    >
                      <span
                        className={cn(
                          "w-4 h-4 rounded flex items-center justify-center flex-shrink-0",
                          item.checked && item.available ? "bg-dld-violet/20 border border-dld-violet" : "border border-gray-300 dark:border-gray-600",
                        )}
                      >
                        {item.checked && item.available && <Check className="w-2.5 h-2.5 text-white" />}
                      </span>
                      <span className="text-xs text-gray-900 dark:text-white">{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Editable message */}
        <div className="bg-gray-50 dark:bg-dld-white/[0.03] px-4 py-3 relative group/message">
          {isEditing ? (
            <textarea
              className="w-full bg-transparent text-sm text-gray-900 dark:text-white resize-none focus:outline-none min-h-[80px] leading-relaxed"
              value={editedMessage}
              onChange={(e) => setEditedMessage(e.target.value)}
              onBlur={() => {
                setIsEditing(false);
                if (editedMessage.trim() && editedMessage !== generatedMessage) setCustomMessage(editedMessage);
              }}
              autoFocus
            />
          ) : (
            <div
              onClick={() => {
                setIsEditing(true);
                setEditedMessage(shareMessage);
              }}
              className="text-sm text-gray-900 dark:text-white leading-relaxed min-h-[80px] cursor-text whitespace-pre-wrap"
            >
              {shareMessage}
              <span className="absolute right-3 bottom-2 text-[10px] text-gray-400 dark:text-gray-600 opacity-0 group-hover/message:opacity-100 transition-opacity flex items-center gap-1">
                <Pencil className="w-2.5 h-2.5" /> edit
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Rotating headline — the subheader is desktop-only, to keep the targets above the fold on mobile. */}
      {/* Gold ink and a step up in size so it reads as our line, not more of the editable message above it. */}
      <div className="text-center pt-1 mb-6 sm:mb-4 sm:min-h-[3.5rem]">
        <div key={headlineIndex} className={m.headline}>
          <p className="font-author font-bold text-[15px] text-dld-goldInk mb-0.5">{currentHeadline.header}</p>
          <p className="hidden sm:block text-xs text-gray-500 dark:text-gray-400">{currentHeadline.subheader}</p>
        </div>
      </div>

      {/* Mobile: horizontal row of labeled tiles. Copy → Share → Text → X → Instagram → WhatsApp → Facebook. */}
      <div className="sm:hidden -mx-5 pl-5 mb-2 overflow-x-auto no-scrollbar">
        {/* pr-20 on the inner track: browsers drop the scroll container's padding-right at the end. */}
        <div className="flex items-start gap-5 pb-1 pr-20">
          <MobileShareTile
            onClick={handleCopyLink}
            label={copiedLink ? "Copied" : "Copy"}
            iconClass={cn("transition-colors", copiedLink ? "bg-green-500 text-white" : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200")}
            icon={copiedLink ? <Check className="w-6 h-6" /> : <Copy className="w-6 h-6" />}
          />
          {canNativeShare && (
            <MobileShareTile
              onClick={handleNativeShare}
              label="Share"
              iconClass="bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200"
              icon={<Share2 className="w-6 h-6" />}
            />
          )}
          <MobileShareTile onClick={handleText} label="Text" iconClass="bg-[#34C759] text-white" icon={<MessageCircle className="w-6 h-6 fill-white text-[#34C759]" />} />
          <MobileShareTile
            onClick={handleShareToX}
            label="X"
            iconClass="bg-black border border-white/40 text-white"
            icon={
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-6 h-6">
                <path d={X_PATH} />
              </svg>
            }
          />
          <MobileShareTile
            onClick={handleInstagram}
            label="Instagram"
            iconClass="bg-gradient-to-br from-purple-500 via-pink-500 to-orange-500 text-white"
            icon={<Icon variant="instagram" className="w-6 h-6 text-white" />}
          />
          <MobileShareTile onClick={handleWhatsApp} label="WhatsApp" iconClass="bg-[#25D366] text-white" icon={<Icon variant="whatsapp" className="w-6 h-6 text-white" />} />
          <MobileShareTile onClick={handleFacebook} label="Facebook" iconClass="bg-[#1877F2] text-white" icon={<Icon variant="facebook" className="w-6 h-6 text-white" />} />
        </div>
      </div>

      {/* Desktop: compact circle row, same order. */}
      <div className="hidden sm:flex items-center justify-center gap-2 mb-4">
        <button
          onClick={handleCopyLink}
          aria-label={copiedLink ? "Copied" : "Copy link"}
          className={cn(
            "flex items-center justify-center w-10 h-10 rounded-full transition-all",
            copiedLink ? "bg-green-500 text-white" : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700",
          )}
        >
          {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
        </button>
        {canNativeShare && (
          <button
            onClick={handleNativeShare}
            aria-label="Share"
            className="flex items-center justify-center w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
          >
            <Share2 className="w-4 h-4" />
          </button>
        )}
        <button
          onClick={handleText}
          aria-label="Share via Messages"
          className="flex items-center justify-center w-10 h-10 rounded-full bg-[#34C759] text-white hover:opacity-90 transition-opacity"
        >
          <MessageCircle className="w-4 h-4 fill-white text-[#34C759]" />
        </button>
        <button
          onClick={handleShareToX}
          aria-label="Share on X"
          className="flex items-center justify-center w-10 h-10 rounded-full bg-black border border-gray-300 dark:border-white/40 text-white hover:bg-gray-800 transition-colors"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-4 h-4">
            <path d={X_PATH} />
          </svg>
        </button>
        <button
          onClick={handleInstagram}
          aria-label="Share on Instagram"
          className="flex items-center justify-center w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 via-pink-500 to-orange-500 text-white hover:opacity-90 transition-opacity"
        >
          <Icon variant="instagram" className="w-4 h-4 text-white" />
        </button>
        <button
          onClick={handleWhatsApp}
          aria-label="Share on WhatsApp"
          className="flex items-center justify-center w-10 h-10 rounded-full bg-[#25D366] text-white hover:bg-[#128C7E] transition-colors"
        >
          <Icon variant="whatsapp" className="w-4 h-4 text-white" />
        </button>
        <button
          onClick={handleFacebook}
          aria-label="Share on Facebook"
          className="flex items-center justify-center w-10 h-10 rounded-full bg-[#1877F2] text-white hover:bg-[#0D65D9] transition-colors"
        >
          <Icon variant="facebook" className="w-4 h-4 text-white" />
        </button>
      </div>

      {/* Primary CTA + Share later — desktop only (on mobile the tiles are the CTA). */}
      <div className="hidden sm:block">
        <button
          onClick={handleShareToX}
          className="w-full bg-dld-violet text-white font-author font-medium rounded-lg px-4 py-2.5 text-sm active:scale-95 transition-all duration-200 flex items-center justify-center gap-2 mb-2"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-4 h-4 text-white">
            <path d={X_PATH} />
          </svg>
          Share on X
        </button>
        <button onClick={onDone} className="w-full text-center text-gray-500 dark:text-gray-400 text-sm hover:text-gray-700 dark:hover:text-gray-300 transition-colors py-2">
          Share later
        </button>
      </div>
    </div>
  );
}
