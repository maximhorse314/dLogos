import React from "react";
import { Tag, TagVariant, TagSize } from "@/components/ui/atoms/tag/Tag";
import { cn } from "@/utils/utils";

export type TagGroupLayout = "horizontal" | "wrap";
export type TagGroupAlignment = "start" | "center" | "end";

export interface TagGroupProps {
  tags: string[];
  variant?: TagVariant;
  size?: TagSize;
  layout?: TagGroupLayout;
  alignment?: TagGroupAlignment;
  maxVisible?: number;
  className?: string;
}

export const TagGroup: React.FC<TagGroupProps> = ({
  tags,
  variant = "default",
  size = "sm",
  layout = "wrap",
  alignment = "start",
  maxVisible,
  className,
}) => {
  const visibleTags = maxVisible ? tags.slice(0, maxVisible) : tags;
  const remainingCount = maxVisible && tags.length > maxVisible ? tags.length - maxVisible : 0;

  const alignmentStyles = {
    start: "justify-start",
    center: "justify-center",
    end: "justify-end",
  };

  const layoutStyles = {
    horizontal: "flex-nowrap overflow-x-auto",
    wrap: "flex-wrap",
  };

  return (
    <div
      className={cn(
        "flex gap-1",
        alignmentStyles[alignment],
        layoutStyles[layout],
        className
      )}
    >
      {visibleTags.map((tag, index) => (
        <Tag key={index} label={tag} variant={variant} size={size} />
      ))}
      {remainingCount > 0 && (
        <Tag
          label={`+${remainingCount}`}
          variant={variant}
          size={size}
        />
      )}
    </div>
  );
};

export default TagGroup;

