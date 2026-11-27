'use client';
// components/admin/ui/primitives/SectionCard.tsx
// Headless accordion section-card. Extracted verbatim from StickyAccordionItem
// (sticky header/footer mechanics unchanged) plus a `subtitle` slot rendered as
// the first child inside the collapsible body, above `children`.

import React from 'react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { cn } from '@/utils/utils';

export interface SectionCardProps {
  value: string;
  className?: string;
  headerClassName?: string;
  contentClassName?: string;
  header: React.ReactNode;
  subHeader?: React.ReactNode;
  subtitle?: React.ReactNode;
  footer?: React.ReactNode;
  collapsible?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}

export function SectionCard({
  value, className, headerClassName, contentClassName,
  header, subHeader, subtitle, footer,
  collapsible = true, disabled = false, children,
}: SectionCardProps) {
  const bodyInner = (
    <>
      {subtitle && <div className="px-1 pb-2">{subtitle}</div>}
      {children}
    </>
  );
  const body = footer ? (
    <>
      {bodyInner}
      <div className={cn('sticky bottom-0 z-20 bg-card border-t')}>{footer}</div>
    </>
  ) : (
    bodyInner
  );

  return (
    <AccordionPrimitive.Item
      value={value}
      disabled={disabled}
      data-accordion-value={value}
      className={cn('border rounded-xl bg-card shadow-sm [overflow:clip] isolate', className)}
    >
      <div className={cn('sticky top-0 z-20 bg-card border-b', headerClassName)}>{header}</div>
      {subHeader && <div className="border-b">{subHeader}</div>}
      {collapsible ? (
        <AccordionPrimitive.Content
          className={cn(
            'data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down [overflow:clip]',
            contentClassName,
          )}
        >
          {body}
        </AccordionPrimitive.Content>
      ) : (
        <div className={cn(contentClassName)}>{body}</div>
      )}
    </AccordionPrimitive.Item>
  );
}
