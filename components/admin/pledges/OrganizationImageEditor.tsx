"use client";

import { useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CAUSE_BACKDROP_PRESETS, type CauseBackdropPreset } from "@/constants/causeBackdrops";
import type { OrganizationImageSlot, VerifiedOrganization } from "@/interfaces/pledge";
import { organizationBackdropUrl, organizationLogoUrl } from "@/lib/pledging/organizationLogo";

/**
 * SETTING AN ORGANIZATION'S LOGO FROM THE ADMIN DIRECTORY.
 *
 * every.org supplies the directory's pictures, and for some verified organizations it simply has
 * none — Center for Humane Technology is the one that forced the issue. Those rows render two
 * initials on the fan-facing beneficiary card with nothing an admin could do about it short of
 * editing the database by hand. This is that missing control.
 *
 * TWO WAYS IN, because admins have the mark in two different forms: a file they downloaded or
 * exported, and a URL to a logo already sitting on a CDN. The file path is the DEFAULT and the
 * one to prefer — the route copies those bytes into our own storage, so the picture survives the
 * other site reorganizing. A pasted URL is stored verbatim and is therefore only as durable as
 * whoever hosts it.
 *
 * THE PREVIEW IS THE POINT. What lands here shows up on a page where a fan decides where their
 * money goes, and "did that actually work" is not a question to answer by reloading the admin tab.
 * A chosen file previews from its own data URL (no upload yet), and a pasted URL previews through
 * the SAME resolvers the beneficiary card uses — so a URL that will not render here will not
 * render there either.
 *
 * TWO WELLS, ONE FORM. The card has two pictures — the round mark and the cause photograph behind
 * it — and they are edited here rather than in a second copy of this component, because the choice
 * an admin is making is "which of this organization's two images am I replacing". The wells show
 * what is stored, so the answer to "does this row still need a backdrop?" is the panel itself.
 * Selecting a well switches the accepted types and the size ceiling with it, mirroring the route,
 * and CLEARS whatever was staged: a 5MB photograph is a valid backdrop and an invalid logo, so
 * carrying it across would stage a file the other slot must refuse.
 *
 * PRESETS (backdrop only). Fifteen ready-made backdrops (constants/causeBackdrops.ts). Picking one
 * fetches its file and stages it like a chosen file, so Save copies it into our storage through
 * the same upload path; nothing new reaches the route.
 */

/** Mirrors the route's per-slot allowlist. Rejecting here is a faster no than a round trip. */
interface SlotUi {
  label: string;
  accept: string[];
  maxBytes: number;
  /** Names the accepted set in a refusal, in the same words as the file input's own label. */
  acceptLabel: string;
  tooLarge: string;
  uploadLabel: string;
  urlLabel: (name: string) => string;
  stored: (organization: VerifiedOrganization) => string | null;
}

const SLOT_UI: Record<OrganizationImageSlot, SlotUi> = {
  logo: {
    label: "Logo",
    accept: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"],
    maxBytes: 2 * 1024 * 1024,
    acceptLabel: "a PNG, JPEG, WebP, or SVG",
    tooLarge: "Logos must be under 2MB",
    uploadLabel: "Upload a logo (PNG, JPEG, WebP, or SVG, under 2MB)",
    urlLabel: (name) => `Image URL for ${name}`,
    stored: (organization) => organizationLogoUrl(organization.image_url),
  },
  backdrop: {
    label: "Backdrop",
    // No SVG: this slot is a photograph by design, and a vector here buys nothing while putting a
    // scriptable document on our own origin behind an image the fan never chose to load.
    accept: ["image/png", "image/jpeg", "image/webp"],
    maxBytes: 6 * 1024 * 1024,
    acceptLabel: "a PNG, JPEG, or WebP",
    tooLarge: "Backdrops must be under 6MB",
    uploadLabel: "Upload a backdrop (PNG, JPEG, or WebP, under 6MB)",
    urlLabel: (name) => `Backdrop URL for ${name}`,
    stored: (organization) => organizationBackdropUrl(organization),
  },
};

const SLOT_ORDER: OrganizationImageSlot[] = ["logo", "backdrop"];

export interface OrganizationImageEditorProps {
  organization: VerifiedOrganization;
  onSave: (
    organizationId: string,
    payload: { image_url: string } | { filename: string; data: string; content_type: string },
    slot: OrganizationImageSlot
  ) => Promise<unknown>;
}

export function OrganizationImageEditor({ organization, onSave }: OrganizationImageEditorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [slot, setSlot] = useState<OrganizationImageSlot>("logo");
  const [file, setFile] = useState<{ name: string; type: string; dataUrl: string } | null>(null);
  const [urlValue, setUrlValue] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [presetSlug, setPresetSlug] = useState<string | null>(null);

  const ui = SLOT_UI[slot];
  const pendingUrl = file
    ? file.dataUrl
    : slot === "backdrop"
      ? organizationBackdropUrl({ id: organization.id, backdrop_image_url: urlValue.trim() || null })
      : organizationLogoUrl(urlValue.trim() || null);

  function reset() {
    setFile(null);
    setPresetSlug(null);
    setUrlValue("");
    setError(null);
  }

  function chooseSlot(next: OrganizationImageSlot) {
    if (next === slot) return;
    setSlot(next);
    reset();
  }

  async function handleFileChosen(chosen: File | undefined) {
    if (!chosen) return;
    setError(null);

    if (!ui.accept.includes(chosen.type)) {
      setError(`${chosen.type || "That file"} is not ${ui.acceptLabel}.`);
      return;
    }
    if (chosen.size > ui.maxBytes) {
      setError(`That file is ${(chosen.size / 1024 / 1024).toFixed(1)}MB. ${ui.tooLarge}.`);
      return;
    }

    const dataUrl = await readAsDataUrl(chosen);

    // A pasted URL and a chosen file are mutually exclusive inputs; the file wins the moment
    // one is picked, so the Save button never has to guess which the admin meant.
    setUrlValue("");
    setPresetSlug(null);
    setFile({ name: chosen.name, type: chosen.type, dataUrl });
  }

  async function handlePresetChosen(preset: CauseBackdropPreset) {
    setError(null);
    try {
      const response = await fetch(preset.src);
      if (!response.ok) throw new Error(`preset ${preset.slug}: ${response.status}`);
      const blob = await response.blob();
      const dataUrl = await readAsDataUrl(blob);
      setUrlValue("");
      setPresetSlug(preset.slug);
      setFile({ name: `${preset.slug}.webp`, type: "image/webp", dataUrl });
    } catch (presetError) {
      console.error("[OrganizationImageEditor] preset failed to load", presetError);
      setError("That preset did not load. Try again.");
    }
  }

  async function handleSave() {
    setError(null);
    setIsSaving(true);
    try {
      if (file) {
        await onSave(
          organization.id,
          {
            filename: file.name,
            data: file.dataUrl.slice(file.dataUrl.indexOf(",") + 1),
            content_type: file.type,
          },
          slot
        );
      } else {
        const trimmed = urlValue.trim();
        if (!trimmed) {
          setError("Choose a file or paste an image URL.");
          return;
        }
        await onSave(organization.id, { image_url: trimmed }, slot);
      }
      reset();
      setIsOpen(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "That did not save.");
    } finally {
      setIsSaving(false);
    }
  }

  if (!isOpen) {
    return (
      <Button size="sm" variant="outline" onClick={() => setIsOpen(true)}>
        <ImagePlus className="mr-2 h-3.5 w-3.5" />
        {organization.image_url ? "Replace image" : "Set image"}
      </Button>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-border/50 p-3">
      <div className="flex items-start gap-3" role="group" aria-label={`Image slot for ${organization.name}`}>
        {SLOT_ORDER.map((candidate) => {
          const isActive = candidate === slot;
          const config = SLOT_UI[candidate];
          // The ACTIVE well shows what is about to be saved; the other shows what is stored today,
          // so the panel answers "which of these two is still missing" without a save.
          const wellUrl = isActive ? pendingUrl : config.stored(organization);

          return (
            <button
              key={candidate}
              type="button"
              onClick={() => chooseSlot(candidate)}
              aria-pressed={isActive}
              disabled={isSaving}
              className="flex flex-none flex-col items-center gap-1"
            >
              <span
                className={`flex items-center justify-center overflow-hidden rounded-md border bg-background ${
                  candidate === "backdrop" ? "h-12 w-20" : "h-12 w-12"
                } ${isActive ? "border-primary ring-1 ring-primary" : "border-border/50"}`}
              >
                {wellUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={wellUrl}
                    alt={`${organization.name} ${config.label.toLowerCase()} preview`}
                    className={`h-full w-full ${candidate === "backdrop" ? "object-cover" : "object-contain"}`}
                  />
                ) : (
                  <ImagePlus className="h-4 w-4 text-muted-foreground" />
                )}
              </span>
              <span className={`text-[11px] ${isActive ? "font-medium text-foreground" : "text-muted-foreground"}`}>
                {config.label}
              </span>
            </button>
          );
        })}

        <div className="min-w-0 flex-1 space-y-2">
          <label className="block text-xs font-medium text-muted-foreground" htmlFor={`org-image-file-${slot}-${organization.id}`}>
            {ui.uploadLabel}
          </label>
          <input
            id={`org-image-file-${slot}-${organization.id}`}
            type="file"
            accept={ui.accept.join(",")}
            disabled={isSaving}
            onChange={(event) => void handleFileChosen(event.target.files?.[0])}
            className="block w-full text-xs file:mr-3 file:rounded-md file:border file:border-border/50 file:bg-muted file:px-2 file:py-1 file:text-xs"
          />
          <Input
            value={urlValue}
            disabled={isSaving || Boolean(file)}
            onChange={(event) => setUrlValue(event.target.value)}
            placeholder="…or paste an image URL"
            aria-label={ui.urlLabel(organization.name)}
            className="h-8 text-xs"
          />
        </div>
      </div>

      {slot === "backdrop" && (
        <div role="group" aria-label="Backdrop presets" className="grid grid-cols-5 gap-1.5 sm:grid-cols-8">
          {CAUSE_BACKDROP_PRESETS.map((preset) => {
            const isChosen = presetSlug === preset.slug;
            return (
              <button
                key={preset.slug}
                type="button"
                onClick={() => void handlePresetChosen(preset)}
                disabled={isSaving}
                aria-pressed={isChosen}
                aria-label={`Use the ${preset.label} preset`}
                title={preset.label}
                className={`aspect-[2/1] overflow-hidden rounded border ${
                  isChosen ? "border-primary ring-1 ring-primary" : "border-border/50 hover:border-foreground/40"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preset.src} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            );
          })}
        </div>
      )}

      {file && <p className="text-xs text-muted-foreground">Uploading {file.name}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}

      <div className="flex items-center gap-2">
        <Button size="sm" disabled={isSaving} onClick={() => void handleSave()}>
          {isSaving && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
          Save image
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={isSaving}
          onClick={() => {
            reset();
            setIsOpen(false);
          }}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
