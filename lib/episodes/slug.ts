const MAX_SLUG_LEN = 80;

export function slugifyEpisodeTitle(title: string): string {
  if (!title) return "episode";
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LEN)
    .replace(/-+$/g, "");
  return base || "episode";
}

export function generateEpisodeSlug(
  title: string,
  existingSlugs: Set<string>
): string {
  const base = slugifyEpisodeTitle(title);
  if (!existingSlugs.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}-${i}`;
    if (!existingSlugs.has(candidate)) return candidate;
  }
  // 1000 same-title episodes on one podcast: practically unreachable.
  return `${base}-${existingSlugs.size + 1}`;
}
