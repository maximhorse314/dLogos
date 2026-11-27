import * as React from "react";
import { cn } from "@/utils/utils";
import { Icon, IconVariant } from "@/components/ui/atoms/icons/Icon";
import Text from "@/components/ui/atoms/typography/Text";

export type InputVariant = "default" | "capsule";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  /**
   * Visual variant of the input
   */
  variant?: InputVariant;
  /**
   * Icon variant to display on the left side of the input
   */
  leftIcon?: IconVariant;
  /**
   * Additional CSS classes for the icon
   */
  iconClassName?: string;
  /**
   * Additional CSS classes for the input container
   */
  containerClassName?: string;
  /**
   * Text to display inside the input (uses Text component with bodyXS variant)
   * For capsule variant, text is centered
   */
  displayText?: string;
}

const variantStyles: Record<InputVariant, string> = {
  default: "h-9 rounded-md border border-input bg-transparent",
  capsule: "h-[45px] rounded-full bg-white/80 border-0",
};

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, variant = "default", leftIcon, iconClassName, containerClassName, displayText, value, ...props }, ref) => {
    const hasLeftIcon = !!leftIcon;
    const isCapsule = variant === "capsule";

    return (
      <div className={cn(containerClassName)}>
        <div className="relative">
          {hasLeftIcon && (
            <div className={cn(
              "absolute top-1/2 -translate-y-1/2 pointer-events-none z-10",
              isCapsule ? "left-4" : "left-3 sm:left-4"
            )}>
              <Icon
                variant={leftIcon}
                className={cn(
                  isCapsule ? "w-5 h-5" : "w-4 h-4 sm:w-5 sm:h-5",
                  "text-muted-foreground",
                  iconClassName
                )}
              />
            </div>
          )}
          <input
            type={type}
            value={value}
            className={cn(
              "flex w-full py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
              // Override browser autofill styles - use shadow trick to maintain background color
              "[&:-webkit-autofill]:!bg-[inherit] [&:-webkit-autofill]:!shadow-[0_0_0_1000px_rgba(255,255,255,0.8)_inset] [&:-webkit-autofill]:![-webkit-text-fill-color:rgb(0,0,0)]",
              "[&:-webkit-autofill:hover]:!bg-[inherit] [&:-webkit-autofill:hover]:!shadow-[0_0_0_1000px_rgba(255,255,255,0.8)_inset]",
              "[&:-webkit-autofill:focus]:!bg-[inherit] [&:-webkit-autofill:focus]:!shadow-[0_0_0_1000px_rgba(255,255,255,0.8)_inset]",
              "[&:-webkit-autofill:active]:!bg-[inherit] [&:-webkit-autofill:active]:!shadow-[0_0_0_1000px_rgba(255,255,255,0.8)_inset]",
              variantStyles[variant],
              hasLeftIcon && (isCapsule ? "pl-12" : "pl-10 sm:pl-12"),
              !hasLeftIcon && (isCapsule ? "px-4" : "px-3"),
              className
            )}
            ref={ref}
            {...props}
          />
        </div>

        {displayText && (
          <Text variant="bodyXS" className="text-dld-white/60 text-center mt-2">
            {displayText}
          </Text>
        )}
      </div>
    );
  }
);
Input.displayName = "Input";

export { Input };
export default Input;

