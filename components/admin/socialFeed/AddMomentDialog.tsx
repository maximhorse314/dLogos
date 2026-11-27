// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/use-toast";

type Kind = "catalyst" | "generic";

interface Props {
  open: boolean;
  podcastSlug: string;
  xHandle: string;
  token: string | null;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}

export function AddMomentDialog({ open, podcastSlug, xHandle, token, onOpenChange, onCreated }: Props) {
  const [kind, setKind] = useState<Kind>("catalyst");
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [descriptor, setDescriptor] = useState("");
  const [catalystXHandle, setCatalystXHandle] = useState("");
  const [alsoAddToCatalysts, setAlsoAddToCatalysts] = useState(true);
  const [headline, setHeadline] = useState("");
  const [body, setBody] = useState("");

  async function submit() {
    setSaving(true);
    const payload =
      kind === "generic"
        ? { momentType: "generic", podcastSlug, xHandle, headline, body }
        : { momentType: "catalyst", podcastSlug, xHandle, name, descriptor: descriptor || undefined, catalystXHandle: catalystXHandle || undefined, alsoAddToCatalysts };
    try {
      const r = await fetch("/api/v2/admin/social-feed/moments", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(payload),
      });
      const json = await r.json();
      if (!r.ok || !json?.success) throw new Error(json?.message || json?.error || "Failed");
      toast({ title: "Moment added" });
      onCreated();
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: "Error", description: e.message || "Failed to add moment", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add moment</DialogTitle></DialogHeader>
        <div className="flex gap-2">
          <Button size="sm" variant={kind === "catalyst" ? "default" : "outline"} onClick={() => setKind("catalyst")}>Catalyst / Sponsor</Button>
          <Button size="sm" variant={kind === "generic" ? "default" : "outline"} onClick={() => setKind("generic")}>Announcement</Button>
        </div>

        {kind === "catalyst" ? (
          <div className="space-y-3">
            <div><Label htmlFor="cat-name">Name</Label><Input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Balaji Srinivasan" /></div>
            <div><Label htmlFor="cat-desc">Descriptor</Label><Input id="cat-desc" value={descriptor} onChange={(e) => setDescriptor(e.target.value)} placeholder="Investor / Sponsor" /></div>
            <div><Label htmlFor="cat-handle">X handle (optional)</Label><Input id="cat-handle" value={catalystXHandle} onChange={(e) => setCatalystXHandle(e.target.value)} placeholder="@balajis" /></div>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={alsoAddToCatalysts} onCheckedChange={(v) => setAlsoAddToCatalysts(!!v)} /> Also add to the campaign&apos;s Key Catalysts section</label>
          </div>
        ) : (
          <div className="space-y-3">
            <div><Label htmlFor="gen-headline">Headline</Label><Input id="gen-headline" value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Featured in TechCrunch" /></div>
            <div><Label htmlFor="gen-body">Body</Label><Textarea id="gen-body" value={body} onChange={(e) => setBody(e.target.value)} rows={3} /></div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>Add moment</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}