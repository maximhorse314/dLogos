"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";

/**
 * The centred modal on desktop, bottom drawer on mobile — the App Router copy
 * of `components/v3/V3ResponsiveModal.tsx` (same markup, classes, motion, body
 * scroll lock and Escape). Only ever loaded inside a lazily loaded dialog
 * chunk; the portal waits for the client instead of a `mounted` state flag.
 */

const noop = () => () => {};
const onClient = () => true;
const onServer = () => false;

export function ResponsiveModal({
  isOpen,
  onClose,
  title,
  maxWidth = "max-w-md",
  hideHeader = false,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  /** Max width class for the desktop modal. */
  maxWidth?: string;
  /** Hide the default header (title + close), for content with its own. */
  hideHeader?: boolean;
  children: ReactNode;
}) {
  const client = useSyncExternalStore(noop, onClient, onServer);

  useEffect(() => {
    if (!isOpen) return undefined;
    const scrollY = window.scrollY;
    const body = document.body.style;
    body.position = "fixed";
    body.top = `-${scrollY}px`;
    body.width = "100%";
    body.overflow = "hidden";
    return () => {
      body.position = "";
      body.top = "";
      body.width = "";
      body.overflow = "";
      window.scrollTo(0, scrollY);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!client) return null;

  const header = hideHeader ? null : (
    <div className="flex items-center justify-between px-6 pt-5 pb-4 flex-shrink-0">
      {title && <h3 className="font-author text-lg font-bold text-gray-900 dark:text-white">{title}</h3>}
      <button
        onClick={onClose}
        className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-dld-white/[0.05] transition-colors ml-auto"
        aria-label="Close"
      >
        <X className="w-5 h-5 text-gray-500" />
      </button>
    </div>
  );

  const modal = (
    <div className="fixed inset-0 z-[100] flex flex-col">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/40 dark:bg-black/60 dark:backdrop-blur-sm"
        onClick={onClose}
      />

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

      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-[#111] rounded-t-3xl shadow-2xl border-t border-gray-200 dark:border-dld-white/10 pointer-events-auto max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
        </div>
        {header}
        <div className="overflow-y-auto flex-1 pb-safe">{children}</div>
      </motion.div>
    </div>
  );

  return createPortal(<AnimatePresence mode="wait">{isOpen && modal}</AnimatePresence>, document.body);
}
