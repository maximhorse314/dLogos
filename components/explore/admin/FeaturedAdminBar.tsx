"use client";

import * as React from "react";
import { Pencil } from "lucide-react";
import { cn } from "@/utils/utils";

interface FeaturedAdminBarProps {
  count: number;
  max: number;
  isOpen: boolean;
  onToggle: () => void;
}

export function FeaturedAdminBar({ count, max, isOpen, onToggle }: FeaturedAdminBarProps) {
  return (
    <div className="flex items-center justify-end mb-3">
      <button
        type="button"
        onClick={onToggle}
        className={cn(
          "inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border",
          isOpen
            ? "bg-dld-violet text-white border-dld-violet"
            : "bg-transparent text-dld-violet border-dld-violet/40 hover:bg-dld-violet/10",
        )}
        aria-pressed={isOpen}
      >
        <Pencil className="w-3.5 h-3.5" />
        {isOpen ? "Close editor" : `Edit featured (${count}/${max})`}
      </button>
    </div>
  );
}
