import React from "react";
import Text from "@/components/ui/atoms/typography/Text";
import { cn } from "@/utils/utils";
import type { TypographyVariant } from "@/components/ui/atoms/typography/tokens/typography";

export type TagVariant = "default" | "primary" | "secondary" | "accent" | "success" | "warning" | "error" | "backdrop";
export type TagSize = "xs" | "sm" | "md" | "lg";

export interface TagProps {
  label: string;
  variant?: TagVariant;
  size?: TagSize;
  textVariant?: TypographyVariant;
  className?: string;
  textClassName?: string;
}

const variantStyles: Record<TagVariant, string> = {
  default: "bg-gray-100 dark:bg-[#3a3152] text-gray-700 dark:text-[#E0E0E0]",
  primary: "bg-dld-violet text-dld-white",
  secondary: "bg-dld-gray text-dld-white",
  accent: "bg-dld-gold2 text-dld-violet",
  success: "bg-green-500/80 text-white",
  warning: "bg-amber-500/80 text-white",
  error: "bg-red-500/80 text-white",
  backdrop: "backdrop-blur-sm bg-dld-white/10",
};

const sizeStyles: Record<TagSize, string> = {
  xs: "px-1.5 py-0.5",
  sm: "px-2 py-1",
  md: "px-3 py-1.5",
  lg: "px-8 py-3",
};

export const Tag: React.FC<TagProps> = ({
  label,
  variant = "default",
  size = "sm",
  textVariant = "bodyS",
  className,
  textClassName,
}) => {
  return (
    <div
      className={cn(
        "rounded-full inline-flex items-center justify-center",
        "transition-all duration-200",
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
    >
      <Text variant={textVariant} className={cn("leading-none", textClassName)}>
        {label}
      </Text>
    </div>
  );
};

export default Tag;

