import { ChevronDown } from "lucide-react";

/**
 * `components/episode/EpisodeSectionHeader.tsx` as server markup: the chevron
 * is a hidden checkbox + `<label>` (checked = collapsed), so no section on the
 * page hydrates to collapse. The transcript island draws the same header with
 * React state (it has to fetch on first open), from the same class strings.
 */

export const HEADER_CLASSES = {
  wrap: "mb-5 sm:mb-8",
  row: "flex items-center gap-2",
  toggle:
    "-ml-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-dld-white/[0.06] dark:hover:text-white",
  chevron: "h-5 w-5 transition-transform duration-200",
  title: "font-author text-3xl sm:text-4xl font-bold leading-tight text-gray-900 dark:text-white",
  subtitle: "font-dm-sans mt-1.5 text-sm leading-relaxed text-gray-500 dark:text-gray-400",
} as const;

export function EpisodeSectionHeader({
  id,
  title,
  subtitle,
  children,
}: {
  /** The section id: names the checkbox. */
  id: string;
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
}) {
  const toggle = `collapse-${id}`;
  return (
    <div>
      <input id={toggle} type="checkbox" className="peer sr-only" aria-label={`Collapse ${title}`} />
      <div className={`${HEADER_CLASSES.wrap} peer-checked:[&_[data-when-open]]:hidden peer-checked:[&_svg]:-rotate-90`}>
        <div className={HEADER_CLASSES.row}>
          <label htmlFor={toggle} className={HEADER_CLASSES.toggle} aria-hidden="true">
            <ChevronDown className={HEADER_CLASSES.chevron} />
          </label>
          <h2 className={HEADER_CLASSES.title}>{title}</h2>
        </div>
        {subtitle && (
          <p data-when-open className={HEADER_CLASSES.subtitle}>
            {subtitle}
          </p>
        )}
      </div>
      <div className="peer-checked:hidden">{children}</div>
    </div>
  );
}

export { GLASS } from "@/app/_shared/sections/episode/primitives";
