/**
 * The frame every podcast-page and speaker-profile section draws around itself
 * (`V3PodcastPage`'s and `KOLProfileView`'s per-section
 * `<section className="py-6 sm:py-10 border-t …">` + the `max-w-6xl`
 * container). A section renders it only when it has something to show, so an
 * empty section leaves no border band — the Pages routes return null for the
 * whole wrapper in the same cases.
 */
export const SECTION_FRAME = "py-6 sm:py-10 border-t border-gray-200 dark:border-white/10";
export const SECTION_CONTAINER = "max-w-6xl mx-auto px-4 sm:px-6 lg:px-8";

export function SectionFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={className ? `${SECTION_FRAME} ${className}` : SECTION_FRAME}>
      <div className={SECTION_CONTAINER}>{children}</div>
    </div>
  );
}
