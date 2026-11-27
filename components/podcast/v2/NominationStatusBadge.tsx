"use client";

import React, { useState, useCallback } from "react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2, ExternalLink, Settings2 } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { getFEAccessToken } from "@/utils/auth";
import type { NominationStatus } from "@/interfaces/podcast";

const STATUS_CONFIG: Record<NominationStatus, {
  label: string;
  tooltip: string;
  badgeClass: string;
  dotClass: string;
}> = {
  accepted: {
    label: "Accepted",
    tooltip: "",
    badgeClass: "",
    dotClass: "",
  },
  contacted: {
    label: "Contacted",
    tooltip: "The podcast team has reached out to this guest.",
    badgeClass: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border-blue-200 dark:border-blue-800",
    dotClass: "bg-blue-500",
  },
  scheduled: {
    label: "Scheduled",
    tooltip: "This guest is scheduled to appear on the podcast.",
    badgeClass: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 border-amber-200 dark:border-amber-800",
    dotClass: "bg-amber-500",
  },
  appeared: {
    label: "Appeared",
    tooltip: "This guest has appeared on the podcast!",
    badgeClass: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300 border-green-200 dark:border-green-800",
    dotClass: "bg-green-500",
  },
};

const ALL_STATUSES: NominationStatus[] = ["accepted", "contacted", "scheduled", "appeared"];

interface NominationStatusBadgeProps {
  podcastId: string;
  xHandle: string;
  status: NominationStatus;
  statusUrl?: string | null;
  statusNote?: string | null;
  isAdmin?: boolean;
  onStatusChange?: () => void;
  size?: "sm" | "md";
}

export function NominationStatusBadge({
  podcastId,
  xHandle,
  status,
  statusUrl,
  statusNote,
  isAdmin,
  onStatusChange,
  size = "sm",
}: NominationStatusBadgeProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formStatus, setFormStatus] = useState<NominationStatus>(status);
  const [formUrl, setFormUrl] = useState(statusUrl || "");
  const [formNote, setFormNote] = useState(statusNote || "");

  const config = STATUS_CONFIG[status];

  // Reset form when popover opens
  const handleOpenChange = useCallback((isOpen: boolean) => {
    if (isOpen) {
      setFormStatus(status);
      setFormUrl(statusUrl || "");
      setFormNote(statusNote || "");
    }
    setOpen(isOpen);
  }, [status, statusUrl, statusNote]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      const accessToken = await getFEAccessToken();
      const normalizedHandle = xHandle.toLowerCase().replace(/^@/, "");
      const res = await fetch(
        `/api/v2/podcasts/${podcastId}/nominations/${normalizedHandle}/metadata`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
          },
          body: JSON.stringify({
            nomination_status: formStatus,
            status_url: formUrl.trim() || null,
            status_note: formNote.trim() || null,
          }),
        }
      );

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update status");
      }

      toast({ title: "Status updated", description: `Set to "${STATUS_CONFIG[formStatus].label}"` });
      setOpen(false);
      onStatusChange?.();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }, [podcastId, xHandle, formStatus, formUrl, formNote, onStatusChange]);

  // Admin: show a "set status" trigger even for accepted nominations
  if (isAdmin) {
    const badgeContent = status === "accepted" ? (
      <button className="inline-flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors">
        <Settings2 className="w-3 h-3" />
        <span>Status</span>
      </button>
    ) : (
      <button className="cursor-pointer">
        <Badge
          className={`${config.badgeClass} ${size === "sm" ? "text-[10px] px-1.5 py-0" : "text-xs px-2 py-0.5"} hover:opacity-80 transition-opacity`}
        >
          <span className={`inline-block w-1.5 h-1.5 rounded-full ${config.dotClass} mr-1`} />
          {config.label}
        </Badge>
      </button>
    );

    return (
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          {badgeContent}
        </PopoverTrigger>
        <PopoverContent className="w-72" align="start" onClick={(e) => e.stopPropagation()}>
          <div className="space-y-3">
            <p className="text-sm font-medium text-gray-900 dark:text-white">Update Status</p>

            {/* Status selector */}
            <div className="flex flex-wrap gap-1.5">
              {ALL_STATUSES.map((s) => {
                const sConfig = STATUS_CONFIG[s];
                const isSelected = formStatus === s;
                return (
                  <button
                    key={s}
                    onClick={() => setFormStatus(s)}
                    className={`text-xs px-2.5 py-1 rounded-full border transition-all ${
                      isSelected
                        ? s === "accepted"
                          ? "bg-gray-200 dark:bg-gray-700 border-gray-400 dark:border-gray-500 text-gray-800 dark:text-gray-200"
                          : `${sConfig.badgeClass} ring-1 ring-offset-1 ring-current`
                        : "bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                    }`}
                  >
                    {sConfig.label}
                  </button>
                );
              })}
            </div>

            {/* URL input */}
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">
                Link URL {formStatus === "appeared" && "(e.g. episode)"}
              </label>
              <Input
                value={formUrl}
                onChange={(e) => setFormUrl(e.target.value)}
                placeholder="https://..."
                className="h-8 text-xs"
              />
            </div>

            {/* Note input */}
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">
                Note {formStatus === "contacted" && "(e.g. who contacted)"}
              </label>
              <Input
                value={formNote}
                onChange={(e) => setFormNote(e.target.value)}
                placeholder="Optional note..."
                className="h-8 text-xs"
              />
            </div>

            {/* Save button */}
            <Button
              onClick={handleSave}
              disabled={saving}
              size="sm"
              className="w-full h-8 text-xs"
            >
              {saving ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
              Save
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    );
  }

  // Non-admin: don't render anything for accepted status
  if (status === "accepted") return null;

  // Non-admin display badge
  const badge = (
    <Badge
      className={`${config.badgeClass} ${size === "sm" ? "text-[10px] px-1.5 py-0" : "text-xs px-2 py-0.5"}`}
    >
      <span className={`inline-block w-1.5 h-1.5 rounded-full ${config.dotClass} mr-1`} />
      {config.label}
      {status === "appeared" && statusUrl && (
        <ExternalLink className="w-2.5 h-2.5 ml-1" />
      )}
    </Badge>
  );

  const tooltipText = [config.tooltip, statusNote].filter(Boolean).join(" ");

  // If appeared with URL, wrap in link
  if (status === "appeared" && statusUrl) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <a href={statusUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
            {badge}
          </a>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={5}>
          <p className="max-w-xs text-xs">{tooltipText}</p>
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span>{badge}</span>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={5}>
        <p className="max-w-xs text-xs">{tooltipText}</p>
      </TooltipContent>
    </Tooltip>
  );
}
