import { AlertTriangle, CheckCircle2, HelpCircle } from "lucide-react";
import type { EpisodeClaimVerdict } from "@/services/episodes";

/** A fact-checked claim's verdict as every episode surface draws it: its label, icon and tone. */
// Semantic status colours (green = verified / amber = needs context / rose = disputed). unslop-ignore
export const VERDICT: Record<EpisodeClaimVerdict, { label: string; icon: React.ComponentType<{ className?: string }>; tone: string }> = {
  verified: { label: "Verified", icon: CheckCircle2, tone: "text-emerald-600 dark:text-emerald-400" },
  context: { label: "Needs context", icon: HelpCircle, tone: "text-amber-600 dark:text-amber-400" },
  disputed: { label: "Disputed", icon: AlertTriangle, tone: "text-rose-600 dark:text-rose-400" },
};

export const VERDICT_ORDER: EpisodeClaimVerdict[] = ["verified", "context", "disputed"];
