/**
 * Markup pieces every episode surface shares (the episode page, the podcast page's
 * featured episode): the glass card's class string and the `data-seek` builder.
 */

/** `GlassCard` (a client module) as its class string, `hover={false}`. */
export const GLASS =
  "rounded-xl bg-white shadow-sm dark:shadow-none dark:backdrop-blur-sm dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10";

/**
 * A jump to a moment in the episode: the page's ActionHost seeks its one player
 * (`islands/player.ts`, `seekClick`). `quiet` (the waveform's own comment markers)
 * moves the playhead without starting playback or scrolling to the player.
 */
export function seek(seconds: number, opts: { quiet?: boolean } = {}) {
  return {
    "data-seek": String(Math.max(0, seconds)),
    ...(opts.quiet ? { "data-seek-quiet": "" } : {}),
  } as Record<string, string>;
}

/**
 * An episode action's two looks (favorite, listen later, share this moment): a
 * labelled pill where the episode is the page, a secondary icon button where it
 * is one part of a page. `data-[pending=true]` dims it while its action runs.
 */
export type EpisodeActionLook = "pill" | "icon";

export const ACTION_BUTTON: Record<EpisodeActionLook, string> = {
  pill: "flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-all data-[pending=true]:opacity-50",
  icon: "flex h-9 w-9 items-center justify-center rounded-lg border transition-all data-[pending=true]:opacity-50",
};

/** An action button at rest (the active states are the button's own). */
export const ACTION_IDLE =
  "border-gray-200 bg-white text-gray-600 hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:bg-transparent dark:text-gray-400";

/** The timestamp chip's classes (takeaways, claims, chapters). */
export const SEEK_CHIP =
  "inline-flex items-center gap-1 rounded border border-dld-violet/30 px-1.5 py-0.5 font-mono text-[10px] font-medium text-dld-violet transition-colors hover:bg-dld-violet/10";
