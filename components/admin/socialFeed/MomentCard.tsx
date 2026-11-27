// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sparkles, Share2, X, Trophy, MessageSquare, Video, Star, Megaphone } from "lucide-react";
import type { SocialMoment, MomentType } from "@/interfaces/campaignSocialFeed";

const ICON: Record<MomentType, typeof Trophy> = {
  milestone: Trophy, comment: MessageSquare, video: Video, catalyst: Star, generic: Megaphone,
};

interface Props {
  moment: SocialMoment;
  onDraft: (m: SocialMoment) => void;
  onMarkShared: (m: SocialMoment) => void;
  onDismiss: (m: SocialMoment) => void;
}

export function MomentCard({ moment, onDraft, onMarkShared, onDismiss }: Props) {
  const Icon = ICON[moment.momentType];
  return (
    <Card className="border-2 hover:border-primary/40 transition-colors">
      <CardContent className="p-4 flex items-start gap-3">
        <div className="h-9 w-9 rounded-md bg-muted flex items-center justify-center flex-shrink-0">
          <Icon className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium truncate">{moment.title}</span>
            {moment.status === "shared" && <Badge className="bg-green-500 text-xs">Shared</Badge>}
            {moment.status === "drafted" && <Badge variant="secondary" className="text-xs">Drafted</Badge>}
          </div>
          {moment.summary && <p className="text-xs text-muted-foreground mt-1 line-clamp-3">{moment.summary}</p>}
          <div className="flex items-center gap-2 mt-3">
            <Button size="sm" onClick={() => onDraft(moment)}>
              <Sparkles className="h-3.5 w-3.5 mr-1.5" /> Draft post
            </Button>
            <Button size="sm" variant="outline" onClick={() => onMarkShared(moment)}>
              <Share2 className="h-3.5 w-3.5 mr-1.5" /> Mark shared
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onDismiss(moment)} aria-label="Dismiss">
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}