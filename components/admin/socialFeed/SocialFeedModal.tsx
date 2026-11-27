// The campaign social feed (Seeding tab, "Create content" on a nomination row):
// detected moments, AI post copy, and a share card per moment drawn by the
// candidate families (see MomentDraftPanel).

"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Plus, LayoutTemplate } from "lucide-react";
import { useCampaignSocialFeed } from "@/hooks/useCampaignSocialFeed";
import { SocialFeedList } from "./SocialFeedList";
import { MomentDraftPanel } from "./MomentDraftPanel";
import { AddMomentDialog } from "./AddMomentDialog";
import { MilestoneSettingsPopover } from "./MilestoneSettingsPopover";
import type { SocialMoment, MomentStatus } from "@/interfaces/campaignSocialFeed";

export interface SocialFeedTarget {
  podcastSlug: string;
  xHandle: string;
  campaignName: string;
}

type FeedFilter = "active" | "shared" | "dismissed";
const STATUS_FILTERS: { value: FeedFilter; label: string }[] = [
  { value: "active", label: "Active" },     // new + drafted only (server-side)
  { value: "shared", label: "Shared" },
  { value: "dismissed", label: "Dismissed" },
];

export function SocialFeedModal({ target, onClose }: { target: SocialFeedTarget | null; onClose: () => void }) {
  const [status, setStatus] = useState<FeedFilter>("active");
  const [addOpen, setAddOpen] = useState(false);
  const [drafting, setDrafting] = useState<SocialMoment | null>(null);
  const [freeform, setFreeform] = useState(false);

  const open = target !== null;
  const podcastSlug = target?.podcastSlug ?? "";
  const xHandle = target?.xHandle ?? "";

  const { moments, config, isLoading, mutate, patchMoment, token } = useCampaignSocialFeed({ podcastSlug, xHandle, status });

  async function setMomentStatus(m: SocialMoment, next: MomentStatus) {
    await patchMoment({ podcastSlug, xHandle, momentKey: m.momentKey, momentType: m.momentType, status: next });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Social Feed — {target?.campaignName}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setStatus(f.value)}
              className={status === f.value ? "px-3 py-1.5 rounded-md text-sm font-medium bg-purple-600 text-white" : "px-3 py-1.5 rounded-md text-sm font-medium bg-muted text-muted-foreground hover:bg-muted/80"}
            >
              {f.label}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <MilestoneSettingsPopover podcastSlug={podcastSlug} xHandle={xHandle} token={token} config={config} onSaved={() => mutate()} />
            <Button size="sm" variant="outline" onClick={() => setFreeform(true)}><LayoutTemplate className="h-3.5 w-3.5 mr-1.5" /> Create card</Button>
            <Button size="sm" onClick={() => setAddOpen(true)}><Plus className="h-3.5 w-3.5 mr-1.5" /> Add moment</Button>
          </div>
        </div>

        <SocialFeedList
          moments={moments}
          isLoading={isLoading}
          onDraft={(m) => setDrafting(m)}
          onMarkShared={(m) => setMomentStatus(m, "shared")}
          onDismiss={(m) => setMomentStatus(m, "dismissed")}
        />

        <AddMomentDialog open={addOpen} podcastSlug={podcastSlug} xHandle={xHandle} token={token} onOpenChange={setAddOpen} onCreated={() => mutate()} />

        <Dialog open={drafting !== null} onOpenChange={(o) => { if (!o) setDrafting(null); }}>
          <DialogContent className="max-w-3xl">
            <DialogHeader><DialogTitle>Draft post</DialogTitle></DialogHeader>
            {drafting && (
              <MomentDraftPanel
                moment={drafting}
                podcastSlug={podcastSlug}
                xHandle={xHandle}
                token={token}
                onSave={(data) => patchMoment({ podcastSlug, xHandle, momentKey: drafting.momentKey, momentType: drafting.momentType, draftText: data.draftText, cardTemplateId: data.cardTemplateId, cardProps: data.cardProps })}
                onShared={async () => { await setMomentStatus(drafting, "shared"); setDrafting(null); }}
              />
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={freeform} onOpenChange={(o) => { if (!o) setFreeform(false); }}>
          <DialogContent className="max-w-3xl">
            <DialogHeader><DialogTitle>Create a card — {target?.campaignName}</DialogTitle></DialogHeader>
            <p className="text-xs text-muted-foreground -mt-1">Pick a card; it is drawn from this campaign&apos;s data.</p>
            <MomentDraftPanel moment={null} freeform podcastSlug={podcastSlug} xHandle={xHandle} token={token} />
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}