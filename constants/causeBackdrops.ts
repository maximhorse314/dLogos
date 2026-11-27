/**
 * Ready-made backdrops for a cause's card window, so an admin is not hunting for a photograph
 * for every organization. Drawn by `scripts/cause-backdrops/generate.py` (our own artwork, no
 * licence to track), 1600x800 to match the window's 2:1 frame, with a calm centre where the
 * organization's round logo sits.
 *
 * Picking one in the organization image editor stages the file exactly like an upload, so the
 * saved backdrop is a copy in our own storage, not a link to this path.
 */
export interface CauseBackdropPreset {
  slug: string;
  label: string;
  src: string;
}

const preset = (slug: string, label: string): CauseBackdropPreset => ({
  slug,
  label,
  src: `/images/cause-backdrops/${slug}.webp`,
});

export const CAUSE_BACKDROP_PRESETS: CauseBackdropPreset[] = [
  preset("violet", "Violet"),
  preset("midnight", "Midnight"),
  preset("ocean", "Ocean"),
  preset("lagoon", "Lagoon"),
  preset("sky", "Sky"),
  preset("forest", "Forest"),
  preset("sage", "Sage"),
  preset("amber", "Amber"),
  preset("sand", "Sand"),
  preset("coral", "Coral"),
  preset("ember", "Ember"),
  preset("crimson", "Crimson"),
  preset("rose", "Rose"),
  preset("plum", "Plum"),
  preset("slate", "Slate"),
];
