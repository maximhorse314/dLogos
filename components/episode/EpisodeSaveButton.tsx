"use client";

import React, { useState } from "react";
import { Bookmark, Heart } from "lucide-react";
import { useAuthState } from "@/hooks/useAuthState";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import {
  useEpisodeSaves,
  useToggleEpisodeSave,
  type SaveKind,
  type SaveSurface,
} from "@/hooks/queries/useEpisodeSaves";

interface EpisodeSaveButtonProps {
  episodeId: string;
  kind: SaveKind;
  surface: SaveSurface;
  /** icon = round overlay button (cards); pill = labeled button (hero). */
  variant?: "icon" | "pill";
  className?: string;
}

const LABELS: Record<SaveKind, { idle: string; active: string }> = {
  favorite: { idle: "Favorite", active: "Favorited" },
  watchlist: { idle: "Listen later", active: "Saved" },
};

export function EpisodeSaveButton({
  episodeId,
  kind,
  surface,
  variant = "icon",
  className = "",
}: EpisodeSaveButtonProps) {
  const { userSignedIn } = useAuthState();
  const { data: saves } = useEpisodeSaves(episodeId);
  const toggle = useToggleEpisodeSave(episodeId);
  const [authOpen, setAuthOpen] = useState(false);

  const active = saves?.[kind] ?? false;
  const Icon = kind === "favorite" ? Heart : Bookmark;
  const label = active ? LABELS[kind].active : LABELS[kind].idle;

  function onClick(e: React.MouseEvent) {
    // Cards live inside links — a save must never navigate.
    e.preventDefault();
    e.stopPropagation();
    if (!userSignedIn) {
      setAuthOpen(true);
      return;
    }
    toggle.mutate({ kind, surface });
  }

  return (
    <>
      {variant === "icon" ? (
        <button
          onClick={onClick}
          aria-label={label}
          aria-pressed={active}
          className={`flex h-8 w-8 items-center justify-center rounded-full bg-black/40 backdrop-blur-sm transition-colors hover:bg-black/60 ${
            active ? "text-rose-400" : "text-white/80 hover:text-white"
          } ${className}`}
        >
          <Icon className="h-4 w-4" fill={active ? "currentColor" : "none"} />
        </button>
      ) : (
        <button
          onClick={onClick}
          aria-label={label}
          aria-pressed={active}
          className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-all ${
            active
              ? kind === "favorite"
                ? "border-rose-400 bg-rose-50 text-rose-500 dark:bg-rose-950/20"
                : "border-dld-violet bg-dld-violet/10 text-dld-violet"
              : "border-gray-200 bg-white text-gray-600 hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:bg-transparent dark:text-gray-400"
          } ${className}`}
        >
          <Icon className="h-4 w-4" fill={active ? "currentColor" : "none"} />
          <span>{label}</span>
        </button>
      )}
      <AuthenticationDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        onComplete={() => setAuthOpen(false)}
        title="Sign in to save episodes"
        description="Create an account or sign in to save episodes for later."
        allowEditEmail
      />
    </>
  );
}
