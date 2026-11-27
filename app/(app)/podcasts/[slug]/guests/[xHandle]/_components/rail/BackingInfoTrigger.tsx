"use client";

/**
 * The (i) ring inside a Pledge/Boost button is a tooltip trigger only — a
 * click on it must not fire the button's own `next/link` navigation. Nesting
 * a click target inside an anchor needs JS to stop that bubble (the canonical
 * `NominationBackingRow` does the same); this is the one bit of the ring that
 * has to hydrate.
 */
export function BackingInfoTrigger({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={label}
      data-backing-info="true"
      className={className}
      onClick={(e) => {
        // stopPropagation, not just preventDefault: next/link's own click
        // handler (on the parent <a>) does its own preventDefault + push
        // regardless of a descendant's preventDefault, so the bubble itself
        // has to be cut here or the button still navigates.
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {children}
    </span>
  );
}
