import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "utils/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium font-author transition-all duration-200 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 relative overflow-hidden",
  {
    variants: {
      variant: {
        primary: "bg-dld-violet text-white shadow-lg focus:ring-fuchsia-500 focus:ring-offset-gray-900 focus-visible:ring-2 focus-visible:ring-offset-2 transition-transform duration-200 active:scale-95 gradient-btn rounded-lg",
        /* Black wrapper + gold-gradient text. DARK SURFACES ONLY (the always-dark
           /for-fans landing is its last consumer); the gold/black button was
           retired from the app's paper on 2026-08-17 — on a light page use
           `secondary`. Money CTAs (Pledge, Donate) use their own gold-fill
           recipe (components/nomination/backingButtonFill.ts), not this. */
        primaryDark: "bg-transparent text-transparent bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 to-dld-white bg-clip-text disabled:bg-bld-darkgray disabled:text-dld-white/50 rounded-lg focus-visible:ring-2 focus-visible:ring-offset-2",
        /* The home page's secondary (landing.module.css `.btnSecondary`): a soft
           fill of --dld-btn2 with --dld-ink text and NO border, hovering one
           step darker. Both tokens flip with the theme, so light is the cream
           pill and dark the muted grey-violet one. `btn-secondary` is a stable
           hook for the one sanctioned re-skin (host-studio-4). */
        secondary: "btn-secondary bg-dld-btn2 text-dld-ink hover:bg-dld-btn2Hover rounded-lg focus-visible:ring-2 focus-visible:ring-dld-violet focus-visible:ring-offset-2 active:scale-[0.96]",
        /* The quiet / done state (explore's `.voteDone`, fan-home's
           `.cardBtnSecondary` promoted into the atom): transparent, a 1px inset
           hairline, ink text, fills with btn2 on hover. Use for Voted, Cancel,
           Dismiss — anything that should sit below a live secondary. */
        ghost: "btn-ghost bg-transparent text-dld-ink shadow-[inset_0_0_0_1px_rgb(var(--dld-hairline)/0.22)] hover:bg-dld-btn2 rounded-lg focus-visible:ring-2 focus-visible:ring-dld-violet focus-visible:ring-offset-2 active:scale-[0.96]",
        text: "bg-transparent hover:opacity-80 transition-opacity duration-200 focus-visible:outline-none disabled:opacity-50",
        icon: "bg-white text-gray-900 rounded-full shadow-md hover:shadow-lg transition-all duration-200 active:scale-95 focus:ring-gray-400 focus:ring-offset-2 focus-visible:ring-2",
        iconDark: "bg-gray-900 text-white rounded-full shadow-md hover:shadow-lg transition-all duration-200 active:scale-95 focus:ring-gray-500 focus:ring-offset-2 focus-visible:ring-2",
        iconGhost: "bg-transparent text-gray-900 dark:text-white rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-all duration-200 active:scale-95 focus-visible:ring-2",
      },
      size: {
        lg: "h-12 px-6 text-lg",
        sm: "h-9 px-6 text-base",
        iconXs: "size-6 p-0",
        iconSm: "size-8 p-0",
        iconMd: "size-10 p-0",
        iconLg: "size-12 p-0",
      },
    },
    // The home page's buttons carry a 12px corner at their full size and 8px
    // when compact; the atom follows: lg → rounded-xl, sm and the row-size
    // overrides keep rounded-lg. Compound so the icon/text variants (round or
    // radius-less by design) are untouched.
    compoundVariants: [
      { variant: ["primary", "secondary", "ghost"], size: "lg", class: "rounded-xl" },
    ],
    defaultVariants: {
      variant: "primary",
      size: "lg",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const isIconVariant = variant === "icon" || variant === "iconDark" || variant === "iconGhost";
    const isIconSize = size === "iconXs" || size === "iconSm" || size === "iconMd" || size === "iconLg";
    const isTextVariant = variant === "text";
    
    // Special handling for primaryDark variant to support both background and gradient text
    if (variant === "primaryDark") {
      // Always wrap primaryDark in div for proper background + gradient text
      // The gleam effect (gradient-btn) is on the wrapper so it covers the full button
      return (
        <div className={cn(
          "rounded-lg bg-dld-black inline-flex justify-center gradient-btn transition-transform duration-200 active:scale-95",
          className
        )}>
          <Comp
            className={cn(buttonVariants({ variant, size }), "w-full justify-center")}
            ref={ref}
            {...props}
          />
        </div>
      );
    }
    
    if (asChild) {
      // For asChild, apply all styles directly to the child
      return (
        <Comp
          className={cn(buttonVariants({ variant, size }), className)}
          ref={ref}
          {...props}
        />
      );
    }
    
    // For icon variants, don't wrap in div with gap (icon-only buttons)
    if (isIconVariant || isIconSize) {
      return (
        <Comp
          className={cn(buttonVariants({ variant, size }), className)}
          ref={ref}
          {...props}
        >
          <div className="relative z-10 flex items-center justify-center">
            {props.children}
          </div>
        </Comp>
      );
    }
    
    // For the text variant, wrap content in a div (same inner shape as the rest)
    if (isTextVariant) {
      return (
        <Comp
          className={cn(buttonVariants({ variant, size }), className)}
          ref={ref}
          {...props}
        >
          <div className="relative z-10 flex items-center justify-center gap-2">
            {props.children}
          </div>
        </Comp>
      );
    }
    
    // For regular button, wrap content in div
    return (
      <Comp
        className={cn(buttonVariants({ variant, size }), className)}
        ref={ref}
        {...props}
      >
        <div className="relative z-10 flex items-center justify-center gap-2">
          {props.children}
        </div>
      </Comp>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
export default Button;
