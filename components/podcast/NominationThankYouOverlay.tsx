import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import Confetti from "react-confetti";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { useImageColors } from "@/hooks/useImageColors";
import { getHighResTwitterAvatar, generateDisplayName } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";
import { estimateBoostReach } from "@/lib/boost/constants";
import type { UserIdentity } from "@/interfaces/petition";
import { Podcast } from "@/interfaces/podcast";

interface NominationThankYouOverlayProps {
  isOpen: boolean;
  onComplete: () => void;
  selectedSpeaker: UserIdentity | null;
  selectedPodcast: Podcast | null;
  /** "vote" (default) shows the +1 vote celebration; "boost" shows a bigger,
   *  gold "thank you for boosting" celebration with the contributed amount. */
  variant?: "vote" | "boost";
  /** Boosted amount in cents — shown as the badge when variant === "boost". */
  boostAmountCents?: number;
}

export function NominationThankYouOverlay({
  isOpen,
  onComplete,
  selectedSpeaker,
  selectedPodcast,
  variant = "vote",
  boostAmountCents = 0,
}: NominationThankYouOverlayProps) {
  const isBoost = variant === "boost";
  const boostUsd = Math.round((boostAmountCents ?? 0) / 100);
  const boostReach = isBoost ? estimateBoostReach(boostUsd) : 0;
  const [windowDimensions, setWindowDimensions] = useState({ width: 0, height: 0 });

  // Extract colors from selected images for confetti
  const speakerColors = useImageColors(selectedSpeaker?.image_url);
  const podcastColors = useImageColors(selectedPodcast?.image_url);

  // Track window dimensions for confetti
  useEffect(() => {
    const updateDimensions = () => {
      setWindowDimensions({ width: window.innerWidth, height: window.innerHeight });
    };
    updateDimensions();
    window.addEventListener("resize", updateDimensions);
    return () => window.removeEventListener("resize", updateDimensions);
  }, []);

  // Handle body scroll lock
  useEffect(() => {
    if (isOpen) {
      const scrollY = window.scrollY;
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
      document.body.style.paddingRight = `${scrollbarWidth}px`;
      document.body.style.overflow = "hidden";

      return () => {
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.paddingRight = "";
        document.body.style.overflow = "";
        window.scrollTo(0, scrollY);
      };
    }
  }, [isOpen]);

  // Auto-complete after showing the thank-you message. `onComplete` is read
  // through a ref so the timer does NOT depend on its identity — the overlay's
  // host (the inline EngageModal on the guest page) re-renders frequently from
  // SWR revalidation, and an `onComplete`-dependent effect would reset the
  // timer on every re-render and never fire (the boost celebration looped
  // forever because its advance relies solely on this timer).
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      onCompleteRef.current?.();
    }, isBoost ? 3200 : 2500);
    return () => clearTimeout(timer);
  }, [isOpen, isBoost]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-b from-gray-900 via-gray-900 to-black"
        >
          {/* Confetti Effect */}
          <Confetti
            width={windowDimensions.width}
            height={windowDimensions.height}
            recycle={false}
            numberOfPieces={isBoost ? 700 : 300}
            gravity={0.15}
            colors={[
              speakerColors.primary,
              speakerColors.secondary,
              podcastColors.primary,
              podcastColors.secondary,
              "#FFFFFF",
              "#FCD34D",
              "#FBBF24",
              "#F59E0B",
            ]}
            confettiSource={{
              x: 0,
              y: 0,
              w: windowDimensions.width,
              h: 10,
            }}
          />

          {/* Thank You Content */}
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.1, opacity: 0 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className="text-center space-y-8 px-4"
          >
            <div className="relative space-y-2">
              <div className={`absolute inset-0 blur-3xl ${isBoost ? "bg-dld-gold2/40" : "bg-dld-gold2/20"}`} />
              <h1 className="relative text-5xl sm:text-6xl md:text-8xl font-black text-white tracking-tight">
                THANK YOU
              </h1>
              <h1
                className={
                  "relative text-5xl sm:text-6xl md:text-8xl font-black tracking-tight " +
                  (isBoost
                    ? "bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent"
                    : "text-white")
                }
              >
                {isBoost ? "FOR BOOSTING!" : "FOR VOTING!"}
              </h1>
            </div>

            {/* Badge — "+1" for a vote, "+$X" for a boost */}
            <motion.div
              initial={{ scale: 0, rotate: -20 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ delay: 0.3, duration: 0.5, type: "spring", bounce: 0.5 }}
              className="flex flex-col items-center justify-center gap-3"
            >
              <div
                className={
                  "flex items-center justify-center rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 shadow-lg shadow-dld-gold2/40 " +
                  (isBoost ? "px-8 py-4" : "px-6 py-3")
                }
              >
                <span className={"font-black text-gray-900 leading-none " + (isBoost ? "text-5xl" : "text-4xl")}>
                  {isBoost ? `+$${boostUsd.toLocaleString()}` : "+1"}
                </span>
              </div>
              {isBoost && (
                <motion.p
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.5, duration: 0.4 }}
                  className="text-base sm:text-lg font-semibold text-dld-goldInk"
                >
                  Reaching ~{boostReach.toLocaleString()} new people 🚀
                </motion.p>
              )}
            </motion.div>

            {/* Speaker + Podcast Preview */}
            {(selectedSpeaker || selectedPodcast) && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5, duration: 0.4 }}
                className="flex items-center justify-center gap-4 mt-8"
              >
                {selectedSpeaker && (
                  <Avatar className="w-16 h-16 ring-2 ring-white/30">
                    <AvatarImage
                      src={getHighResTwitterAvatar(selectedSpeaker.image_url || "") || undefined}
                      alt={generateDisplayName(selectedSpeaker)}
                    />
                    <AvatarFallback className="bg-gradient-to-br from-dld-gold1 to-dld-gold6 text-white font-bold">
                      {generateDisplayName(selectedSpeaker)?.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                )}
                {selectedSpeaker && selectedPodcast && (
                  <BlinkerArrow size="md" direction="right" />
                )}
                {selectedPodcast && selectedPodcast.image_url && (
                  <Image
                    src={imageUrlOr(selectedPodcast.image_url)}
                    alt={selectedPodcast.name || "Podcast"}
                    width={64}
                    height={64}
                    className="w-16 h-16 rounded-xl ring-2 ring-white/30 object-cover"
                    unoptimized
                  />
                )}
              </motion.div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
