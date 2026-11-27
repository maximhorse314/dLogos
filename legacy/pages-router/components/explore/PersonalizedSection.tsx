"use client";

import { useEffect, useState } from "react";
import { Text } from "@/components/ui/atoms/typography/Text";
import { GlassCard, GoldRingAvatar } from "@/components/v3/V3Primitives";
import { useAuthState } from "@/hooks/useAuthState";
import { generateDisplayName } from "@/utils/utils";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";

interface PendingNomination {
  speaker: { x_handle?: string; first_name?: string; last_name?: string; image_url?: string };
  podcast: { id: string; name: string; image_url?: string; slug: string };
  timestamp: number;
}

export function PersonalizedSection() {
  const { userInfo } = useAuthState();
  const engage = useNominateFlow();
  const [pending, setPending] = useState<PendingNomination | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("dlogos_pending_nomination");
      if (raw) {
        const parsed = JSON.parse(raw) as PendingNomination;
        if (Date.now() - parsed.timestamp < 7 * 24 * 60 * 60 * 1000) {
          setPending(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  if (!userInfo) return null;
  if (!pending) return null;

  const speakerName = generateDisplayName(pending.speaker as any) || pending.speaker.x_handle || "a guest";

  const handleContinue = () => {
    engage.open({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      deferAuthUntilSubmit: true,
      initialSpeaker: pending.speaker as any,
      initialPodcast: pending.podcast as any,
    });
  };

  return (
    <div className="mb-12">
      <Text variant="h4" className="font-bold text-gray-900 dark:text-white mb-4">
        Continue where you left off
      </Text>
      <button
        type="button"
        onClick={handleContinue}
        className="w-full text-left"
      >
        <GlassCard className="p-5 flex items-center gap-4 hover:bg-gray-50 dark:hover:bg-dld-white/[0.04] transition-colors cursor-pointer">
          <GoldRingAvatar
            name={speakerName}
            imageUrl={pending.speaker.image_url || null}
            size="md"
          />
          <div className="flex-1 min-w-0">
            <Text variant="bodyM" className="font-semibold text-gray-900 dark:text-white truncate">
              {speakerName} on {pending.podcast.name}
            </Text>
            <Text variant="bodyXS" className="text-gray-500 dark:text-gray-400">
              You started this nomination — pick up where you left off
            </Text>
          </div>
          <span className="text-dld-violet font-semibold text-sm flex-shrink-0">Continue →</span>
        </GlassCard>
      </button>
      {engage.modal}
    </div>
  );
}
