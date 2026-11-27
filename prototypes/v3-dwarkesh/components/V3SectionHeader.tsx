"use client";

import React, { useState } from "react";
import { ChevronRight } from "lucide-react";

interface V3SectionHeaderProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  rightContent?: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function V3SectionHeader({
  title,
  subtitle,
  badge,
  rightContent,
  defaultOpen = true,
  className,
  children,
}: V3SectionHeaderProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className={className}>
      {/* Header block */}
      <div className="mb-5 sm:mb-8">
        {/* Title row */}
        <div className="flex items-start justify-between gap-4">
          <button
            onClick={() => setIsOpen(!isOpen)}
            className="flex items-start gap-2.5 sm:gap-3 group text-left min-w-0"
          >
            <ChevronRight
              className={`w-5 h-5 text-gray-500 group-hover:text-gray-600 dark:group-hover:text-gray-300 flex-shrink-0 transition-transform duration-200 mt-1.5 sm:mt-2 ${
                isOpen ? "rotate-90" : ""
              }`}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-author text-2xl sm:text-4xl font-bold text-gray-900 dark:text-white group-hover:text-gray-700 dark:group-hover:text-gray-200 transition-colors leading-tight">
                  {title}
                </h2>
                {badge}
              </div>
              {isOpen && subtitle && (
                <p className="text-sm text-gray-500 mt-1.5 leading-relaxed">{subtitle}</p>
              )}
            </div>
          </button>

          {/* CTA button — visible on sm+ inline with title */}
          {isOpen && rightContent && (
            <div className="flex-shrink-0 hidden sm:block">{rightContent}</div>
          )}
        </div>

        {/* CTA button — below title on mobile for breathing room */}
        {isOpen && rightContent && (
          <div className="mt-4 pl-[30px] sm:hidden">{rightContent}</div>
        )}
      </div>

      {isOpen && children}
    </div>
  );
}
