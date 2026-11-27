"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X } from "lucide-react";

interface V3ResponsiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  /** Max width class for desktop modal. Default: "max-w-md" */
  maxWidth?: string;
  /** Hide the default header (title + close). Useful when content has its own header. */
  hideHeader?: boolean;
  children: React.ReactNode;
}

export function V3ResponsiveModal({
  isOpen,
  onClose,
  title,
  maxWidth = "max-w-md",
  hideHeader = false,
  children,
}: V3ResponsiveModalProps) {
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
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!portalContainer) return null;

  const header = !hideHeader && (title || true) ? (
    <div className="flex items-center justify-between px-6 pt-5 pb-4 flex-shrink-0">
      {title && (
        <h3 className="font-author text-lg font-bold text-gray-900 dark:text-white">{title}</h3>
      )}
      <button
        onClick={onClose}
        className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-dld-white/[0.05] transition-colors ml-auto"
        aria-label="Close"
      >
        <X className="w-5 h-5 text-gray-500" />
      </button>
    </div>
  ) : null;

  const modalContent = (
    <div className="fixed inset-0 z-[100] flex flex-col">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/40 dark:bg-black/60 dark:backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Desktop Modal */}
      <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          className={`bg-white dark:bg-[#111] rounded-2xl overflow-hidden shadow-2xl border border-gray-200 dark:border-dld-white/10 ${maxWidth} w-full pointer-events-auto relative flex flex-col max-h-[90vh]`}
          onClick={(e) => e.stopPropagation()}
        >
          {header}
          <div className="overflow-y-auto flex-1">{children}</div>
        </motion.div>
      </div>

      {/* Mobile Drawer */}
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-[#111] rounded-t-3xl shadow-2xl border-t border-gray-200 dark:border-dld-white/10 pointer-events-auto max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
        </div>
        {header}
        <div className="overflow-y-auto flex-1 pb-safe">{children}</div>
      </motion.div>
    </div>
  );

  return createPortal(
    <AnimatePresence mode="wait">{isOpen && modalContent}</AnimatePresence>,
    portalContainer
  );
}
