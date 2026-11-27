// components/ui/atoms/SeededBadge.tsx
//
// Small pill rendered on list items that were created by the AI seeding
// pipeline (currently: topics with source === 'ai'). Keeps the
// transparent-attribution guarantee visible to end users.

import { Sparkles } from "lucide-react";

export function SeededBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium text-muted-foreground bg-muted/60 ${className}`}
      title="Seeded by dLogos — AI-generated starter content"
    >
      <Sparkles className="h-2.5 w-2.5" />
      Seeded by dLogos
    </span>
  );
}
