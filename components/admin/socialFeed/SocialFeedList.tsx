// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

"use client";

import { useEffect, useState } from "react";
import { MomentCard } from "./MomentCard";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { SocialMoment } from "@/interfaces/campaignSocialFeed";

const PAGE_SIZE = 6;

interface Props {
  moments: SocialMoment[];
  isLoading: boolean;
  onDraft: (m: SocialMoment) => void;
  onMarkShared: (m: SocialMoment) => void;
  onDismiss: (m: SocialMoment) => void;
}

export function SocialFeedList({ moments, isLoading, onDraft, onMarkShared, onDismiss }: Props) {
  const [visible, setVisible] = useState(PAGE_SIZE);

  // Reset paging when the underlying set changes (e.g. a status-filter switch).
  const signature = `${moments.length}:${moments[0]?.momentKey ?? ""}`;
  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [signature]);

  if (isLoading && moments.length === 0) {
    return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 w-full" />)}</div>;
  }
  if (moments.length === 0) {
    return <div className="text-center py-12 text-sm text-muted-foreground">No moments yet. Add one, or check back as the campaign grows.</div>;
  }

  const shown = moments.slice(0, visible);
  const remaining = moments.length - shown.length;

  return (
    <div className="space-y-3">
      {shown.map((m) => (
        <MomentCard key={m.momentKey} moment={m} onDraft={onDraft} onMarkShared={onMarkShared} onDismiss={onDismiss} />
      ))}
      {remaining > 0 && (
        <div className="flex justify-center pt-1">
          <Button variant="outline" size="sm" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
            Load {Math.min(PAGE_SIZE, remaining)} more · {remaining} left
          </Button>
        </div>
      )}
    </div>
  );
}