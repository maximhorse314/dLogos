"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/use-toast";
import { Loader2, Plus, Trash2, Upload } from "lucide-react";
import { useAccessToken } from "@/hooks/useAccessToken";
import { useSWRConfig } from "swr";
import { imageUrlOr } from "@/lib/images/renderable";
import type { SponsorTier } from "@/lib/nomination/sponsorTiers";

export interface ManageSponsorsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  /** Any handle form; normalized internally to the canonical lowercase no-@ key. */
  xHandle: string;
  onSaved?: () => void;
}

interface EditableSponsor {
  key: string; // stable react key (server id, or a temp id for new rows)
  id?: string; // server id when persisted
  name: string;
  tier: SponsorTier;
  logo_url: string;
  link: string;
  tagline: string;
  comment: string;
  accent_color: string;
  bg_color: string;
  fg_color: string;
  sort_order: number;
  file: File | null; // newly picked logo (uploaded on save)
  saving: boolean;
}

const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPT = "image/png,image/jpeg,image/webp";
const TIERS: SponsorTier[] = ["gold", "silver", "bronze"];

let tempCounter = 0;

function blankSponsor(): EditableSponsor {
  tempCounter += 1;
  return {
    key: `new-${tempCounter}`,
    name: "",
    tier: "bronze",
    logo_url: "",
    link: "",
    tagline: "",
    comment: "",
    accent_color: "",
    bg_color: "",
    fg_color: "",
    sort_order: 0,
    file: null,
    saving: false,
  };
}

function fromRow(row: Record<string, unknown>): EditableSponsor {
  const meta = (row.metadata as Record<string, unknown> | null) ?? {};
  const tier = String(meta.tier ?? "bronze");
  return {
    key: String(row.id),
    id: String(row.id),
    name: String(row.name ?? ""),
    tier: (tier === "gold" || tier === "silver" || tier === "bronze" ? tier : "bronze") as SponsorTier,
    logo_url: (row.logo_url as string) ?? "",
    link: (row.link as string) ?? "",
    tagline: (row.tagline as string) ?? "",
    comment: (row.comment as string) ?? "",
    accent_color: (row.accent_color as string) ?? "",
    bg_color: (meta.bg_color as string) ?? "",
    fg_color: (meta.fg_color as string) ?? "",
    sort_order: Number(row.sort_order ?? 0),
    file: null,
    saving: false,
  };
}

function previewSrc(sp: EditableSponsor): string | null {
  if (sp.file) return URL.createObjectURL(sp.file);
  if (!sp.logo_url) return null;
  return sp.logo_url.startsWith("/") ? sp.logo_url : imageUrlOr(sp.logo_url);
}

export function ManageSponsorsModal({
  open,
  onOpenChange,
  podcastId,
  xHandle,
  onSaved,
}: ManageSponsorsModalProps) {
  const { accessToken } = useAccessToken();
  const { mutate } = useSWRConfig();

  const handle = xHandle.replace(/^@/, "").toLowerCase();
  const adminUrl = `/api/v2/admin/podcasts/${podcastId}/guests/${encodeURIComponent(handle)}/sponsor`;
  const publicKey = `/api/v2/podcasts/${podcastId}/guests/${encodeURIComponent(handle)}/sponsor`;

  const [sponsors, setSponsors] = useState<EditableSponsor[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await fetch(adminUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      const json = await res.json().catch(() => ({}));
      const rows = Array.isArray(json?.data) ? (json.data as Record<string, unknown>[]) : [];
      setSponsors(rows.map(fromRow));
    } catch {
      toast({ variant: "destructive", title: "Failed to load sponsors" });
    } finally {
      setLoading(false);
    }
  }, [accessToken, adminUrl]);

  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) load();
    wasOpen.current = open;
  }, [open, load]);

  const patch = (key: string, next: Partial<EditableSponsor>) =>
    setSponsors((prev) => prev.map((s) => (s.key === key ? { ...s, ...next } : s)));

  const removeSponsor = async (sp: EditableSponsor) => {
    if (sp.id) {
      if (!accessToken) return;
      try {
        const res = await fetch(`${adminUrl}?sponsorId=${sp.id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) throw new Error();
        toast({ title: "Sponsor removed" });
      } catch {
        toast({ variant: "destructive", title: "Delete failed" });
        return;
      }
    }
    setSponsors((prev) => prev.filter((s) => s.key !== sp.key));
    mutate(publicKey);
    onSaved?.();
  };

  const saveSponsor = async (sp: EditableSponsor) => {
    if (!accessToken) {
      toast({ variant: "destructive", title: "Not authenticated" });
      return;
    }
    if (!sp.name.trim()) {
      toast({ variant: "destructive", title: "Sponsor name is required" });
      return;
    }
    if (sp.file && sp.file.size > MAX_BYTES) {
      toast({ variant: "destructive", title: "Logo too large (max 2MB)" });
      return;
    }
    patch(sp.key, { saving: true });
    try {
      const fd = new FormData();
      if (sp.id) fd.append("id", sp.id);
      fd.append("name", sp.name.trim());
      fd.append("tier", sp.tier);
      fd.append("link", sp.link.trim());
      fd.append("tagline", sp.tagline.trim());
      fd.append("comment", sp.comment.trim());
      fd.append("accent_color", sp.accent_color.trim());
      fd.append("sort_order", String(sp.sort_order || 0));
      const meta: Record<string, string> = {};
      if (sp.bg_color.trim()) meta.bg_color = sp.bg_color.trim();
      if (sp.fg_color.trim()) meta.fg_color = sp.fg_color.trim();
      fd.append("metadata", JSON.stringify(meta));
      if (sp.file) fd.append("logo", sp.file);
      else if (sp.logo_url.trim()) fd.append("logo_url", sp.logo_url.trim());

      const res = await fetch(adminUrl, {
        method: "PUT",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        throw new Error(json?.message || json?.error || "Save failed");
      }
      toast({ title: "Sponsor saved" });
      mutate(publicKey);
      onSaved?.();
      await load();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Save failed",
        description: err instanceof Error ? err.message : "Try again.",
      });
      patch(sp.key, { saving: false });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Manage sponsors</DialogTitle>
        </DialogHeader>

        <p className="text-xs text-muted-foreground">
          Sponsors render in the &quot;Campaign Made Possible By&quot; section and the
          &quot;Presented by&quot; strip (Gold). Tier and sort order control placement.
        </p>

        {loading ? (
          <div className="flex items-center justify-center py-10 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <div className="space-y-4 py-2">
            {sponsors.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No sponsors yet. Add the first one below.
              </p>
            )}

            {sponsors.map((sp) => (
              <SponsorCard
                key={sp.key}
                sponsor={sp}
                onChange={(next) => patch(sp.key, next)}
                onSave={() => saveSponsor(sp)}
                onRemove={() => removeSponsor(sp)}
              />
            ))}

            <Button variant="outline" onClick={() => setSponsors((p) => [...p, blankSponsor()])} className="w-full">
              <Plus className="mr-2 h-4 w-4" />
              Add sponsor
            </Button>
          </div>
        )}

        <div className="flex justify-end pt-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface SponsorCardProps {
  sponsor: EditableSponsor;
  onChange: (next: Partial<EditableSponsor>) => void;
  onSave: () => void;
  onRemove: () => void;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function SponsorCard({ sponsor: sp, onChange, onSave, onRemove }: SponsorCardProps) {
  const src = previewSrc(sp);
  return (
    <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
      <div className="flex items-start gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white ring-1 ring-black/10">
          {src ? (
            <img src={src} alt={sp.name || "logo"} className="h-full w-full object-contain p-1" />
          ) : (
            <span className="text-[10px] font-bold uppercase text-gray-400">Logo</span>
          )}
        </div>
        <div className="grid flex-1 grid-cols-2 gap-2">
          <Field label="Name">
            <Input value={sp.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="Sponsor name" />
          </Field>
          <Field label="Tier">
            <select
              value={sp.tier}
              onChange={(e) => onChange({ tier: e.target.value as SponsorTier })}
              className="h-10 rounded-md border border-input bg-background px-2 text-sm capitalize"
            >
              {TIERS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <Field label="Website URL">
          <Input value={sp.link} onChange={(e) => onChange({ link: e.target.value })} placeholder="https://…" />
        </Field>
        <Field label="Sort order (within tier)">
          <Input
            type="number"
            value={sp.sort_order}
            onChange={(e) => onChange({ sort_order: Number(e.target.value) || 0 })}
          />
        </Field>
        <Field label="Logo image URL">
          <Input value={sp.logo_url} onChange={(e) => onChange({ logo_url: e.target.value })} placeholder="/logos/… or https://…" />
        </Field>
        <Field label="Upload logo (PNG/JPG/WEBP, ≤2MB)">
          <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm text-muted-foreground hover:text-foreground">
            <Upload className="h-3.5 w-3.5" />
            {sp.file ? sp.file.name : "Choose file"}
            <input
              type="file"
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => onChange({ file: e.target.files?.[0] ?? null })}
            />
          </label>
        </Field>
        <Field label="Tagline">
          <Input value={sp.tagline} onChange={(e) => onChange({ tagline: e.target.value })} placeholder="Short descriptor" />
        </Field>
        <Field label="Comment (why they're sponsoring)">
          <Input value={sp.comment} onChange={(e) => onChange({ comment: e.target.value })} placeholder="Shown on Gold/Silver cards" />
        </Field>
        <Field label="Accent color">
          <Input value={sp.accent_color} onChange={(e) => onChange({ accent_color: e.target.value })} placeholder="#RRGGBB" />
        </Field>
        <Field label="Wordmark bg / fg (no logo fallback)">
          <div className="flex gap-2">
            <Input value={sp.bg_color} onChange={(e) => onChange({ bg_color: e.target.value })} placeholder="bg #" />
            <Input value={sp.fg_color} onChange={(e) => onChange({ fg_color: e.target.value })} placeholder="fg #" />
          </div>
        </Field>
      </div>

      <div className="mt-3 flex items-center justify-between">
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex items-center gap-1 text-xs text-red-500 hover:text-red-600"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Remove
        </button>
        <Button size="sm" onClick={onSave} disabled={sp.saving}>
          {sp.saving && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
          Save
        </Button>
      </div>
    </div>
  );
}
