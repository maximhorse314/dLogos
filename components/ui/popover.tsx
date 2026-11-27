import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";

import { cn } from "utils/utils";

function Popover({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />;
}

function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

function PopoverContent({
  className,
  align = "center",
  sideOffset = 4,
  collisionPadding = { top: 8, right: 8, bottom: 8, left: 8 },
  portal = true,
  container,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content> & {
  /**
   * Render the content in a Portal (default). Set to `false` when the popover
   * lives inside a Radix Dialog and contains a scrollable area: the Dialog's
   * `react-remove-scroll` lock only whitelists its own subtree, so a portaled
   * popover can be dragged but not wheel-scrolled. Keeping it un-portaled puts
   * it inside the lock's whitelist; Popper's `fixed` strategy still prevents
   * clipping by the dialog's overflow.
   */
  portal?: boolean;
  /**
   * Portal target when `portal` is true (default `document.body`). Pass a
   * specific element when the content's styling reads CSS custom properties
   * scoped to an ancestor (a themed `.root` wrapper, say): portaling past
   * that ancestor loses the variables, but portaling all the way to
   * `document.body` also drops the content into the TOP-level stacking
   * context, which is exactly wrong when the trigger sits inside an
   * ancestor that establishes its own stacking context (e.g. a
   * `position: relative; z-index: N` wrapper) — z-index on the content
   * itself only wins comparisons *within* whichever stacking context it
   * renders into, so a non-portaled or body-portaled popover can end up
   * fully painted yet stacked behind unrelated page content. Portaling to a
   * node inside the themed ancestor, but outside the trigger's own
   * stacking-context ancestors, keeps the variables in scope and escapes
   * the trap.
   */
  container?: HTMLElement | null;
}) {
  const content = (
    <PopoverPrimitive.Content
      data-slot="popover-content"
      align={align}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      avoidCollisions
      sticky="partial"
      className={cn(
        "z-50 w-72 rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-none",
        "data-[state=open]:animate-in data-[state=closed]:animate-out",
        "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
        "data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
        "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2",
        "data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
        className
      )}
      {...props}
    />
  );

  return portal ? (
    <PopoverPrimitive.Portal container={container}>{content}</PopoverPrimitive.Portal>
  ) : (
    content
  );
}

function PopoverAnchor({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />;
}

export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor };
