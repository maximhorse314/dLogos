"use client";

import type { MouseEvent, MutableRefObject, ReactNode } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

/**
 * Production `MobileMenu`'s sheet (signed-in branch): left side, full width,
 * header / scrolling nav / sign-out footer. Radix needs `SheetTitle` inside
 * its own tree, so it lives here; everything else is server children. A link
 * click anywhere in the nav closes the sheet (production's per-link
 * `handleLinkClick`, delegated).
 */
export function MobileMenuSheet({
  open,
  onOpenChange,
  header,
  footer,
  returnFocusTo,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Avatar + name block, rendered around the "Signed in as" title. */
  header: { avatar: ReactNode; name: ReactNode };
  footer: ReactNode;
  returnFocusTo: MutableRefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  const closeOnLink = (e: MouseEvent<HTMLDivElement>) => {
    // A link, or a row that acts in place and marks itself (View as a fan).
    if ((e.target as HTMLElement).closest("a, [data-menu-close]")) onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-full p-0"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          returnFocusTo.current?.focus();
        }}
      >
        <div className="flex flex-col h-full">
          <SheetHeader className="p-6 border-b">
            <div className="flex items-center space-x-3">
              {header.avatar}
              <div className="text-left">
                <SheetTitle className="text-sm font-medium">Signed in as</SheetTitle>
                {header.name}
              </div>
            </div>
          </SheetHeader>
          <div className="flex-1 py-6 overflow-y-auto custom-scrollbar" onClick={closeOnLink}>
            {children}
          </div>
          <div className="border-t p-3 flex-shrink-0">{footer}</div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
