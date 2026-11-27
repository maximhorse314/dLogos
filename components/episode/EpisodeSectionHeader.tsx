import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

interface Props {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  /** Initial open state (default: open). */
  defaultOpen?: boolean;
  /**
   * Notified whenever the chevron toggles the section. Lets a section react to
   * its single collapse control (e.g. gate a first fetch / fire first-expand
   * analytics) without wiring up a second, independent toggle. Fires only on a
   * real user toggle, never on mount.
   */
  onOpenChange?: (open: boolean) => void;
}

/**
 * Section header for the episode page. Title treatment mirrors
 * `V3SectionHeader`'s non-stuck heading (`font-author font-bold text-3xl
 * sm:text-4xl` + `font-dm-sans text-sm` gray subtitle) so the episode page
 * reads at the same scale as the v3 podcast/guest pages. Every section is
 * collapsible via the chevron (prototype parity); default open.
 *
 * The chevron is the section's ONE collapse control: `{open && children}`
 * unmounts the body when collapsed, so a section must never nest a second
 * expand/collapse toggle inside it — drive per-section behavior off
 * `onOpenChange` instead.
 */
export function EpisodeSectionHeader({
  title,
  subtitle,
  children,
  defaultOpen = true,
  onOpenChange,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);
  // Keep the latest callback without making the toggle handler identity-unstable.
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  const toggle = () =>
    setOpen((o) => {
      const next = !o;
      onOpenChangeRef.current?.(next);
      return next;
    });

  return (
    <div>
      <div className="mb-5 sm:mb-8">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-label={`${open ? "Collapse" : "Expand"} ${title}`}
            className="-ml-1 flex h-7 w-7 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-dld-white/[0.06] dark:hover:text-white"
          >
            <ChevronDown
              className={`h-5 w-5 transition-transform duration-200 ${open ? "" : "-rotate-90"}`}
            />
          </button>
          <h2 className="font-author text-3xl sm:text-4xl font-bold leading-tight text-gray-900 dark:text-white">
            {title}
          </h2>
        </div>
        {subtitle && open && (
          <p className="font-dm-sans mt-1.5 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
            {subtitle}
          </p>
        )}
      </div>
      {open && children}
    </div>
  );
}
