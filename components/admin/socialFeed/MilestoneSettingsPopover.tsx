// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

"use client";

import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import { Trophy } from "lucide-react";
import type { CampaignSocialFeedConfig } from "@/interfaces/campaignSocialFeed";

interface Props {
  podcastSlug: string;
  xHandle: string;
  token: string | null;
  config: CampaignSocialFeedConfig;
  onSaved: (c: CampaignSocialFeedConfig) => void;
}

export function MilestoneSettingsPopover({ podcastSlug, xHandle, token, config, onSaved }: Props) {
  const [start, setStart] = useState(String(config.milestoneStart));
  const [interval, setIntervalValue] = useState(String(config.milestoneInterval));
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const r = await fetch("/api/v2/admin/social-feed/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ podcastSlug, xHandle, milestoneStart: Number(start), milestoneInterval: Number(interval) }),
      });
      const json = await r.json();
      if (!r.ok || !json?.success) throw new Error(json?.message || json?.error || "Failed");
      onSaved(json.data);
      toast({ title: "Milestone settings saved" });
    } catch (e: any) {
      toast({ title: "Error", description: e.message || "Failed to save", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm"><Trophy className="h-3.5 w-3.5 mr-1.5" /> Milestones</Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 space-y-3">
        <div><Label htmlFor="ms-start">First milestone</Label><Input id="ms-start" type="number" min={1} value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><Label htmlFor="ms-interval">Interval</Label><Input id="ms-interval" type="number" min={1} value={interval} onChange={(e) => setIntervalValue(e.target.value)} /></div>
        <Button size="sm" className="w-full" onClick={save} disabled={saving}>Save</Button>
      </PopoverContent>
    </Popover>
  );
}