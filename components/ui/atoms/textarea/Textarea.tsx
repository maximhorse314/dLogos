import * as React from "react";
import { cn } from "@/utils/utils";

export type TextareaVariant = "default";

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  /**
   * Visual variant of the textarea
   */
  variant?: TextareaVariant;
  /**
   * Additional CSS classes for the textarea container
   */
  containerClassName?: string;
}

const variantStyles: Record<TextareaVariant, string> = {
  default: "min-h-[60px] rounded-md border border-input bg-transparent",
};

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, variant = "default", containerClassName, ...props }, ref) => {
    return (
      <div className={cn(containerClassName)}>
        <textarea
          className={cn(
            "flex w-full px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-dld-black/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-none",
            variantStyles[variant],
            className
          )}
          ref={ref}
          {...props}
        />
      </div>
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
export default Textarea;

