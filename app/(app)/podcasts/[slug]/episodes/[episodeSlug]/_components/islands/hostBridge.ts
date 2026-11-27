import type { EpisodeDialogName } from "../primitives/delegated";

/**
 * How a form island opens one of the ActionHost's dialogs. Server markup opens
 * them with `data-dialog`; an island (the rating form, the composer, Ask)
 * decides in its own handler — a signed-out submit asks for sign-in — so it
 * calls `openHostDialog`, which the mounted ActionHost registered.
 */

type Opener = (dialog: { name: string; data: Record<string, string> }) => void;

let opener: Opener | null = null;

export function registerDialogOpener(fn: Opener): () => void {
  opener = fn;
  return () => {
    if (opener === fn) opener = null;
  };
}

export function openHostDialog(name: EpisodeDialogName, data: Record<string, string> = {}): void {
  opener?.({ name, data });
}
