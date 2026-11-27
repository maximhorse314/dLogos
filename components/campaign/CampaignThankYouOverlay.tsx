"use client";

import { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface CampaignThankYouOverlayProps {
  isOpen: boolean;
  onComplete: () => void;
  firstName?: string;
}

export function CampaignThankYouOverlay({
  isOpen,
  onComplete,
  firstName,
}: CampaignThankYouOverlayProps) {
  // Handle scroll lock - AppShell-aware
  useEffect(() => {
    if (isOpen) {
      // Check if we're inside the AppShell (desktop with logged-in user)
      const isInsideAppShell = document.body.hasAttribute("app-shell-enabled");

      if (isInsideAppShell) {
        // Inside AppShell: just hide overflow on the main scroll container
        const mainContainer = document.querySelector("[data-app-shell-main]") as HTMLElement;
        if (mainContainer) {
          mainContainer.style.overflow = "hidden";
        }
        return () => {
          if (mainContainer) {
            mainContainer.style.overflow = "";
          }
        };
      } else {
        // Outside AppShell: use traditional body scroll lock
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
    }
  }, [isOpen]);

  // Auto-complete after 2 seconds
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        onComplete();
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [isOpen, onComplete]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-b from-purple-900 via-purple-950 to-gray-950"
        >
          {/* Thank You Content */}
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.1, opacity: 0 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className="text-center space-y-6 px-4 pt-safe pb-safe"
          >
            {/* Main Text */}
            <div className="relative space-y-1">
              <div className="absolute inset-0 bg-purple-500/20 blur-3xl" />
              <h1 className="font-author relative text-4xl sm:text-5xl md:text-7xl font-black text-white tracking-tight">
                Thank you{firstName ? `, ${firstName}` : ""}!
              </h1>
            </div>

            {/* +1 Badge with Animation */}
            <motion.div
              initial={{ scale: 0, rotate: -20 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ delay: 0.3, duration: 0.5, type: "spring", bounce: 0.5 }}
              className="flex items-center justify-center"
            >
              <div className="flex items-center gap-2 px-5 py-2 rounded-full bg-gradient-to-r from-purple-500 via-purple-400 to-purple-500 shadow-lg shadow-purple-500/30">
                <span className="font-author text-3xl sm:text-4xl font-bold text-white">+1</span>
              </div>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
