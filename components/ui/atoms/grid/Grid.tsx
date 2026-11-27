import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "utils/utils";

import type { JSX } from "react";

const gridWidthVariants = cva("w-full mx-auto", {
  variants: {
    width: {
      full: "w-full",
      contained: "max-w-[1440px]",
    },
  },
  defaultVariants: {
    width: "full",
  },
});

export interface GridProps
  extends Omit<React.HTMLAttributes<HTMLElement>, "width">,
    VariantProps<typeof gridWidthVariants> {
  as?: keyof JSX.IntrinsicElements;
  className?: string;
  children?: React.ReactNode;
  [key: string]: any;
}

const Grid = React.forwardRef<HTMLElement, GridProps>(
  ({ className, as: Component = "div", width = "full", ...props }, ref) => {
    return (
      <Component
        className={cn(
          gridWidthVariants({ width }),
          "grid",
          // Mobile: 2 columns, 16px margins, 16px gutters
          "grid-cols-2 gap-4 px-6",
          // Desktop: 12 columns, 40px margins, 20px gutters
          "md:grid-cols-12 md:gap-5 md:px-10",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Grid.displayName = "Grid";

export { Grid, gridWidthVariants };
export default Grid;
