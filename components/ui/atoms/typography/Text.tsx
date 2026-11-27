import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "utils/utils";
import {
  DEFAULT_TYPOGRAPHY_VARIANT,
  TYPOGRAPHY_TOKENS,
  type TypographyVariant,
} from "./tokens/typography";

import type { JSX } from "react";

// Text component maps design tokens to Tailwind classes.
// Keep the surface small: only `variant`, `as`, and `className`.
const textVariants = cva("", {
  variants: {
    variant: Object.keys(TYPOGRAPHY_TOKENS).reduce(
      (acc, key) => {
        const k = key as TypographyVariant;
        acc[k] = TYPOGRAPHY_TOKENS[k].className;
        return acc;
      },
      {} as Record<TypographyVariant, string>
    ),
  },
  defaultVariants: {
    variant: DEFAULT_TYPOGRAPHY_VARIANT,
  },
});

export interface TextProps
  extends Omit<React.HTMLAttributes<HTMLElement>, "color">,
    VariantProps<typeof textVariants> {
  as?: keyof JSX.IntrinsicElements;
}

export const Text = React.forwardRef<HTMLElement, TextProps>(
  (
    {
      as,
      variant = DEFAULT_TYPOGRAPHY_VARIANT,
      className,
      ...props
    },
    ref
  ) => {
    const chosenVariant = (variant ?? DEFAULT_TYPOGRAPHY_VARIANT) as TypographyVariant;
    const Comp = (as || TYPOGRAPHY_TOKENS[chosenVariant].defaultTag) as any;
    return (
      <Comp
        ref={ref as any}
        className={cn(textVariants({ variant: chosenVariant }), className)}
        {...props}
      />
    );
  }
);
Text.displayName = "Text";

export default Text;


