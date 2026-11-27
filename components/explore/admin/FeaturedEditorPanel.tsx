"use client";

import * as React from "react";
import { Button } from "@/components/ui/atoms/button/Button";
import { toast } from "@/components/ui/use-toast";
import { FeaturedSlot } from "./FeaturedSlot";
import { AdminNominationPicker } from "./AdminNominationPicker";
import { MAX_FEATURED_SLOTS, type FeaturedDraftItem } from "./types";

interface FeaturedEditorPanelProps {
  initial: FeaturedDraftItem[];
  onSave: (items: FeaturedDraftItem[]) => Promise<void>;
  onCancel: () => void;
}

export function FeaturedEditorPanel({ initial, onSave, onCancel }: FeaturedEditorPanelProps) {
  const [draft, setDraft] = React.useState<FeaturedDraftItem[]>(() => [...initial]);
  const [saving, setSaving] = React.useState(false);
  const [pickerSlot, setPickerSlot] = React.useState<number | null>(null);

  const byPosition = React.useMemo(() => {
    const m = new Map<number, FeaturedDraftItem>();
    for (const it of draft) m.set(it.position, it);
    return m;
  }, [draft]);

  const existingKeys = React.useMemo(() => {
    const s = new Set<string>();
    for (const it of draft) {
      s.add(`${it.podcast_id}::${it.x_handle.toLowerCase().replace(/^@/, "")}`);
    }
    return s;
  }, [draft]);

  const isDirty = React.useMemo(() => {
    if (draft.length !== initial.length) return true;
    const sortedInitial = [...initial].sort((a, b) => a.position - b.position);
    const sortedDraft = [...draft].sort((a, b) => a.position - b.position);
    return sortedDraft.some((d, i) => {
      const o = sortedInitial[i];
      return !o || o.position !== d.position || o.podcast_id !== d.podcast_id
        || o.x_handle.toLowerCase() !== d.x_handle.toLowerCase();
    });
  }, [draft, initial]);

  const filledCount = draft.length;

  const handlePick = (pos: number, pick: Omit<FeaturedDraftItem, "position">) => {
    setDraft((prev) => {
      const without = prev.filter((p) => p.position !== pos);
      return [...without, { position: pos, ...pick }];
    });
    setPickerSlot(null);
  };

  const handleRemove = (pos: number) => {
    setDraft((prev) => prev.filter((p) => p.position !== pos));
  };

  const handleMove = (pos: number, dir: -1 | 1) => {
    // Swap with the nearest filled slot in that direction.
    const filled = [...draft].sort((a, b) => a.position - b.position);
    const idx = filled.findIndex((f) => f.position === pos);
    const neighborIdx = idx + dir;
    if (neighborIdx < 0 || neighborIdx >= filled.length) return;

    const current = filled[idx];
    const neighbor = filled[neighborIdx];
    setDraft((prev) =>
      prev.map((p) => {
        if (p.position === current.position) return { ...p, position: neighbor.position };
        if (p.position === neighbor.position) return { ...p, position: current.position };
        return p;
      }),
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      toast({ title: "Featured nominations updated" });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed to save", description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  // Sorted list of currently-filled positions for up/down arrow logic
  const sortedFilledPositions = React.useMemo(
    () => [...draft].map((d) => d.position).sort((a, b) => a - b),
    [draft],
  );

  return (
    <div className="mb-6 rounded-2xl border border-dld-violet/30 bg-dld-violet/5 p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="text-sm font-semibold text-gray-900 dark:text-white">
          Featured ({filledCount}/{MAX_FEATURED_SLOTS})
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving || !isDirty}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {Array.from({ length: MAX_FEATURED_SLOTS }, (_, i) => i + 1).map((pos) => {
          const item = byPosition.get(pos) ?? null;
          const filledIdx = item ? sortedFilledPositions.indexOf(pos) : -1;
          const canMoveUp = filledIdx > 0;
          const canMoveDown = filledIdx >= 0 && filledIdx < sortedFilledPositions.length - 1;
          return (
            <div key={pos} className="relative">
              <FeaturedSlot
                position={pos}
                item={item}
                canMoveUp={canMoveUp}
                canMoveDown={canMoveDown}
                onAdd={() => setPickerSlot(pos)}
                onRemove={() => handleRemove(pos)}
                onMoveUp={() => handleMove(pos, -1)}
                onMoveDown={() => handleMove(pos, 1)}
              />
              {pickerSlot === pos && (
                <AdminNominationPicker
                  existingKeys={existingKeys}
                  onSelect={(pick) => handlePick(pos, pick)}
                  onClose={() => setPickerSlot(null)}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
