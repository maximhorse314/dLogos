"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { X, Check, Calendar, Mail, Link2, Copy } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";

const TEAM_MEMBER = {
  name: "Brian Lowenstein",
  role: "Co-founder",
  imageUrl: "/brian.jpeg",
  calUrl: "https://cal.com/briandlogos/podcast-partner",
};

interface ClaimPodcastModalProps {
  isOpen: boolean;
  onClose: () => void;
  podcastName: string;
}

export function ClaimPodcastModal({
  isOpen,
  onClose,
  podcastName,
}: ClaimPodcastModalProps) {
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const [email, setEmail] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setPortalContainer(document.body);
    }
  }, []);

  useEffect(() => {
    const checkIsMobile = () => setIsMobile(window.innerWidth < 768);
    checkIsMobile();
    window.addEventListener("resize", checkIsMobile);
    return () => window.removeEventListener("resize", checkIsMobile);
  }, []);

  // Prevent body scroll when modal is open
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

  // Handle ESC key
  useEffect(() => {
    const handleEscKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isOpen) {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener("keydown", handleEscKey);
    }
    return () => {
      document.removeEventListener("keydown", handleEscKey);
    };
  }, [isOpen, onClose]);

  const handleEmailSubmit = async () => {
    if (!email.trim()) return;

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      toast({ title: "Invalid email", description: "Please enter a valid email address.", variant: "destructive" });
      return;
    }

    setIsSubmitting(true);
    try {
      const pageUrl = typeof window !== "undefined" ? window.location.href : "";
      const userAgent = typeof window !== "undefined" ? window.navigator.userAgent : "";

      await fetch("/api/v2/feedbacks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: 5,
          comment: `Podcast claim inquiry for "${podcastName}". Contact email: ${email}`,
          pageUrl,
          userAgent,
        }),
      });

      captureEvent("podcast:claim_submitted", { podcastName, method: "email" });
      setIsSubmitted(true);
    } catch {
      toast({ title: "Error", description: "Something went wrong. Please try again.", variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBookCall = () => {
    captureEvent("podcast:claim_cal_opened", { podcastName });
    if (isMobile) {
      window.open(TEAM_MEMBER.calUrl, "_blank");
    }
  };

  if (!isOpen || !portalContainer) return null;

  const calEmbedUrl = `${TEAM_MEMBER.calUrl}?embed=true&layout=month_view&theme=dark`;

  const modalContent = (
    <div className="space-y-5">
      {/* How it works - quick start */}
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Start using dLogos today</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            onClick={() => {
              const url = typeof window !== "undefined" ? window.location.href : "";
              navigator.clipboard.writeText(url).then(() => {
                setLinkCopied(true);
                captureEvent("podcast:claim_copy_link", { podcastName });
                setTimeout(() => setLinkCopied(false), 2000);
              });
            }}
            className="rounded-lg border border-border/60 bg-muted/20 px-3.5 py-3 text-left hover:border-dld-violet/40 hover:bg-dld-violet/5 transition-colors group"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-dld-violet mb-1">Step 1</p>
            <div className="flex items-center gap-1.5">
              {linkCopied ? (
                <>
                  <p className="text-sm font-medium text-emerald-500">Copied!</p>
                  <Check className="h-3 w-3 text-emerald-500" />
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-foreground">Share your page link</p>
                  <Copy className="h-3 w-3 text-muted-foreground group-hover:text-dld-violet transition-colors" />
                </>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">Tap to copy — add it to your bio or mention it on air</p>
          </button>
          <div className="rounded-lg border border-border/60 bg-muted/20 px-3.5 py-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-dld-goldInk mb-1">Step 2</p>
            <p className="text-sm font-medium text-foreground">Fans vote &amp; suggest</p>
            <p className="text-xs text-muted-foreground mt-0.5">Guests, topics, and questions rank by demand</p>
          </div>
          <div className="rounded-lg border border-border/60 bg-muted/20 px-3.5 py-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-500 mb-1">Step 3</p>
            <p className="text-sm font-medium text-foreground">Create with confidence</p>
            <p className="text-xs text-muted-foreground mt-0.5">Engage with superfans and grow your audience</p>
          </div>
        </div>
      </div>

      {/* Divider */}
      <div className="flex items-center gap-3">
        <div className="flex-1 border-t border-border" />
        <span className="text-xs text-muted-foreground">or claim your podcast</span>
        <div className="flex-1 border-t border-border" />
      </div>

      {/* Team member */}
      <div className="flex items-center gap-4">
        <div className="relative w-16 h-16 rounded-full overflow-hidden border-2 border-dld-violet/50 flex-shrink-0">
          <Image
            src={TEAM_MEMBER.imageUrl}
            alt={TEAM_MEMBER.name}
            fill
            className="object-cover"
          />
        </div>
        <div>
          <p className="font-semibold text-foreground text-lg">{TEAM_MEMBER.name}</p>
          <p className="text-sm text-muted-foreground">{TEAM_MEMBER.role} @ dLogos</p>
        </div>
      </div>

      {/* Book a call */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Calendar className="h-4 w-4 text-dld-violet" />
          <h3 className="font-medium text-foreground">Book a call</h3>
        </div>
        {isMobile ? (
          <Button
            onClick={handleBookCall}
            className="w-full bg-dld-violet hover:bg-dld-violet/90 text-white"
          >
            <Calendar className="mr-2 h-4 w-4" />
            Schedule a 30-min call
          </Button>
        ) : (
          <iframe
            src={calEmbedUrl}
            className="w-full border-0 rounded-lg bg-background"
            style={{ height: "450px", minHeight: "400px" }}
            loading="lazy"
            title={`Book a call with ${TEAM_MEMBER.name}`}
            onLoad={() => captureEvent("podcast:claim_cal_opened", { podcastName })}
          />
        )}
      </div>

      {/* Divider */}
      <div className="flex items-center gap-3">
        <div className="flex-1 border-t border-border" />
        <span className="text-xs text-muted-foreground">or</span>
        <div className="flex-1 border-t border-border" />
      </div>

      {/* Email contact */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Mail className="h-4 w-4 text-dld-violet" />
          <h3 className="font-medium text-foreground">Leave your email</h3>
        </div>
        {isSubmitted ? (
          <div className="flex items-center gap-2 text-green-500 py-2">
            <Check className="h-5 w-5" />
            <span className="text-sm font-medium">We&apos;ll be in touch!</span>
          </div>
        ) : (
          <div className="flex gap-2 items-center">
            <Input
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleEmailSubmit()}
              className="flex-1 h-11 text-base"
            />
            <Button
              onClick={handleEmailSubmit}
              disabled={isSubmitting || !email.trim()}
              className="bg-dld-violet hover:bg-dld-violet/90 text-white h-11 px-6"
            >
              {isSubmitting ? "..." : "Send"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );

  // Mobile: bottom drawer
  if (isMobile) {
    return createPortal(
      <AnimatePresence>
        <motion.div
          className="fixed inset-0 bg-black/50 z-[100]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        />
        <motion.div
          className="fixed inset-x-0 bottom-0 z-[100] bg-background rounded-t-2xl shadow-2xl max-h-[85vh] overflow-y-auto"
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
        >
          <div className="flex justify-center pt-3 pb-1">
            <div className="w-10 h-1 bg-muted-foreground/30 rounded-full" />
          </div>
          <div className="flex items-center justify-between px-5 pb-3">
            <h2 className="text-lg font-bold text-foreground">Claim Your Podcast</h2>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="px-5 pb-8">
            {modalContent}
          </div>
        </motion.div>
      </AnimatePresence>,
      portalContainer
    );
  }

  // Desktop: centered modal
  return createPortal(
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      >
        <motion.div
          className="bg-background rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between p-5 border-b border-border">
            <h2 className="text-xl font-bold text-foreground">Claim Your Podcast</h2>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="p-5">
            {modalContent}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    portalContainer
  );
}
