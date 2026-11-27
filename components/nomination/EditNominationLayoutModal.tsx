"use client";

/**
 * @deprecated Phase D — superseded by the Page-Layout card inside
 * components/admin/manage/ManageModal/ManageModal.tsx. Slated for removal once the
 * Manage modal is proven (see docs/tech-debt.md → "Remove superseded code once Manage modal is proven").
 */

import { useState } from "react";
import { ChevronUp, ChevronDown } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/atoms/button/Button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { getFEAccessToken } from "@/utils/auth";
import {
  DEFAULT_NOMINATION_SECTIONS,
  DEFAULT_ACTIVITY_FEED_SPEED,
  SECTION_LABELS,
  type NominationSectionId,
  type NominationPageSection,
  type NominationPageConfig,
} from "@/lib/nomination/sections";

// Re-export for back-compat with consumers importing these from the modal.
export {
  DEFAULT_NOMINATION_SECTIONS,
  DEFAULT_ACTIVITY_FEED_SPEED,
  SECTION_LABELS,
};
export type { NominationSectionId, NominationPageSection, NominationPageConfig };

// ============================================================================
// EditNominationLayoutModal
// Admin-facing modal for reordering and toggling nomination page sections.
// Mirrors EditPageLayoutModal but targets podcast_nomination_metadata.page_config.
// ============================================================================

// IDs that always render at the top of the modal list and cannot be reordered.
// These control toggle-only renders (the rotating hero carousel, stats pulse
// card, and activity chiron) — their `order` field has no effect on the public
// page.
const NON_REORDERABLE_IDS: NominationSectionId[] = [
  "topics_carousel",
  "stats",
  "activity_chiron",
  "hero_speaker_overlay",
];

// IDs present in the data shape but hidden from the admin modal UI. The
// section still renders via the page's section-render switch — we just don't
// expose a toggle for it (the section is always present and self-handles
// empty states). Reorder logic skips past these so visible chevron clicks
// always produce visible movement.
const HIDDEN_FROM_MODAL: NominationSectionId[] = ["saying"];

const ALL_SECTION_IDS: NominationSectionId[] = DEFAULT_NOMINATION_SECTIONS.map(
  (s) => s.id
);

interface EditNominationLayoutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  xHandle: string;
  initialConfig?: NominationPageConfig | null;
  onSaved?: (config: NominationPageConfig) => void;
}

export function EditNominationLayoutModal({
  open,
  onOpenChange,
  podcastId,
  xHandle,
  initialConfig,
  onSaved,
}: EditNominationLayoutModalProps) {
  const initialSections = (): NominationPageSection[] => {
    const saved = initialConfig?.sections;

    // Build a map of saved entries we recognize, keyed by id, preserving their
    // saved `visible` value but ignoring saved `order` (we re-derive order so
    // pinned sections always sit at the top).
    const savedById = new Map<NominationSectionId, NominationPageSection>();
    if (saved?.length) {
      for (const s of saved) {
        if (ALL_SECTION_IDS.includes(s.id)) savedById.set(s.id, s);
      }
    }

    // Pinned (non-reorderable) sections always come first, in fixed order.
    const pinned: NominationPageSection[] = NON_REORDERABLE_IDS.map((id, i) => {
      const def = DEFAULT_NOMINATION_SECTIONS.find((d) => d.id === id);
      const fromSaved = savedById.get(id);
      return {
        id,
        visible: fromSaved?.visible ?? def?.visible ?? true,
        order: i + 1,
      };
    });

    // Reorderable sections come after, preserving their saved relative order
    // when present, otherwise falling back to DEFAULT_NOMINATION_SECTIONS order.
    const reorderableIds = ALL_SECTION_IDS.filter(
      (id) => !NON_REORDERABLE_IDS.includes(id),
    );
    const reorderable: NominationPageSection[] = reorderableIds
      .map((id) => {
        const fromSaved = savedById.get(id);
        const def = DEFAULT_NOMINATION_SECTIONS.find((d) => d.id === id);
        return {
          id,
          visible: fromSaved?.visible ?? def?.visible ?? true,
          // Use saved order if present; else fall back to DEFAULT order. We'll
          // re-base below so order numbers are sequential after the pinned set.
          order: fromSaved?.order ?? def?.order ?? 999,
        };
      })
      .sort((a, b) => a.order - b.order)
      .map((s, i) => ({ ...s, order: pinned.length + i + 1 }));

    return [...pinned, ...reorderable];
  };

  const [sections, setSections] = useState<NominationPageSection[]>(initialSections);
  const [activityFeedSpeed, setActivityFeedSpeed] = useState<number>(
    initialConfig?.activity_feed_speed ?? DEFAULT_ACTIVITY_FEED_SPEED
  );
  const [saving, setSaving] = useState(false);

  // Find the index of the nearest sibling in the given direction whose id is
  // NOT hidden from the modal — used to skip over hidden rows when reordering.
  const visibleSiblingIndex = (from: number, direction: "up" | "down"): number => {
    let i = direction === "up" ? from - 1 : from + 1;
    while (i >= 0 && i < sections.length) {
      if (!HIDDEN_FROM_MODAL.includes(sections[i].id)) return i;
      i = direction === "up" ? i - 1 : i + 1;
    }
    return -1;
  };

  const moveSection = (index: number, direction: "up" | "down") => {
    const targetIndex = visibleSiblingIndex(index, direction);
    if (targetIndex === -1) return;
    if (
      NON_REORDERABLE_IDS.includes(sections[index].id) ||
      NON_REORDERABLE_IDS.includes(sections[targetIndex].id)
    ) {
      return;
    }
    // Splice the moved item out and re-insert at the original target index.
    // For both directions this lands the moved item adjacent to the visible
    // target, with hidden items between them carried along correctly:
    //  - "up": indices before `index` unchanged; insert at targetIndex puts
    //    moved BEFORE target.
    //  - "down": splice removes from before target, shifting target down by 1;
    //    inserting at the original targetIndex puts moved AFTER target.
    const next = [...sections];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setSections(next.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const toggleSection = (id: NominationSectionId, visible: boolean) => {
    setSections(sections.map((s) => (s.id === id ? { ...s, visible } : s)));
  };

  const handleReset = () => {
    setSections(DEFAULT_NOMINATION_SECTIONS);
    setActivityFeedSpeed(DEFAULT_ACTIVITY_FEED_SPEED);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const accessToken = await getFEAccessToken();
      const normalizedHandle = xHandle.replace(/^@/, "").toLowerCase();
      const config: NominationPageConfig = {
        sections,
        activity_feed_speed: activityFeedSpeed,
      };

      const res = await fetch(
        `/api/v2/podcasts/${podcastId}/nominations/${normalizedHandle}/metadata`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ page_config: config }),
        }
      );
      const data = await res.json();
      if (!res.ok || data?.success === false) {
        toast.error(data?.error || "Failed to save layout");
        return;
      }
      toast.success("Layout saved");
      onSaved?.(config);
      onOpenChange(false);
    } catch (err) {
      console.error("Failed to save nomination layout:", err);
      toast.error("Failed to save layout");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Customize Nomination Layout</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <p className="text-xs text-muted-foreground">
            Reorder sections or hide them from the public view. Hidden sections
            remain visible to admins with a muted badge.
          </p>

          <div className="space-y-1">
            {sections
              .filter((s) => !HIDDEN_FROM_MODAL.includes(s.id))
              .map((section) => {
                const realIndex = sections.findIndex((s) => s.id === section.id);
                const isPinned = NON_REORDERABLE_IDS.includes(section.id);
                const prevVisible = visibleSiblingIndex(realIndex, "up");
                const nextVisible = visibleSiblingIndex(realIndex, "down");
                const upDisabled =
                  prevVisible === -1 ||
                  isPinned ||
                  NON_REORDERABLE_IDS.includes(sections[prevVisible].id);
                const downDisabled =
                  nextVisible === -1 ||
                  isPinned ||
                  NON_REORDERABLE_IDS.includes(sections[nextVisible].id);
                return (
                  <div key={section.id} className="space-y-1">
                    <div className="flex items-center gap-2 rounded-md border px-3 py-2">
                      <div className="flex flex-col">
                        <button
                          onClick={() => moveSection(realIndex, "up")}
                          disabled={upDisabled}
                          className="text-muted-foreground hover:text-foreground disabled:opacity-20 disabled:cursor-not-allowed"
                          aria-label="Move up"
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => moveSection(realIndex, "down")}
                          disabled={downDisabled}
                          className="text-muted-foreground hover:text-foreground disabled:opacity-20 disabled:cursor-not-allowed"
                          aria-label="Move down"
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <span className="flex-1 text-sm">
                        {SECTION_LABELS[section.id] ?? section.id}
                      </span>

                      <Switch
                        checked={section.visible}
                        onCheckedChange={(val) => toggleSection(section.id, val)}
                      />
                    </div>

                    {section.id === "activity_chiron" && section.visible && (
                      <div className="flex items-center justify-between gap-3 pl-6 pr-3 py-1">
                        <span className="text-xs text-muted-foreground">
                          Carousel speed (px/s)
                        </span>
                        <input
                          type="number"
                          min={5}
                          max={200}
                          step={5}
                          value={activityFeedSpeed}
                          onChange={(e) =>
                            setActivityFeedSpeed(
                              Math.max(5, Math.min(200, Number(e.target.value)))
                            )
                          }
                          className="w-20 rounded-md border border-input bg-background px-2 py-1 text-sm text-right"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={handleReset} disabled={saving}>
            Reset
          </Button>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
