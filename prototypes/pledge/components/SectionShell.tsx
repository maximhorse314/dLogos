import React from "react";

interface SectionShellProps {
  id?: string;
  /** Optional uppercase kicker — the live page's sections mostly go without. */
  kicker?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Right-aligned slot next to the header (CTA, filter, …). */
  rightContent?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Section wrapper matching the live nomination page's rhythm: generous
 * vertical air, a plain bold font-author heading (the real page's section
 * titles carry no kicker), content beneath.
 */
export function SectionShell({ id, kicker, title, subtitle, rightContent, children }: SectionShellProps) {
  return (
    <section id={id} className="pt-12 sm:pt-16 scroll-mt-24">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          {kicker && (
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-500 dark:text-gray-500">
              {kicker}
            </div>
          )}
          <h2 className="font-author text-2xl font-bold leading-tight text-gray-900 dark:text-white sm:text-3xl">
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
