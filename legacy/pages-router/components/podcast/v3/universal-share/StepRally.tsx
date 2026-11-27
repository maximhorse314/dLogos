"use client";

/**
 * LEGACY for the NOMINATION rally — do not extend that path.
 *
 * Ankit's call, 2026-09-04: the full-screen nominate flow's own rally step
 * (`prototypes/nominate/components/Steps.tsx` -> `RallyStep`, reached through
 * `useEngageShare` / `NominateModal`) replaces this one, and both surfaces that
 * still opened it for a nomination were moved the same day — the guest page's
 * share CTAs (`handleShare`) and the speaker board's Rally button
 * (`KOLProfileView`). Nothing should route `shareNominee` here again.
 *
 * WHY IT WAS REPLACED RATHER THAN PATCHED: this step's card strip is
 * `ShareImagePreview`, which reads the nomination's admin-uploaded cards
 * UNFILTERED, while the guest page's own hero carousel filters them through
 * `selectCarouselTemplates`. Two decks, two different answers to "which cards
 * does this nomination have", on the same page. The flow's deck is now the one
 * answer, and it is also where voter/pledge/boost cards and the tone templates
 * live.
 *
 * THE FILE IS NOT DEAD, so do not delete it with the nomination path. This same
 * component still serves every OTHER share context UniversalShare supports —
 * podcast, topic, episode, contributor, highlight, speaker and fan — none of
 * which the nominate flow has an entry for. See docs/tech-debt.md (2026-09-04)
 * for what retiring the rest would take.
 */

import { useState, useRef, useMemo, useCallback, useEffect } from "react";
import { Pencil, ChevronDown, ChevronUp, Check, Copy, Share2, MessageCircle, Eye, Users } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { cn } from "@/utils/utils";
import type { Podcast } from "@/interfaces/podcast";
import { useShare } from "@/hooks/useShare";
import type { ShareTarget } from "@/hooks/useShare";
import type { VoteResult, ShapeResult, ToneType, EpisodeResult, ContributorResult, HighlightResult, SpeakerResult, FanResult } from "./types";
import type { ShareToneId } from "@/lib/share-templates/types";
import type { SignerStats } from "@/hooks/useNominationSignatures";
import { TONES } from "./constants";
import { generateShareMessage, getShareUrl, withFooter } from "./shareMessageUtils";
import { ShareImagePreview } from "@/components/share/ShareImagePreview";
import { toast } from "@/components/ui/use-toast";
import { getUserInfo } from "@/utils/userStorage";
import { useNominationBoostSummary } from "@/hooks/useNominationBoostSummary";
import { readLocalBoostCents } from "@/lib/nomination/localBoost";

// Spotify-style share tile for the mobile horizontal scroll. Kept inline since
// it isn't reused anywhere else and the variation between platforms is purely
// in icon + colors, which we pass in as props.
function MobileShareTile({
  onClick,
  label,
  iconClass,
  icon,
}: {
  onClick: () => void;
  label: string;
  iconClass: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex flex-col items-center gap-2 shrink-0 group/tile focus:outline-none"
    >
      <span
        className={cn(
          "w-14 h-14 rounded-full flex items-center justify-center group-active/tile:scale-95 transition-transform",
          iconClass
        )}
      >
        {icon}
      </span>
      <span className="text-[11px] text-gray-600 dark:text-gray-400 leading-none whitespace-nowrap">
        {label}
      </span>
    </button>
  );
}

const SHARE_HEADLINES = [
  { header: "Important conversations don't happen by accident", subheader: "Share this with your network and help create a dialogue the culture needs." },
  { header: "Don't let your friends miss this", subheader: "This would be an incredible conversation and everyone should know about it." },
  { header: "Champion dialogue that matters", subheader: "The conversations we amplify shape the culture we create." },
  { header: "Turn your vote into real impact", subheader: "Sharing creates visibility. Visibility creates pressure. Let's make this happen." },
  { header: "One share reaches ~200 people on average", subheader: "Your vote alone = 1 voice. Your vote + 1 share = 200+ potential voices." },
];

interface StepRallyProps {
  podcast?: Podcast;
  voteResult?: VoteResult | null;
  shapeResult?: ShapeResult | null;
  sharePodcast?: boolean;
  shareEpisode?: EpisodeResult;
  shareContributor?: ContributorResult;
  shareHighlight?: HighlightResult;
  shareSpeaker?: SpeakerResult;
  shareFan?: FanResult;
  inviteCode?: string;
  signerStats?: SignerStats | null;
  onDone: () => void;
}

export default function StepRally({
  podcast,
  voteResult,
  shapeResult,
  sharePodcast,
  shareEpisode,
  shareContributor,
  shareHighlight,
  shareSpeaker,
  shareFan,
  inviteCode,
  signerStats,
  onDone,
}: StepRallyProps) {
  // Rotating headline
  const [headlineIndex, setHeadlineIndex] = useState(0);
  useEffect(() => {
    // A random start after mount (a tick later, not inside the effect), so hydration matches.
    const t = setTimeout(() => setHeadlineIndex(Math.floor(Math.random() * SHARE_HEADLINES.length)), 0);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    const interval = setInterval(() => {
      setHeadlineIndex((prev) => (prev + 1) % SHARE_HEADLINES.length);
    }, 5000);
    return () => clearInterval(interval);
  }, []);
  const currentHeadline = SHARE_HEADLINES[headlineIndex] || SHARE_HEADLINES[0];

  // Customize panel state
  const [selectedTone, setSelectedTone] = useState<ToneType>("casual");
  const [includeVoterCount, setIncludeVoterCount] = useState(true);
  const [includeTopic, setIncludeTopic] = useState(true);
  const [includeQuestion, setIncludeQuestion] = useState(true);
  const [includeWhyItMatters, setIncludeWhyItMatters] = useState(false);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);

  // Editing state
  const [isEditing, setIsEditing] = useState(false);
  const [customMessage, setCustomMessage] = useState<string | null>(null);
  const [editedMessage, setEditedMessage] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Copy state
  const [copiedLink, setCopiedLink] = useState(false);

  // Selected template param code for the share URL ?t= param
  const defaultParamCode = (shareSpeaker || shareFan) ? "sd" : (sharePodcast && !voteResult ? "pd" : "gd");
  const [selectedParamCode, setSelectedParamCode] = useState<string>(defaultParamCode);

  // Computed values
  const displayName = useMemo(() => {
    if (!voteResult) return "";
    if (voteResult.nominee.x_handle) {
      return `@${voteResult.nominee.x_handle.replace(/^@/, "")}`;
    }
    return voteResult.nominee.first_name || "this guest";
  }, [voteResult]);

  // Share URL: speaker/fan profile page overrides the default podcast/guest URL
  const shareUrl = useMemo(() => {
    if (shareSpeaker) return shareSpeaker.profileUrl;
    if (shareFan) return shareFan.profileUrl;
    if (!podcast) return typeof window !== "undefined" ? window.location.href : "";
    return getShareUrl(podcast, voteResult?.nominee.slug || voteResult?.nominee.x_handle || undefined, selectedParamCode, inviteCode);
  }, [shareSpeaker, shareFan, podcast, voteResult, selectedParamCode, inviteCode]);

  // Boosted "Option 1" card — the default guest share for users who boosted.
  // Robust amount: session result, server summary, or the immediate local mirror.
  const boostUserInfo = typeof window !== "undefined" ? getUserInfo() : null;
  const { summary: myBoostSummary } = useNominationBoostSummary(
    podcast?.id,
    { nomineeProfileId: voteResult?.nominee?.id ?? null, xHandle: voteResult?.nominee?.x_handle || null },
  );
  const effectiveBoostCents = Math.max(
    voteResult?.boostedAmountCents ?? 0,
    myBoostSummary?.my_amount_cents ?? 0,
    readLocalBoostCents(podcast?.id, voteResult?.nominee?.x_handle),
  );
  const boostHandle = boostUserInfo?.x_handle?.replace(/^@/, "") || undefined;
  const boostedShareDefault =
    effectiveBoostCents > 0 && !!inviteCode && !!voteResult?.nominee?.x_handle;
  const boostShareData = {
    amountLabel: effectiveBoostCents > 0 ? `$${Math.round(effectiveBoostCents / 100)}` : undefined,
    boosterName:
      [boostUserInfo?.first_name, boostUserInfo?.last_name].filter(Boolean).join(" ").trim() ||
      (boostHandle ? `@${boostHandle}` : "a fan"),
    boosterHandle: boostHandle,
    boosterAvatarUrl: boostUserInfo?.image_url ?? undefined,
  };

  // Flatten shapeResult for share message
  const firstShapeItem = shapeResult?.items[0];
  const flatShapeResult = firstShapeItem ? {
    topicText: firstShapeItem.topicText,
    topicType: firstShapeItem.topicType,
    topicAction: firstShapeItem.topicAction,
    upvotes: firstShapeItem.upvotes,
    speakerXHandle: shapeResult?.speakerXHandle,
  } : null;

  // Which include-toggles actually have data to act on
  const hasVoterCount = !!voteResult && (voteResult.votesCount ?? 0) > 0;
  const hasTopic = !!flatShapeResult && flatShapeResult.topicType === "statement";
  const hasQuestion = !!flatShapeResult && flatShapeResult.topicType === "question";
  // generateShareMessage supports a `comment` snippet (see shareMessageUtils),
  // but this flow's Vote step never collects one — always unavailable here.
  const hasWhyItMatters = false;

  // KOL/speaker profile share message (vote to get them on a podcast).
  // Footer is applied via withFooter so attribution stays consistent with
  // every other share surface that runs through generateShareMessage.
  const speakerShareMessage = useMemo(() => {
    if (!shareSpeaker) return null;
    const handle = shareSpeaker.xHandle ? `@${shareSpeaker.xHandle.replace(/^@/, "")}` : shareSpeaker.name;
    let body: string;
    switch (selectedTone) {
      case "casual":
        body = `yo, ${handle} should be on more podcasts. vote for them on dLogos`;
        break;
      case "hype":
        body = `🔥 ${handle} NEEDS TO BE ON A PODCAST — vote now! 🚀`;
        break;
      case "thoughtful":
        body = `The conversations ${handle} could have are worth fighting for. Vote to make them happen.`;
        break;
      case "rally":
        body = `I voted for ${handle} to appear on podcasts. Help make it happen.`;
    }
    return withFooter(body);
  }, [shareSpeaker, selectedTone]);

  // Fan profile share message (highlighting their curation activity).
  const fanShareMessage = useMemo(() => {
    if (!shareFan) return null;
    const handle = shareFan.xHandle ? `@${shareFan.xHandle.replace(/^@/, "")}` : shareFan.name;
    let body: string;
    switch (selectedTone) {
      case "casual":
        body = `${handle} is shaping which guests appear on podcasts. check out their profile`;
        break;
      case "hype":
        body = `🔥 ${handle} is out here deciding who gets on podcasts — see their picks! 🚀`;
        break;
      case "thoughtful":
        body = `${handle} is helping shape the conversations worth having. See who they're championing.`;
        break;
      case "rally":
        body = `Check out ${handle}'s fan profile — they're helping decide which guests appear on podcasts.`;
    }
    return withFooter(body);
  }, [shareFan, selectedTone]);

  const generatedMessage = useMemo(() => {
    if (speakerShareMessage) return speakerShareMessage;
    if (fanShareMessage) return fanShareMessage;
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
      // P5: the pledge SNIPPET is off in this flow, and hardcoded rather than held in a
      // constant that only ever had one value. It was driven by `pledgeResult`, which only the
      // retired pledge step could populate, so the toggle offered copy that could never carry a
      // real amount. `generateShareMessage` still accepts the pledge trio -- the takeover's own
      // rally step is its consumer -- and the VERB here comes from
      // `voteResult.pledgedAmountCents`, exactly as boost's does.
      includePledge: false,
      sharePodcast,
      shareUrl,
    });
  },
    [speakerShareMessage, fanShareMessage, selectedTone, podcast, voteResult, flatShapeResult?.topicText, shareEpisode, shareContributor, shareHighlight, includeVoterCount, includeTopic, includeQuestion, sharePodcast, shareUrl]
  );

  const shareMessage = customMessage ?? generatedMessage;
  const messageHasUrl = !!shareUrl && shareMessage.includes(shareUrl);

  // What is being shared, as a ShareTarget — explicit profile/episode/highlight
  // modes win over the default vote/podcast. Drives the share_v1:* event.
  const shareTarget = useMemo<ShareTarget>(() => {
    if (shareSpeaker) return { kind: "profile", profileType: "speaker", xHandle: shareSpeaker.xHandle, profileSlug: shareSpeaker.profileUrl };
    if (shareFan) return { kind: "profile", profileType: "fan", xHandle: shareFan.xHandle, profileSlug: shareFan.profileUrl };
    if (shareContributor) return { kind: "profile", profileType: "fan", xHandle: shareContributor.handle };
    if (shareEpisode) return { kind: "content", contentType: "episode", title: shareEpisode.title };
    if (shareHighlight) return { kind: "content", contentType: shareHighlight.mediaType || "highlight", title: shareHighlight.title };
    if (voteResult) return {
      kind: "guest",
      podcastId: podcast?.id ?? "unknown",
      nomineeSlug: voteResult.nominee.slug ?? undefined,
      nomineeXHandle: voteResult.nominee.x_handle ?? "@unknown",
      podcastName: podcast?.name ?? undefined,
      podcastSlug: podcast?.slug ?? undefined,
      nomineeProfileId: voteResult.nominee.id ?? undefined,
      nomineeName: voteResult.nominee.first_name ?? undefined,
      voteCount: voteResult.votesCount ?? undefined,
      inviteCode,
      boostAmountCents: effectiveBoostCents > 0 ? effectiveBoostCents : undefined,
    };
    return { kind: "podcast", podcastId: podcast?.id ?? "unknown", podcastName: podcast?.name ?? undefined, podcastSlug: podcast?.slug ?? undefined };
  }, [shareSpeaker, shareFan, shareContributor, shareEpisode, shareHighlight, voteResult, podcast, inviteCode, effectiveBoostCents]);

  // Strip the URL from the text so the chokepoint appends it exactly once.
  const shareTextForChokepoint = messageHasUrl ? shareMessage.replace(shareUrl, "").trim() : shareMessage;
  const { share } = useShare({ target: shareTarget, surface: "universal_rally", url: shareUrl, text: shareTextForChokepoint });

  const handleToggle = useCallback(
    (key: "voterCount" | "topic" | "question" | "whyItMatters") => {
      setCustomMessage(null);
      switch (key) {
        case "voterCount": setIncludeVoterCount((v) => !v); break;
        case "topic": setIncludeTopic((v) => !v); break;
        case "question": setIncludeQuestion((v) => !v); break;
        case "whyItMatters": setIncludeWhyItMatters((v) => !v); break;
      }
    },
    []
  );

  const handleToneChange = useCallback((tone: ToneType) => {
    setSelectedTone(tone);
    setCustomMessage(null);
  }, []);

  // All three route through the share chokepoint (mechanics + share_v1:* event);
  // the toast UX is preserved around it.
  const handleShareToX = useCallback(() => {
    void share("x");
  }, [shareUrl, share]);

  const handleCopyLink = useCallback(async () => {
    await share("copy_link");
    setCopiedLink(true);
    toast({ title: "Copied to clipboard!" });
    setTimeout(() => setCopiedLink(false), 2000);
  }, [shareUrl, share]);

  const handleNativeShare = useCallback(async () => {
    await share("native");
  }, [shareUrl, share]);

  const canNativeShare = typeof navigator !== "undefined" && !!navigator.share;

  return (
    <div className="text-left px-5 py-5 sm:py-3 flex-1 flex flex-col justify-evenly sm:justify-start">
      {/* Share image first, then the message (Brian, 2026-09-26): the card is what goes out,
          so it leads. ~20% smaller, no border. */}
      {(shareSpeaker?.slug || shareSpeaker?.xHandle) ? (
        <div className="flex justify-center mb-6 sm:mb-4">
          <div className="w-4/5">
            <ShareImagePreview
              xHandle={shareSpeaker.slug || shareSpeaker.xHandle}
              template="speaker_share"
              generationData={{
                guestName: shareSpeaker.name,
                podcastName: "",
                voteCount: 0,
                guestImageUrl: shareSpeaker.imageUrl,
              }}
              selectedTone={selectedTone as ShareToneId}
              onToneSelect={(_toneId, paramCode) => {
                setSelectedParamCode(paramCode);
              }}
              className="[&>div]:border [&>div]:border-gray-200 dark:[&>div]:border-dld-white/10"
            />
          </div>
        </div>
      ) : (shareFan?.slug || shareFan?.xHandle) ? (
        <div className="flex justify-center mb-6 sm:mb-4">
          <div className="w-4/5">
            <ShareImagePreview
              xHandle={shareFan.slug || shareFan.xHandle}
              template="speaker_share"
              generationData={{
                guestName: shareFan.name,
                podcastName: "",
                voteCount: 0,
                guestImageUrl: shareFan.imageUrl,
              }}
              selectedTone={selectedTone as ShareToneId}
              onToneSelect={(_toneId, paramCode) => {
                setSelectedParamCode(paramCode);
              }}
              className="[&>div]:border [&>div]:border-gray-200 dark:[&>div]:border-dld-white/10"
            />
          </div>
        </div>
      ) : (voteResult?.nominee?.slug || voteResult?.nominee?.x_handle) ? (
        <div className="flex justify-center mb-6 sm:mb-4">
          <div className="w-4/5">
            <ShareImagePreview
              podcastSlug={podcast?.slug}
              podcastId={podcast?.id}
              xHandle={voteResult.nominee.slug || voteResult.nominee.x_handle}
              generationData={{
                guestName: `${voteResult.nominee.first_name ?? ""} ${voteResult.nominee.last_name ?? ""}`.trim() || voteResult.nominee.x_handle || voteResult.nominee.slug || "",
                podcastName: podcast?.name ?? "Podcast",
                voteCount: voteResult.votesCount ?? 0,
                guestImageUrl: voteResult.nominee.image_url ?? undefined,
                podcastImageUrl: podcast?.image_url ?? undefined,
                customTitle: voteResult.customTitle ?? null,
              }}
              selectedTone={selectedTone as ShareToneId}
              onToneSelect={(_toneId, paramCode) => {
                setSelectedParamCode(paramCode);
              }}
              boostedDefault={boostedShareDefault}
              boostRefCode={inviteCode}
              boostData={boostShareData}
              className="[&>div]:border [&>div]:border-gray-200 dark:[&>div]:border-dld-white/10"
            />
          </div>
        </div>
      ) : sharePodcast && podcast ? (
        <div className="flex justify-center mb-6 sm:mb-4">
          <div className="w-4/5">
            <ShareImagePreview
              podcastSlug={podcast.slug}
              template="podcast_share"
              generationData={{
                guestName: "",
                podcastName: podcast.name ?? "Podcast",
                voteCount: 0,
                podcastImageUrl: podcast.image_url ?? undefined,
              }}
              selectedTone={selectedTone as ShareToneId}
              onToneSelect={(_toneId, paramCode) => {
                setSelectedParamCode(paramCode);
              }}
              className="[&>div]:border [&>div]:border-gray-200 dark:[&>div]:border-dld-white/10"
            />
          </div>
        </div>
      ) : null}

      {/* Message card */}
      <div className="border border-gray-200 dark:border-dld-white/10 rounded-xl overflow-hidden mb-4 sm:mb-2">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-200 dark:border-dld-white/10">
          <span className="text-[10px] uppercase tracking-wider text-gray-500 dark:text-gray-400 font-medium">
            Your message
          </span>
          <button
            onClick={() => setIsCustomizeOpen(!isCustomizeOpen)}
            className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-dld-goldInk dark:hover:text-dld-goldInk transition-colors"
          >
            <Pencil className="w-3 h-3" />
            Customize
            {isCustomizeOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {/* Customize dropdown */}
        <AnimatePresence>
          {isCustomizeOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden border-b border-gray-200 dark:border-dld-white/10"
            >
              <div className="px-4 py-3 space-y-3">
                {/* Tone selector */}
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
                            : "text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300"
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
                    {([
                      { key: "voterCount" as const, label: "Voter count", checked: includeVoterCount, available: hasVoterCount },
                      { key: "topic" as const, label: "Topic", checked: includeTopic, available: hasTopic },
                      { key: "question" as const, label: "Question", checked: includeQuestion, available: hasQuestion },
                      { key: "whyItMatters" as const, label: "Why it matters", checked: includeWhyItMatters, available: hasWhyItMatters },
                    ]).map((item) => (
                      <button
                        key={item.key}
                        onClick={() => item.available && handleToggle(item.key)}
                        disabled={!item.available}
                        className={cn(
                          "flex items-center gap-2.5 py-1.5 w-full text-left",
                          !item.available && "opacity-40 cursor-not-allowed"
                        )}
                      >
                        <span className={cn(
                          "w-4 h-4 rounded flex items-center justify-center flex-shrink-0",
                          item.checked && item.available
                            ? "bg-dld-violet/20 border border-dld-violet"
                            : "border border-gray-300 dark:border-gray-600"
                        )}>
                          {item.checked && item.available && <Check className="w-2.5 h-2.5 text-white" />}
                        </span>
                        <span className="text-xs text-gray-900 dark:text-white">{item.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Editable message */}
        <div className="bg-gray-50 dark:bg-dld-white/[0.03] px-4 py-3 relative group/message">
          {isEditing ? (
            <textarea
              ref={textareaRef}
              className="w-full bg-transparent text-sm text-gray-900 dark:text-white resize-none focus:outline-none min-h-[80px] leading-relaxed"
              value={editedMessage}
              onChange={(e) => setEditedMessage(e.target.value)}
              onBlur={() => {
                setIsEditing(false);
                if (editedMessage.trim() && editedMessage !== generatedMessage) {
                  setCustomMessage(editedMessage);
                }
              }}
              autoFocus
            />
          ) : (
            <div
              onClick={() => { setIsEditing(true); setEditedMessage(shareMessage); }}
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

      {/* 3. Rotating headline — header always; subheader is a desktop nicety,
          hidden on mobile to keep the share targets above the fold. */}
      <div className="text-center mb-6 sm:mb-4 sm:min-h-[3.5rem]">
        <AnimatePresence mode="wait">
          <motion.div
            key={headlineIndex}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.4, ease: "easeInOut" }}
          >
            <p className="font-author font-bold text-sm text-gray-900 dark:text-white mb-0.5">
              {currentHeadline.header}
            </p>
            <p className="hidden sm:block text-xs text-gray-500 dark:text-gray-400">
              {currentHeadline.subheader}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Referral stats — proof the sharer's links are working. Only shown when
          they have signer stats with something to report. */}
      {signerStats && (signerStats.views_from_shares > 0 || signerStats.signatures_since > 0) && (
        <div className="flex items-center justify-center gap-3 mb-4 sm:mb-3 text-[11px] text-gray-500 dark:text-gray-400">
          {signerStats.views_from_shares > 0 && (
            <span className="inline-flex items-center gap-1">
              <Eye className="w-3 h-3" />
              {signerStats.views_from_shares} {signerStats.views_from_shares === 1 ? "view" : "views"} from your shares
            </span>
          )}
          {signerStats.signatures_since > 0 && (
            <span className="inline-flex items-center gap-1">
              <Users className="w-3 h-3" />
              {signerStats.signatures_since} joined since you
            </span>
          )}
        </div>
      )}

      {/* 4a. Mobile: Spotify-style horizontal scroll with large labeled tiles.
          Order: Copy → Share (native) → Text → X → Instagram → WhatsApp →
          Facebook. The row bleeds to the modal edges so swiping feels native. */}
      <div className="sm:hidden -mx-5 pl-5 mb-2 overflow-x-auto no-scrollbar">
        {/* pr-20 belongs on the inner track, not the scroll container —
            browsers drop the scroll container's padding-right at the end. */}
        <div className="flex items-start gap-5 pb-1 pr-20">
          <MobileShareTile
            onClick={handleCopyLink}
            label={copiedLink ? "Copied" : "Copy"}
            iconClass={cn(
              "transition-colors",
              copiedLink
                ? "bg-green-500 text-white"
                : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200"
            )}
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
          <MobileShareTile
            onClick={() => {
              const text = messageHasUrl ? shareMessage : `${shareMessage}\n\n${shareUrl}`;
              window.location.href = `sms:?body=${encodeURIComponent(text)}`;
            }}
            label="Text"
            iconClass="bg-[#34C759] text-white"
            icon={<MessageCircle className="w-6 h-6 fill-white text-[#34C759]" />}
          />
          <MobileShareTile
            onClick={handleShareToX}
            label="X"
            iconClass="bg-black border border-white/40 text-white"
            icon={
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-6 h-6">
                <path d="M18.244 2H21l-6.552 7.486L22 22h-6.797l-4.93-6.453L4.6 22H1.84l7.02-8.022L1.5 2h6.93l4.46 5.892L18.244 2zm-2.4 18h1.83L7.244 4H5.3l10.544 16z" />
              </svg>
            }
          />
          <MobileShareTile
            onClick={() => {
              const text = messageHasUrl ? shareMessage : `${shareMessage}\n\n${shareUrl}`;
              navigator.clipboard.writeText(text);
              toast({ title: "Copied — paste into Instagram" });
            }}
            label="Instagram"
            iconClass="bg-gradient-to-br from-purple-500 via-pink-500 to-orange-500 text-white"
            icon={<Icon variant="instagram" className="w-6 h-6 text-white" />}
          />
          <MobileShareTile
            onClick={() => {
              const text = messageHasUrl ? shareMessage : `${shareMessage}\n\n${shareUrl}`;
              window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
            }}
            label="WhatsApp"
            iconClass="bg-[#25D366] text-white"
            icon={<Icon variant="whatsapp" className="w-6 h-6 text-white" />}
          />
          <MobileShareTile
            onClick={() => {
              window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, "_blank");
            }}
            label="Facebook"
            iconClass="bg-[#1877F2] text-white"
            icon={<Icon variant="facebook" className="w-6 h-6 text-white" />}
          />
        </div>
      </div>

      {/* 4b. Desktop: compact circle row. Order matches mobile:
          Copy → Share → Text → X → Instagram → WhatsApp → Facebook. */}
      <div className="hidden sm:flex items-center justify-center gap-2 mb-4">
        <button
          onClick={handleCopyLink}
          aria-label={copiedLink ? "Copied" : "Copy link"}
          className={cn(
            "flex items-center justify-center w-10 h-10 rounded-full transition-all",
            copiedLink
              ? "bg-green-500 text-white"
              : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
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
          onClick={() => {
            const text = messageHasUrl ? shareMessage : `${shareMessage}\n\n${shareUrl}`;
            window.location.href = `sms:?body=${encodeURIComponent(text)}`;
          }}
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
            <path d="M18.244 2H21l-6.552 7.486L22 22h-6.797l-4.93-6.453L4.6 22H1.84l7.02-8.022L1.5 2h6.93l4.46 5.892L18.244 2zm-2.4 18h1.83L7.244 4H5.3l10.544 16z" />
          </svg>
        </button>
        <button
          onClick={() => {
            const text = messageHasUrl ? shareMessage : `${shareMessage}\n\n${shareUrl}`;
            navigator.clipboard.writeText(text);
            toast({ title: "Copied — paste into Instagram" });
          }}
          aria-label="Share on Instagram"
          className="flex items-center justify-center w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 via-pink-500 to-orange-500 text-white hover:opacity-90 transition-opacity"
        >
          <Icon variant="instagram" className="w-4 h-4 text-white" />
        </button>
        <button
          onClick={() => {
            const text = messageHasUrl ? shareMessage : `${shareMessage}\n\n${shareUrl}`;
            window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
          }}
          aria-label="Share on WhatsApp"
          className="flex items-center justify-center w-10 h-10 rounded-full bg-[#25D366] text-white hover:bg-[#128C7E] transition-colors"
        >
          <Icon variant="whatsapp" className="w-4 h-4 text-white" />
        </button>
        <button
          onClick={() => {
            window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, "_blank");
          }}
          aria-label="Share on Facebook"
          className="flex items-center justify-center w-10 h-10 rounded-full bg-[#1877F2] text-white hover:bg-[#0D65D9] transition-colors"
        >
          <Icon variant="facebook" className="w-4 h-4 text-white" />
        </button>
      </div>

      {/* 5. Primary CTA + Share later — desktop only. On mobile the share
          tiles row is the CTA, and the header's close X dismisses the modal. */}
      <div className="hidden sm:block">
        <button
          onClick={handleShareToX}
          className="w-full bg-dld-violet text-white font-author font-medium rounded-lg px-4 py-2.5 text-sm active:scale-95 transition-all duration-200 flex items-center justify-center gap-2 mb-2"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-4 h-4 text-white">
            <path d="M18.244 2H21l-6.552 7.486L22 22h-6.797l-4.93-6.453L4.6 22H1.84l7.02-8.022L1.5 2h6.93l4.46 5.892L18.244 2zm-2.4 18h1.83L7.244 4H5.3l10.544 16z" />
          </svg>
          Share on X
        </button>
        <button
          onClick={onDone}
          className="w-full text-center text-gray-500 dark:text-gray-400 text-sm hover:text-gray-700 dark:hover:text-gray-300 transition-colors py-2"
        >
          Share later
        </button>
      </div>
    </div>
  );
}
