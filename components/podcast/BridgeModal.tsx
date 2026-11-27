import React, { useState, useEffect } from "react";
import Image from "next/image";
import Confetti from "react-confetti";
import { X, ArrowRight } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button as ButtonAtom } from "@/components/ui/atoms/button/Button";
import { Text } from "@/components/ui/atoms/typography/Text";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { GoldRingAvatar, PodcastGradientBorder } from "@/components/v3";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { useImageColors } from "@/hooks/useImageColors";
import { getHighResTwitterAvatar, generateDisplayName, formatNumber } from "@/utils/utils";
import type { UserIdentity } from "@/interfaces/petition";

interface BridgeModalPodcast {
  id?: string;
  name: string;
  image_url?: string;
  slug?: string;
}

interface BridgeModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedSpeaker: UserIdentity | null;
  selectedPodcast: BridgeModalPodcast | null;
  /** Recent backers to preview as hexagon avatars (first ~3-5 shown). */
  voters?: UserIdentity[];
  /** Total number of backers (used for "+ N others" label). */
  totalVoters?: number;
  /** Displayed in the explore stats list. */
  voteCount?: number;
  /** Dollar amount pledged so far. */
  pledgedAmount?: number;
  /** Number of submitted questions. */
  questionCount?: number;
  /** Number of submitted topics/statements. */
  topicCount?: number;
}

function getInitials(identity: UserIdentity): string {
  const name = generateDisplayName(identity) || identity.x_handle || "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function BridgeModal({
  isOpen,
  onClose,
  selectedSpeaker,
  selectedPodcast,
  voters,
  totalVoters,
  voteCount,
  pledgedAmount,
  questionCount,
  topicCount,
}: BridgeModalProps) {
  const [showConfetti, setShowConfetti] = useState(false);
  const [windowDimensions, setWindowDimensions] = useState({ width: 0, height: 0 });

  const speakerColors = useImageColors(selectedSpeaker?.image_url);
  const podcastColors = useImageColors(selectedPodcast?.image_url);

  // Window dimensions for confetti
  useEffect(() => {
    const updateDimensions = () => {
      setWindowDimensions({ width: window.innerWidth, height: window.innerHeight });
    };
    updateDimensions();
    window.addEventListener("resize", updateDimensions);
    return () => window.removeEventListener("resize", updateDimensions);
  }, []);

  // Confetti + body scroll lock on open
  useEffect(() => {
    if (isOpen) {
      setShowConfetti(true);
      const timer = setTimeout(() => setShowConfetti(false), 5000);

      // Lock body scroll
      const scrollY = window.scrollY;
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";

      return () => {
        clearTimeout(timer);
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        window.scrollTo(0, scrollY);
      };
    }
  }, [isOpen]);

  const previewVoters = (voters || []).slice(0, 3);
  const extraVoters = Math.max(
    0,
    (totalVoters ?? voters?.length ?? 0) - previewVoters.length
  );
  const podcastFirstName = selectedPodcast?.name?.split(/\s+/)[0] || "them";

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-50"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {/* Backdrop */}
          <motion.div
            className="absolute inset-0 bg-black/60 backdrop-blur-md"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          {/* Confetti */}
          {showConfetti && (
            <Confetti
              width={windowDimensions.width}
              height={windowDimensions.height}
              recycle={false}
              numberOfPieces={200}
              gravity={0.15}
              colors={[
                speakerColors.primary,
                speakerColors.secondary,
                podcastColors.primary,
                podcastColors.secondary,
                "#FCD34D",
                "#FBBF24",
                "#F59E0B",
              ]}
              confettiSource={{ x: 0, y: 0, w: windowDimensions.width, h: 10 }}
            />
          )}

          {/* Modal Content */}
          <div className="relative flex items-center justify-center min-h-screen p-4" onClick={onClose}>
            <motion.div
              className="relative bg-white dark:bg-gray-950 rounded-2xl max-w-lg sm:max-w-xl md:max-w-2xl w-full p-6 sm:p-8 max-h-[90vh] overflow-y-auto border border-gray-200 dark:border-gray-800 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
            >
              {/* Close button */}
              <button
                onClick={onClose}
                className="absolute top-4 right-4 p-1.5 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors z-10"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Header */}
              <div className="text-center mb-6 pr-6">
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-gray-900 dark:text-white mb-2 leading-tight">
                  You&apos;re shaping this conversation{" "}
                  <span className="inline-block align-middle">💪</span>
                </h2>
                <Text variant="bodyM" className="text-gray-500 dark:text-gray-400">
                  Your vote, topics, and shares are now part of the signal hosts see when deciding what to book next.
                </Text>
              </div>

              {/* Nomination Card: Speaker → Podcast */}
              {selectedSpeaker && selectedPodcast && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                  className="flex items-start justify-center gap-4 pt-2 pb-1"
                >
                  {/* Speaker with gold ring */}
                  <div className="flex flex-col items-center gap-2 w-[120px]">
                    <GoldRingAvatar
                      name={generateDisplayName(selectedSpeaker)}
                      imageUrl={getHighResTwitterAvatar(selectedSpeaker.image_url || "") || undefined}
                      size="xl"
                    />
                    <Text variant="bodyS" className="font-semibold text-gray-900 dark:text-white text-center line-clamp-2">
                      {generateDisplayName(selectedSpeaker)}
                    </Text>
                  </div>

                  <BlinkerArrow size="sm" duration={4000} className="shrink-0 mt-6" />

                  {/* Podcast with purple gradient border */}
                  <div className="flex flex-col items-center gap-2 w-[120px]">
                    <PodcastGradientBorder>
                      {selectedPodcast.image_url ? (
                        <Image
                          src={selectedPodcast.image_url}
                          alt={selectedPodcast.name}
                          width={64}
                          height={64}
                          className="w-14 h-14 rounded-lg object-cover"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-lg bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-lg font-bold text-gray-500">
                          {selectedPodcast.name?.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </PodcastGradientBorder>
                    <Text variant="bodyS" className="font-semibold text-gray-900 dark:text-white text-center line-clamp-2">
                      {selectedPodcast.name}
                    </Text>
                  </div>
                </motion.div>
              )}

              {/* Hexagon fans row */}
              {previewVoters.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 }}
                  className="flex flex-col items-center gap-0.5 -mt-3 mb-3"
                >
                  <div className="flex items-center -space-x-2">
                    {previewVoters.map((voter, idx) => (
                      <HexagonVoterAvatar
                        key={voter.id || voter.x_handle || idx}
                        src={getHighResTwitterAvatar(voter.image_url || "") || voter.image_url}
                        alt={generateDisplayName(voter) || "Backer"}
                        initials={getInitials(voter)}
                        size="md"
                      />
                    ))}
                  </div>
                  {extraVoters > 0 && (
                    <Text variant="bodyXS" className="text-gray-500 dark:text-gray-400">
                      + {formatNumber(extraVoters)} others
                    </Text>
                  )}
                </motion.div>
              )}

              {/* What next? */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 }}
                className="mt-2"
              >
                <Text variant="h5" className="text-gray-900 dark:text-white mb-3 font-bold">
                  What next?
                </Text>

                <div className="space-y-3">
                  <div className="flex gap-3">
                    <span aria-hidden className="text-lg leading-6 shrink-0">🔔</span>
                    <Text variant="bodyS" className="text-gray-800 dark:text-gray-200 leading-relaxed">
                      <span className="font-semibold">We&apos;ll notify you</span> when this nomination hits milestones and when the episode gets published.{" "}
                      <span className="text-gray-500 dark:text-gray-400">(You can manage notifications for this nomination anytime.)</span>
                    </Text>
                  </div>

                  <div className="flex gap-3">
                    <span aria-hidden className="text-lg leading-6 shrink-0">⚡</span>
                    <Text variant="bodyS" className="text-gray-800 dark:text-gray-200 leading-relaxed">
                      <span className="font-semibold">Keep rallying others</span> and help curate the campaign page to make it even harder for {podcastFirstName} to ignore.
                    </Text>
                  </div>

                  <div className="flex gap-3">
                    <span aria-hidden className="text-lg leading-6 shrink-0">🏞️</span>
                    <div className="flex-1">
                      <Text variant="bodyS" className="text-gray-800 dark:text-gray-200 font-semibold">
                        Explore the conversation
                      </Text>
                      <ul className="mt-1 ml-4 list-disc space-y-0.5 text-gray-600 dark:text-gray-400 text-sm">
                        {typeof voteCount === "number" && (
                          <li>{formatNumber(voteCount)} votes</li>
                        )}
                        {typeof pledgedAmount === "number" && pledgedAmount > 0 && (
                          <li>${formatNumber(pledgedAmount)} pledged</li>
                        )}
                        {typeof questionCount === "number" && questionCount > 0 && (
                          <li>{formatNumber(questionCount)} questions fans want asked</li>
                        )}
                        {typeof topicCount === "number" && topicCount > 0 && (
                          <li>{formatNumber(topicCount)} topics fans want covered</li>
                        )}
                        <li>See who else is backing this</li>
                        <li>and more...</li>
                      </ul>
                    </div>
                  </div>
                </div>
              </motion.div>

              {/* CTA */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.8 }}
                className="flex justify-center mt-6"
              >
                <ButtonAtom
                  variant="primary"
                  size="lg"
                  onClick={onClose}
                  className="gap-2"
                >
                  See what&apos;s happening
                  <ArrowRight className="w-5 h-5" />
                </ButtonAtom>
              </motion.div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
