import React, { useState, useEffect, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import { Button as ButtonAtom } from "@/components/ui/atoms/button/Button";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/atoms/typography/Text";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import {
  Check,
  Copy,
  Share2,
  Pencil,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { cn, generateDisplayName, generatePodGuestUrl } from "@/utils/utils";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";
import { useImageColors } from "@/hooks/useImageColors";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { useShare } from "@/hooks/useShare";
import { ShareImagePreview } from "@/components/share/ShareImagePreview";
import type { ShareToneId } from "@/lib/share-templates/types";
import { toast } from "@/components/ui/use-toast";
import { motion, AnimatePresence } from "framer-motion";
import { getPodcastShareTag } from "@/components/podcast/v3/universal-share/shareMessageUtils";

const Confetti = dynamic(() => import("react-confetti"), { ssr: false });

// ============================================
// TYPES & CONSTANTS
// ============================================
type ToneType = "casual" | "hype" | "thoughtful" | "data-driven";

const TONES: { id: ToneType; label: string; emoji: string }[] = [
  { id: "casual", label: "Casual", emoji: "💬" },
  { id: "hype", label: "Hype", emoji: "🔥" },
  { id: "thoughtful", label: "Thoughtful", emoji: "🤔" },
  { id: "data-driven", label: "Data", emoji: "📊" },
];

const SHARE_HEADLINES = [
  { header: "Important conversations don't happen by accident", subheader: "Share this with your network and help create a dialogue the culture needs." },
  { header: "Don't let your friends miss this", subheader: "This would be an incredible conversation and everyone should know about it." },
  { header: "Champion dialogue that matters", subheader: "The conversations we amplify shape the culture we create." },
  { header: "Turn your vote into real impact", subheader: "Sharing creates visibility. Visibility creates pressure. Let's make this happen." },
  { header: "One share reaches ~200 people on average", subheader: "Your vote alone = 1 voice. Your vote + 1 share = 200+ potential voices." },
];

interface TopicData {
  id: string;
  title: string;
  has_voted?: boolean;
}

interface RallyStepContentProps {
  selectedSpeaker: UserIdentity | null;
  selectedPodcast: Podcast | null;
  statementsData: TopicData[];
  questionsData: TopicData[];
  mySubmittedTopicIds: Set<string>;
  mySubmittedQuestionIds: Set<string>;
  onShareCompleted: () => void;
  onDone: () => void;
  brand: { origin: string };
  voteComment?: string;
}

export function RallyStepContent({
  selectedSpeaker,
  selectedPodcast,
  statementsData,
  questionsData,
  mySubmittedTopicIds,
  mySubmittedQuestionIds,
  onShareCompleted,
  onDone,
  brand,
  voteComment,
}: RallyStepContentProps) {
  const router = useRouter();

  // ============================================
  // LOCAL STATE
  // ============================================
  const [selectedTone, setSelectedTone] = useState<ToneType>("hype");
  const [rallySelectedTopicIds, setRallySelectedTopicIds] = useState<Set<string>>(new Set());
  const [rallySelectedQuestionIds, setRallySelectedQuestionIds] = useState<Set<string>>(new Set());
  const [customShareMessage, setCustomShareMessage] = useState<string | null>(null);
  const [showWhyItMatters, setShowWhyItMatters] = useState(true);
  const [hasInitializedRally, setHasInitializedRally] = useState(false);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [shareHeadlineIndex, setShareHeadlineIndex] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [rallyCompleted, setRallyCompleted] = useState(false);
  const [selectedParamCode, setSelectedParamCode] = useState<string>("gd");

  // Fix hydration: set random headline after mount (a tick later, not inside the effect)
  useEffect(() => {
    const t = setTimeout(() => setShareHeadlineIndex(Math.floor(Math.random() * SHARE_HEADLINES.length)), 0);
    return () => clearTimeout(t);
  }, []);

  // Auto-rotate share headlines every 5 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setShareHeadlineIndex((prev) => (prev + 1) % SHARE_HEADLINES.length);
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  // ============================================
  // HOOKS (only run when Rally mounts)
  // ============================================
  const speakerColors = useImageColors(selectedSpeaker?.image_url);
  const podcastColors = useImageColors(selectedPodcast?.image_url);
  const { count: nominationVotesCount } = usePodcastNominationVotesCount({
    podcast_id: selectedPodcast?.id,
    x_handle: selectedSpeaker?.x_handle,
  });

  const shareToneId: ShareToneId = selectedTone === "data-driven" ? "rally" : (selectedTone as ShareToneId);

  // ============================================
  // DERIVED DATA
  // ============================================
  const rallyAllTopics = useMemo(() => {
    const upvoted = statementsData.filter(t => t.has_voted).map(t => ({ id: t.id, title: t.title }));
    const submitted = statementsData.filter(t => mySubmittedTopicIds.has(t.id)).map(t => ({ id: t.id, title: t.title }));
    const map = new Map<string, { id: string; title: string }>();
    [...upvoted, ...submitted].forEach(t => map.set(t.id, t));
    return Array.from(map.values());
  }, [statementsData, mySubmittedTopicIds]);

  const rallyAllQuestions = useMemo(() => {
    const upvoted = questionsData.filter(q => q.has_voted).map(q => ({ id: q.id, question: q.title }));
    const submitted = questionsData.filter(q => mySubmittedQuestionIds.has(q.id)).map(q => ({ id: q.id, question: q.title }));
    const map = new Map<string, { id: string; question: string }>();
    [...upvoted, ...submitted].forEach(q => map.set(q.id, q));
    return Array.from(map.values());
  }, [questionsData, mySubmittedQuestionIds]);

  // Initialize selections once the lists arrive (during render, not in an effect)
  if (!hasInitializedRally && rallyAllTopics.length + rallyAllQuestions.length > 0) {
    setRallySelectedTopicIds(new Set(rallyAllTopics.map(t => t.id)));
    setRallySelectedQuestionIds(new Set(rallyAllQuestions.map(q => q.id)));
    setHasInitializedRally(true);
  }

  const commentText = voteComment?.trim() || "";

  const getShareUrl = useCallback(() => {
    if (!selectedPodcast || !selectedSpeaker) return "";
    const guestUrl = generatePodGuestUrl(selectedPodcast.slug, selectedSpeaker.x_handle || "");
    const base = `${brand.origin}${guestUrl || ""}`;
    return selectedParamCode ? `${base}?t=${selectedParamCode}` : base;
  }, [selectedPodcast, selectedSpeaker, brand.origin, selectedParamCode]);

  const generatedShareMessage = useMemo(() => {
    const speakerHandle = selectedSpeaker?.x_handle
      ? `@${selectedSpeaker.x_handle.replace("@", "")}`
      : generateDisplayName(selectedSpeaker ?? undefined);
    const podcastTag = selectedPodcast ? getPodcastShareTag(selectedPodcast) : "";
    const shareUrl = getShareUrl();

    const selectedTopicsList = statementsData.filter(t => rallySelectedTopicIds.has(t.id));
    let topicSnippet = "";
    if (selectedTopicsList.length > 0) {
      topicSnippet = `\n\nTopics I want discussed:\n${selectedTopicsList.map(t => `📌 ${t.title}`).join("\n")}`;
    }

    const selectedQuestionsList = questionsData.filter(q => rallySelectedQuestionIds.has(q.id));
    let questionSnippet = "";
    if (selectedQuestionsList.length > 0) {
      questionSnippet = `\n\nQuestions I want answered:\n${selectedQuestionsList.map(q => `❓ ${q.title}`).join("\n")}`;
    }

    let whySnippet = "";
    if (showWhyItMatters && commentText) {
      whySnippet = `\n\n💡 ${commentText}`;
    }

    const contentSnippet = topicSnippet + questionSnippet + whySnippet;

    switch (selectedTone) {
      case "casual":
        return `Just voted for ${speakerHandle} to appear on ${podcastTag}! 🗳️${contentSnippet}\n\nJoin me in making this happen: ${shareUrl}`;
      case "hype":
        return `🔥 THIS NEEDS TO HAPPEN 🔥\n\n${speakerHandle} on ${podcastTag} would be LEGENDARY!${contentSnippet}\n\nWho's with me? Vote NOW: ${shareUrl}`;
      case "thoughtful":
        return `Imagine the conversation between ${speakerHandle} and ${podcastTag}. The insights would be incredible.${contentSnippet}\n\nI voted to make it happen. Will you join me?\n\n${shareUrl}`;
      case "data-driven":
        return `Analysis: ${speakerHandle} + ${podcastTag} = high-impact potential 📊${contentSnippet}\n\nCast your vote and shape the dialogue: ${shareUrl}`;
      default:
        return `🔥 THIS NEEDS TO HAPPEN 🔥\n\n${speakerHandle} on ${podcastTag} would be LEGENDARY!${contentSnippet}\n\nWho's with me? Vote NOW: ${shareUrl}`;
    }
  }, [selectedSpeaker, selectedPodcast, selectedTone, statementsData, questionsData, rallySelectedTopicIds, rallySelectedQuestionIds, showWhyItMatters, commentText, getShareUrl]);

  const shareMessage = customShareMessage ?? generatedShareMessage;
  const currentHeadline = SHARE_HEADLINES[shareHeadlineIndex] || SHARE_HEADLINES[0];

  // ============================================
  // HANDLERS
  // ============================================
  const toggleRallyTopic = useCallback((topicId: string) => {
    setRallySelectedTopicIds(prev => {
      const s = new Set(prev);
      s.has(topicId) ? s.delete(topicId) : s.add(topicId);
      return s;
    });
    setCustomShareMessage(null);
  }, []);

  const toggleRallyQuestion = useCallback((questionId: string) => {
    setRallySelectedQuestionIds(prev => {
      const s = new Set(prev);
      s.has(questionId) ? s.delete(questionId) : s.add(questionId);
      return s;
    });
    setCustomShareMessage(null);
  }, []);

  const handleSetTone = useCallback((tone: ToneType) => {
    setSelectedTone(tone);
    setCustomShareMessage(null);
  }, []);

  const handleMessageEdit = useCallback((text: string) => {
    setCustomShareMessage(text);
  }, []);

  const handleToneSelect = useCallback((_toneId: ShareToneId, paramCode: string) => {
    setSelectedParamCode(paramCode);
    setCustomShareMessage(null);
  }, []);

  // THE share chokepoint — performs the share AND fires share_v1:guest_share AND
  // writes the durable nomination_shares row. `text` is the message without the
  // URL (the hook appends it per platform).
  const currentShareUrl = getShareUrl();
  const shareTextNoUrl =
    currentShareUrl && shareMessage.includes(currentShareUrl)
      ? shareMessage.replace(currentShareUrl, "").trim()
      : shareMessage;
  const { share, copied, canNativeShare } = useShare({
    target: {
      kind: "guest",
      podcastId: selectedPodcast?.id ?? "unknown",
      nomineeSlug: selectedSpeaker?.slug ?? undefined,
      nomineeXHandle: selectedSpeaker?.x_handle ?? "@unknown",
      podcastName: selectedPodcast?.name ?? undefined,
      podcastSlug: selectedPodcast?.slug ?? undefined,
      nomineeProfileId: selectedSpeaker?.id ?? undefined,
      nomineeName: generateDisplayName(selectedSpeaker ?? undefined) || undefined,
    },
    surface: "nominate_rally",
    url: currentShareUrl,
    text: shareTextNoUrl,
    title: `${generateDisplayName(selectedSpeaker ?? undefined)} on ${selectedPodcast?.name}`,
  });

  // Shares that mark the rally step complete (X / copy / native).
  const completeRally = useCallback(() => {
    setRallyCompleted(true);
    onShareCompleted();
  }, [onShareCompleted]);

  const handleShareToX = useCallback(async () => {
    await share("x");
    completeRally();
    setShowConfetti(true);
    setTimeout(() => setShowConfetti(false), 4000);
    toast({ title: "Opening X...", description: "Share your rally message with your network!" });
  }, [share, completeRally, getShareUrl]);

  const handleCopyLink = useCallback(async () => {
    await share("copy_link");
    completeRally();
    toast({ title: "Copied to clipboard!", description: "Share it anywhere you want" });
  }, [share, completeRally, getShareUrl]);

  const handleNativeShare = useCallback(async () => {
    await share("native");
    completeRally();
  }, [share, completeRally, getShareUrl]);

  const handleShareInstagram = useCallback(async () => {
    await share("instagram");
    toast({ title: "Link copied!", description: "Paste it in your Instagram story or post" });
  }, [share, getShareUrl]);

  const handleShareWhatsApp = useCallback(async () => {
    await share("whatsapp");
  }, [share, getShareUrl]);

  const handleShareFacebook = useCallback(async () => {
    await share("facebook");
  }, [share, getShareUrl]);

  const handleDone = useCallback(() => {
    if (selectedSpeaker && selectedPodcast) {
      localStorage.setItem("dlogos_pending_nomination", JSON.stringify({
        speaker: selectedSpeaker,
        podcast: { id: selectedPodcast.id, name: selectedPodcast.name, image_url: selectedPodcast.image_url, slug: selectedPodcast.slug },
        timestamp: Date.now(),
      }));
      const guestUrl = generatePodGuestUrl(selectedPodcast.slug, selectedSpeaker.x_handle || "");
      if (guestUrl) { router.push(`${guestUrl}?from=nominate`); return; }
    }
    router.push("/podcasts/next");
  }, [selectedSpeaker, selectedPodcast, router]);

  // Confetti dimensions snapshot
  const confettiDimensions = useMemo(() => {
    if (!showConfetti || typeof window === "undefined") return { width: 0, height: 0 };
    return { width: window.innerWidth, height: window.innerHeight };
  }, [showConfetti]);

  // ============================================
  // RENDER
  // ============================================
  return (
    <>
      {/* Confetti */}
      {showConfetti && (
        <Confetti
          width={confettiDimensions.width}
          height={confettiDimensions.height}
          recycle={false}
          numberOfPieces={300}
          gravity={0.2}
          colors={[speakerColors.primary, speakerColors.secondary, podcastColors.primary, podcastColors.secondary, "#FFD700"]}
          style={{ position: "fixed", top: 0, left: 0, zIndex: 100 }}
        />
      )}

      {/* ── Share Card ── */}
      <div className="group/card relative max-w-xl mx-auto">
        {/* Deep gold/purple glow */}
        <div className="absolute -inset-6 rounded-[2rem] pointer-events-none animate-pulse scale-100 group-hover/card:scale-110 group-has-[.share-bar:hover]/card:scale-[1.25] transition-transform duration-700 ease-out" style={{ background: "radial-gradient(ellipse at 30% 50%, rgba(180,130,20,0.45), transparent 70%), radial-gradient(ellipse at 70% 50%, rgba(100,40,180,0.4), transparent 70%)", filter: "blur(32px)" }} />
        <div className="absolute -inset-3 rounded-3xl pointer-events-none scale-100 group-hover/card:scale-105 group-has-[.share-bar:hover]/card:scale-[1.18] transition-transform duration-700 ease-out" style={{ background: "radial-gradient(ellipse at 40% 40%, rgba(160,110,10,0.35), transparent 60%), radial-gradient(ellipse at 65% 60%, rgba(80,20,160,0.3), transparent 60%)", filter: "blur(18px)" }} />

        {/* Outer gradient border */}
        <div className="relative rounded-2xl p-[2px] overflow-hidden">
          <div
            className="absolute inset-[-50%] sm:animate-spin-slow pointer-events-none"
            style={{ background: "conic-gradient(from 0deg, #b8860b 0%, #c9a227 8%, #a88a3a 16%, #8b6cc4 24%, #7c3aed 33%, #9b6ddb 41%, #bfa04a 49%, #daa520 58%, #c9a227 66%, #9070c0 74%, #6d28d9 82%, #a78bfa 90%, #b8860b 100%)", filter: "blur(8px)" }}
          />
          <div className="relative rounded-[14px] bg-white dark:bg-gray-950 overflow-hidden">

            {/* Share image preview */}
            <ShareImagePreview
              podcastSlug={selectedPodcast?.slug || ""}
              podcastId={selectedPodcast?.id}
              xHandle={selectedSpeaker?.x_handle || ""}
              generationData={{
                guestName: generateDisplayName(selectedSpeaker ?? undefined) || "",
                podcastName: selectedPodcast?.name || "",
                voteCount: nominationVotesCount || 0,
                guestImageUrl: selectedSpeaker?.image_url || undefined,
                podcastImageUrl: selectedPodcast?.image_url || undefined,
              }}
              onToneSelect={handleToneSelect}
              className="rounded-none"
            />

            {/* Message body */}
            <div className="group/message px-6 pb-5 pt-3 relative">
              <div className="flex items-center justify-between mb-3 pb-3 border-b border-gray-200 dark:border-gray-800">
                <Text variant="bodyXS" className="text-gray-500 dark:text-gray-400 font-medium">
                  Your message
                </Text>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setIsCustomizeOpen(!isCustomizeOpen)}
                    className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 hover:text-dld-goldInk dark:hover:text-dld-goldInk transition-colors"
                  >
                    Customize
                    {isCustomizeOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Customize dropdown */}
              <AnimatePresence>
                {isCustomizeOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.25, ease: "easeInOut" }}
                    className="overflow-hidden"
                  >
                    <div className="mb-4 pb-4 border-b border-gray-200/50 dark:border-gray-800/50 space-y-4">
                      {/* Tone Selector */}
                      <div>
                        <Text variant="bodyXS" className="text-gray-700 dark:text-gray-300 font-semibold mb-2">Tone</Text>
                        <div className="flex flex-wrap gap-1.5">
                          {TONES.map((tone) => (
                            <button
                              key={tone.id}
                              onClick={() => handleSetTone(tone.id)}
                              className={cn(
                                "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all",
                                selectedTone === tone.id
                                  ? "bg-gradient-to-r from-dld-gold1/20 to-dld-gold3/20 text-dld-goldInk border border-dld-gold2/50 font-semibold shadow-sm shadow-dld-gold2/10"
                                  : "bg-white/5 dark:bg-white/5 text-gray-600 dark:text-gray-400 border border-gray-200/60 dark:border-gray-700/60 hover:border-dld-gold2/30 hover:text-dld-goldInk"
                              )}
                            >
                              <span>{tone.emoji}</span>
                              {tone.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Topics */}
                      {rallyAllTopics.length > 0 && (
                        <div>
                          <Text variant="bodyXS" className="text-gray-700 dark:text-gray-300 font-semibold mb-2">Topics</Text>
                          <div className="flex flex-col gap-1.5">
                            {rallyAllTopics.map((topic) => {
                              const isSelected = rallySelectedTopicIds.has(topic.id);
                              return (
                                <button key={topic.id} onClick={() => toggleRallyTopic(topic.id)} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-all text-left", isSelected ? "bg-amber-500/10 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-400/30" : "bg-white/5 dark:bg-white/5 text-gray-400 dark:text-gray-500 border border-gray-200/40 dark:border-gray-700/40 line-through opacity-60")}>
                                  <span className={cn("w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 transition-colors", isSelected ? "bg-amber-500 border border-amber-500" : "border border-gray-300 dark:border-gray-600")}>{isSelected && <Check className="w-2.5 h-2.5 text-white" />}</span>
                                  {topic.title}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Questions */}
                      {rallyAllQuestions.length > 0 && (
                        <div>
                          <Text variant="bodyXS" className="text-gray-700 dark:text-gray-300 font-semibold mb-2">Questions</Text>
                          <div className="flex flex-col gap-1.5">
                            {rallyAllQuestions.map((question) => {
                              const isSelected = rallySelectedQuestionIds.has(question.id);
                              return (
                                <button key={question.id} onClick={() => toggleRallyQuestion(question.id)} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-all text-left", isSelected ? "bg-dld-violet/10 dark:bg-dld-violet/10 text-dld-violet dark:text-dld-violetLight border border-dld-violet/30" : "bg-white/5 dark:bg-white/5 text-gray-400 dark:text-gray-500 border border-gray-200/40 dark:border-gray-700/40 line-through opacity-60")}>
                                  <span className={cn("w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 transition-colors", isSelected ? "bg-dld-violet border border-dld-violet" : "border border-gray-300 dark:border-gray-600")}>{isSelected && <Check className="w-2.5 h-2.5 text-white" />}</span>
                                  {question.question}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Comment toggle */}
                      {commentText && (
                        <div>
                          <Text variant="bodyXS" className="text-gray-700 dark:text-gray-300 font-semibold mb-2">Your comment</Text>
                          <button onClick={() => { setShowWhyItMatters(!showWhyItMatters); setCustomShareMessage(null); }} className={cn("flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-all text-left", showWhyItMatters ? "bg-dld-violet/10 text-dld-violet dark:text-dld-violetLight border border-dld-violet/30" : "bg-white/5 dark:bg-white/5 text-gray-400 dark:text-gray-500 border border-gray-200/40 dark:border-gray-700/40")}>
                            <span className={cn("w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 transition-colors", showWhyItMatters ? "bg-dld-violet border border-dld-violet" : "border border-gray-300 dark:border-gray-600")}>{showWhyItMatters && <Check className="w-2.5 h-2.5 text-white" />}</span>
                            <span className={cn(!showWhyItMatters && "opacity-60 line-through")}>{commentText}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Editable share message text */}
              <div className="relative">
              <span className="absolute top-0 right-0 flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500 opacity-0 group-hover/message:opacity-100 transition-opacity pointer-events-none z-10">
                <Pencil className="w-3 h-3" />
                Edit
              </span>
              <Textarea
                value={shareMessage}
                onChange={(e) => handleMessageEdit(e.target.value)}
                className="w-full bg-transparent text-gray-900 dark:text-white text-[15px] leading-relaxed resize-none border-none outline-none focus:ring-0 p-0 min-h-0 h-auto overflow-hidden"
                style={{ height: "auto" }}
                onInput={(e) => { const t = e.currentTarget; t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; }}
                ref={(el) => { if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; } }}
                placeholder="Your message"
              />
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* Share Section Heading */}
      <div className="mt-6 text-center relative" style={{ minHeight: "4.5rem" }}>
        <AnimatePresence mode="wait">
          <motion.div
            key={shareHeadlineIndex}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.4, ease: "easeInOut" }}
          >
            <Text variant="h5" className="font-bold text-gray-900 dark:text-white mb-1">{currentHeadline.header}</Text>
            <Text variant="bodyM" className="text-gray-600 dark:text-gray-400">{currentHeadline.subheader}</Text>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Share buttons */}
      <div className="flex items-center justify-center gap-2 mt-6">
        <button onClick={handleCopyLink} className={cn("flex items-center justify-center w-9 h-9 rounded-xl transition-all", copied ? "bg-green-500 text-white scale-110" : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700")} title={copied ? "Copied!" : "Copy link"}>
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
        </button>
        {canNativeShare && (
          <button onClick={handleNativeShare} className="flex items-center justify-center w-9 h-9 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors" title="Share">
            <Share2 className="w-4 h-4" />
          </button>
        )}
        <button onClick={handleShareInstagram} className="flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500 via-pink-500 to-orange-500 text-white hover:opacity-90 transition-opacity" title="Copy link for Instagram">
          <Icon variant="instagram" className="w-4 h-4 text-white" />
        </button>
        <button onClick={handleShareWhatsApp} className="flex items-center justify-center w-9 h-9 rounded-xl bg-[#25D366] text-white hover:bg-[#128C7E] transition-colors" title="Share to WhatsApp">
          <Icon variant="whatsapp" className="w-4 h-4 text-white" />
        </button>
        <button onClick={handleShareFacebook} className="flex items-center justify-center w-9 h-9 rounded-xl bg-[#1877F2] text-white hover:bg-[#0D65D9] transition-colors" title="Share to Facebook">
          <Icon variant="facebook" className="w-4 h-4 text-white" />
        </button>
        <button onClick={handleShareToX} className="flex items-center justify-center w-9 h-9 rounded-xl bg-gray-900 dark:bg-gray-800 hover:opacity-80 transition-opacity" title="Share to X">
          <Icon variant="x" className="w-4 h-4 text-dld-goldInk" />
        </button>
      </div>

      {/* Share to X / Continue */}
      <div className="flex flex-col items-center gap-3 pt-4">
        {rallyCompleted ? (
          <ButtonAtom variant="primary" size="lg" onClick={handleDone} className="min-w-[200px]">
            Continue to Nomination Page
          </ButtonAtom>
        ) : (
          <>
            <ButtonAtom variant="primary" size="lg" onClick={handleShareToX} className="min-w-[200px] flex items-center gap-2">
              <Icon variant="x" className="w-4 h-4 text-white" />
              Share to X
            </ButtonAtom>
            <button onClick={handleDone} className="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors">
              Share later
            </button>
          </>
        )}
      </div>
    </>
  );
}
