"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { Button as DLDButton } from "@/components/ui/atoms/button/Button";
import { Text } from "@/components/ui/atoms/typography/Text";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";
import { cn } from "@/utils/utils";
import { createTopic } from "@/app/_shared/lib/topicsApi";
import { loadTopicSuggestions } from "../../../_lib/actions";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import type { DialogProps } from "./types";

/**
 * "Suggest a topic or question" / "Ask the Host" — the App Router copy of
 * `components/AtomicTopics.tsx` in the one mode this page opens it in
 * (`directCreateMode`, show-level: its unified dialog, same markup and copy).
 * The AI suggestions are `loadTopicSuggestions` (the autoseed service, cached an
 * hour in localStorage under the same key, with the same fallbacks); the topic is
 * `createTopic` (the topics service) without a `type`, so the server classifies it. A
 * new topic refreshes the page so it is in the list. Signed out, the host opens
 * the sign-in dialog instead.
 */

interface Suggestion {
  text: string;
  type: "topic" | "question";
}

const PODCAST_FALLBACK_SUGGESTIONS: Suggestion[] = [
  { text: "What emerging technology will matter most in 5 years?", type: "question" },
  { text: "Underrated ideas that deserve more attention", type: "topic" },
  { text: "What do most experts get wrong about AI?", type: "question" },
];

const CACHE_TTL_MS = 60 * 60 * 1000;

/** The cached suggestions for this show, if fresh (`AtomicTopics`' key: `topic_recs_<podcastId>_podcast`). */
function cachedSuggestions(cacheKey: string): Suggestion[] | null {
  try {
    const cached = window.localStorage.getItem(cacheKey);
    if (!cached) return null;
    const { suggestions, timestamp } = JSON.parse(cached);
    return Date.now() - timestamp < CACHE_TTL_MS && Array.isArray(suggestions) ? suggestions : null;
  } catch {
    return null;
  }
}

export default function SuggestTopicDialog({ data, ctx, onClose }: DialogProps) {
  const router = useRouter();
  const { userSignedIn, userInfo } = useAuthState();
  const podcastId = ctx.podcast.id;
  const cacheKey = `topic_recs_${podcastId}_podcast`;

  const [suggestionText, setSuggestionText] = useState(data.text ?? "");
  const [suggestionReason, setSuggestionReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [recommendations, setRecommendations] = useState<Suggestion[] | null>(() => cachedSuggestions(cacheKey));

  useEffect(() => {
    if (recommendations) return undefined;
    let live = true;
    loadTopicSuggestions(podcastId)
      .then((result) => {
        const suggestions = result.success ? result.data?.suggestions : undefined;
        if (suggestions && suggestions.length > 0) {
          if (live) setRecommendations(suggestions);
          try {
            window.localStorage.setItem(cacheKey, JSON.stringify({ suggestions, timestamp: Date.now() }));
          } catch {
            // Storage full or blocked: the suggestions still show.
          }
        } else if (live) {
          setRecommendations(PODCAST_FALLBACK_SUGGESTIONS);
        }
      })
      .catch(() => live && setRecommendations(PODCAST_FALLBACK_SUGGESTIONS));
    return () => {
      live = false;
    };
    // Once per open: the cached or fetched list stays for the dialog's life.
  }, []);

  const handleSubmit = async () => {
    if (!suggestionText.trim()) return;
    if (!userSignedIn || !userInfo?.id) {
      toast({ title: "Sign in required", description: "Please sign in to suggest topics or questions." });
      return;
    }
    setIsSubmitting(true);
    const newTopic = await createTopic({ podcastId, title: suggestionText.trim(), description: suggestionReason.trim() || undefined, surface: "podcast_page" });
    setIsSubmitting(false);
    if (!newTopic) return;
    const isQuestion = newTopic.type === "question";
    toast({
      title: isQuestion ? "Question submitted!" : "Topic suggested!",
      description: isQuestion ? "Your question has been added to the list." : "Your topic has been added to the list.",
    });
    refreshPage(router);
    onClose();
  };

  const isLoadingRecs = recommendations === null;

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Suggest a Topic or Question</DialogTitle>
            <DialogDescription className="text-sm text-gray-500 dark:text-gray-400">Share what you&apos;d like discussed.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div>
              <Text variant="bodyS" className="mb-2 text-gray-600 dark:text-gray-400">
                What topic or question would you like the podcast to cover?
              </Text>
              <Textarea
                placeholder="e.g., AI Safety & Alignment or What's your biggest regret?"
                value={suggestionText}
                onChange={(e) => setSuggestionText(e.target.value)}
                className="min-h-[80px] bg-gray-50 dark:bg-gray-900"
              />
            </div>

            {isLoadingRecs ? (
              <div className="space-y-2">
                <Text variant="bodyS" className="text-gray-500 dark:text-gray-400">
                  Suggested for you:
                </Text>
                <div className="flex flex-col gap-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="px-3 py-2 rounded-lg border animate-pulse border-gray-200 dark:border-gray-700">
                      <div className="h-4 rounded w-3/4 bg-gray-200 dark:bg-gray-700" />
                    </div>
                  ))}
                </div>
              </div>
            ) : recommendations.length > 0 ? (
              <div className="space-y-2">
                <Text variant="bodyS" className="text-gray-500 dark:text-gray-400">
                  Suggested for you:
                </Text>
                <div className="flex flex-col gap-2">
                  {recommendations.map((rec, i) => (
                    <button
                      key={i}
                      onClick={() => setSuggestionText(rec.text)}
                      className={cn(
                        "px-3 py-2 text-sm rounded-lg border text-left transition-all",
                        "border-gray-200 dark:border-gray-700 hover:border-dld-gold2 hover:bg-dld-gold2/5",
                        suggestionText === rec.text && "border-dld-gold2 bg-dld-gold2/10",
                      )}
                    >
                      <span className="mr-2">{rec.type === "question" ? "?" : "💡"}</span>
                      {rec.text}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Why field — only once the fan has started typing. */}
            <AnimatePresence>
              {suggestionText.trim() && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <Text variant="bodyS" className="mb-2 text-gray-600 dark:text-gray-400">
                    Why do you want this discussed? (optional)
                  </Text>
                  <Textarea
                    placeholder="What makes this important to you?"
                    value={suggestionReason}
                    onChange={(e) => setSuggestionReason(e.target.value)}
                    className="min-h-[60px] bg-gray-50 dark:bg-gray-900"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex flex-col items-center gap-2 pt-2">
              <DLDButton variant="primary" onClick={handleSubmit} disabled={!suggestionText.trim() || isSubmitting} className="w-full">
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Submitting...
                  </>
                ) : (
                  "Submit"
                )}
              </DLDButton>
              <button onClick={onClose} className="text-sm transition-colors text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                Cancel
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <LazyToaster />
    </>
  );
}
