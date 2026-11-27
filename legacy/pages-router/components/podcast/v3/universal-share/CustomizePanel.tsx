"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Pencil, ChevronDown, Check } from "lucide-react";
import type { ToneType } from "./types";
import { TONES } from "./constants";

interface CustomizePanelProps {
  selectedTone: ToneType;
  onToneChange: (tone: ToneType) => void;
  includeVoterCount: boolean;
  includeTopic: boolean;
  includeQuestion: boolean;
  includeWhyItMatters: boolean;
  onToggle: (key: "voterCount" | "topic" | "question" | "whyItMatters") => void;
  voterCount?: number;
  topicPreview?: string;
  questionPreview?: string;
}

export default function CustomizePanel({
  selectedTone,
  onToneChange,
  includeVoterCount,
  includeTopic,
  includeQuestion,
  includeWhyItMatters,
  onToggle,
  voterCount,
  topicPreview,
  questionPreview,
}: CustomizePanelProps) {
  const [isOpen, setIsOpen] = useState(false);

  const toggleItems: Array<{
    key: "voterCount" | "topic" | "question" | "whyItMatters";
    label: string;
    checked: boolean;
    preview?: string;
  }> = [
    {
      key: "voterCount",
      label: "Voter count",
      checked: includeVoterCount,
      preview: voterCount !== undefined ? `${voterCount} votes` : undefined,
    },
    {
      key: "topic",
      label: "Topic",
      checked: includeTopic,
      preview: topicPreview || undefined,
    },
    {
      key: "question",
      label: "Question",
      checked: includeQuestion,
      preview: questionPreview || undefined,
    },
    {
      key: "whyItMatters",
      label: "Why it matters",
      checked: includeWhyItMatters,
    },
  ];

  return (
    <div>
      {/* Toggle button (always visible) */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 hover:border-gray-300 dark:hover:border-dld-white/20 transition-colors w-full"
      >
        <Pencil className="w-3.5 h-3.5 text-dld-goldInk" />
        <span className="text-sm font-medium text-gray-900 dark:text-white">Customize</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-gray-400 dark:text-gray-500 ml-auto transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {/* Expanded panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="overflow-hidden"
          >
            <div className="mt-2 rounded-xl bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-4">
              {/* Tone selector */}
              <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mb-2">Tone</p>
              <div className="flex gap-1.5 mb-4">
                {TONES.map((tone) => (
                  <button
                    key={tone.id}
                    onClick={() => onToneChange(tone.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      selectedTone === tone.id
                        ? "bg-dld-violet/15 text-dld-violet border border-dld-violet/30"
                        : "text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300"
                    }`}
                  >
                    {tone.emoji} {tone.label}
                  </button>
                ))}
              </div>

              {/* Include toggles */}
              <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mb-2">
                Include in message
              </p>
              <div>
                {toggleItems.map((item) => (
                  <div key={item.key} className="flex items-center gap-2.5 py-1.5">
                    {/* Checkbox */}
                    <button
                      onClick={() => onToggle(item.key)}
                      className={
                        item.checked
                          ? "w-4 h-4 rounded border-dld-violet bg-dld-violet/20 flex items-center justify-center cursor-pointer"
                          : "w-4 h-4 rounded border border-gray-300 dark:border-gray-600 cursor-pointer"
                      }
                    >
                      {item.checked && <Check className="w-2.5 h-2.5 text-white" />}
                    </button>

                    {/* Label */}
                    <span className="text-xs text-gray-900 dark:text-white">{item.label}</span>

                    {/* Preview */}
                    {item.preview && (
                      <span className="text-[10px] text-gray-500 dark:text-gray-400 ml-auto max-w-[120px] truncate">
                        {item.preview}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
