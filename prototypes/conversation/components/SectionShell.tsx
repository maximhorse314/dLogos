import React from "react";

interface SectionShellProps {
  id?: string;
  /** Uppercase tracking kicker above the title. */
  kicker: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Right-aligned slot next to the header (CTA, filter, …). */
  rightContent?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Section wrapper matching the nomination page's rhythm: top hairline +
 * `pt-8 sm:pt-14` separator, font-author title, font-dm-sans subtitle —
 * with the debate prototype's uppercase kicker kept above the title.
 */
export function SectionShell({ id, kicker, title, subtitle, rightContent, children }: SectionShellProps) {
  return (
    <section
      id={id}
      className="border-t border-gray-200 pt-8 pb-8 dark:border-white/10 sm:pt-14 sm:pb-14 scroll-mt-24"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-500 dark:text-gray-500">
            {kicker}
          </div>
          <h2 className="font-author mt-2 text-3xl font-bold leading-tight text-gray-900 dark:text-white sm:text-4xl">
            {title}
          </h2>
          {subtitle && (
            <p className="font-dm-sans mt-1.5 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
              {subtitle}
            </p>
          )}
        </div>
        {rightContent && <div className="flex-shrink-0 pt-1">{rightContent}</div>}
      </div>
      <div className="mt-6">{children}</div>
    </section>
  );
}
