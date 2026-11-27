import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";

import { cn } from "utils/utils";

const TooltipProvider = TooltipPrimitive.Provider;

const Tooltip = TooltipPrimitive.Root;

const TooltipTrigger = TooltipPrimitive.Trigger;

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 4, ...props }, ref) => (
  // Portal to <body> so the tooltip is never clipped by an ancestor's
  // overflow (e.g. the seeding modal's `[overflow:clip]` accordion items) and
  // always paints above surrounding chrome.
  //
  // Z-INDEX CLEARS THE MODAL LAYER, and that is the whole point of the number.
  // The portal makes this content a SIBLING of the app's modal shells rather
  // than a descendant, so the two compete in the root stacking context. At the
  // old `z-50` every tooltip opened INSIDE a modal was painted behind it and
  // looked dead on hover — the fee tooltip in the nominate/engage pledge
  // receipt was the reported case, but it applied to every tooltip under
  // `NominateModal` / `EngageModal` (`fixed inset-0 z-[100]`), their auth dim
  // (`z-[105]`) and the auth dialog above it (`z-[110]`). 120 sits above all of
  // them and below the onboarding takeover (`z-[200]`), which is a full-screen
  // mode that SHOULD cover a stray tooltip. A caller that needs a different
  // layer still wins: `cn` is tailwind-merge, so their own `z-*` replaces this.
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      className={cn(
        "z-[120] max-w-xs whitespace-normal break-words rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
        className
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
));
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
