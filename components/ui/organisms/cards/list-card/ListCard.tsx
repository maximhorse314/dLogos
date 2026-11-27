import React from "react";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { cn } from "@/utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { ListCardProps } from "./ListCard.types";

// Re-export the type for convenience
export type { ListCardProps } from "./ListCard.types";

export const ListCard: React.FC<ListCardProps> = ({
  title,
  caption,
  subtitle,
  titleIcon,
  titleIconClassName,
  titleIconColorClassName,
  items,
  itemIcon,
  variant = "default",
  itemSpacing = "comfortable",
  className,
  titleContainerClassName,
}) => {
  // Spacing classes based on itemSpacing prop
  const spacingClasses = {
    tight: "space-y-3",
    comfortable: "space-y-6",
    relaxed: "space-y-4",
  };

  // Variant styles
  const variantClasses = {
    default: "bg-white dark:bg-dld-darkGrey border border-gray-200 dark:border-dld-white/10",
    outlined: "bg-transparent border-2 border-gray-300 dark:border-dld-white/30",
    minimal: "bg-transparent",
  };

  return (
    <div
      className={cn(
        "rounded-2xl p-8 flex flex-col",
        variantClasses[variant],
        className
      )}
    >
      {/* Header: Icon + Title/Caption */}
      <div className={cn("flex items-center gap-4 mb-4", titleContainerClassName)}>
        {titleIcon && (
          <div
            className={cn(
              "flex-shrink-0 w-12 h-12 rounded-full flex items-center justify-center",
              titleIconClassName || "bg-dld-grey"
            )}
          >
            <Icon
              variant={titleIcon}
              className={cn("w-5 h-5", titleIconColorClassName || "text-dld-white")}
            />
          </div>
        )}
        <div>
          <Text
            variant="h4"
            className="text-gray-900 dark:text-white"
          >
            {title}
          </Text>
          {caption && (
            <Text
              variant="bodyS"
              className="text-gray-500 dark:text-white/40 mt-0.5"
            >
              {caption}
            </Text>
          )}
        </div>
      </div>

      {/* Subtitle */}
      {subtitle && (
        <Text
          variant="bodyM"
          className="text-gray-700 dark:text-white/60 mb-8"
        >
          {subtitle}
        </Text>
      )}

      {/* List Items */}
      <ul className={cn("list-none mt-auto", spacingClasses[itemSpacing])}>
        {items.map((item, index) => (
          <li key={index} className="flex items-start gap-3">
            {itemIcon && (
              <div className="flex-shrink-0 mt-0.5">
                <Icon
                  variant={itemIcon}
                  className="w-5 h-5 text-gray-600 dark:text-dld-white/80"
                />
              </div>
            )}
            <Text
              variant="bodyS"
              className="text-gray-600 dark:text-white/55 flex-1 leading-relaxed"
            >
              {item}
            </Text>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default ListCard;
