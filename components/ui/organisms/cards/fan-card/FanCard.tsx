import React from "react";
import Image from "next/image";
import Text from "@/components/ui/atoms/typography/Text";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { TagGroup } from "@/components/ui/molecules/tag-group";
import { cn } from "@/utils/utils";
import { FanCardProps } from "./FanCard.types";

// Re-export types for convenience
export type { FanCardProps, FanStats, FanSuccess } from "./FanCard.types";

export const FanCard: React.FC<FanCardProps> = ({
  username,
  title,
  since,
  avatar,
  stats,
  badges,
  latestSuccess,
  className,
}) => {
  // Extract numeric size from string format or use default
  const getNumericSize = (size?: string, defaultSize: number = 80): number => {
    if (!size) return defaultSize;
    // Extract numeric value from Tailwind arbitrary format (e.g., "size-[80px]" -> 80)
    const match = size.match(/\[(\d+)px\]/);
    if (match) return parseInt(match[1], 10);
    // If it's a token, map to numeric values
    const tokenMap: Record<string, number> = {
      xs: 48, sm: 64, md: 80, lg: 96, xl: 112, "2xl": 144, "3xl": 160,
    };
    return tokenMap[size] || defaultSize;
  };

  const avatarSize = getNumericSize(avatar.size, 80);

  return (
    <div className={cn(
      "lg:w-[353px] w-full flex-shrink-0 relative",
      "rounded-2xl border border-dld-white/50 backdrop-blur-sm bg-dld-white/10",
      "p-4 flex flex-col justify-between",
      className
    )}>
      <div className="flex flex-col items-center text-center">
        <figure className="flex flex-col items-center">
          {/* Avatar */}
          <div className="w-20 h-20 rounded-full overflow-hidden mb-3">
            <Image
              src={avatar.src}
              alt={avatar.alt}
              width={avatarSize}
              height={avatarSize}
              className="w-full h-full object-cover"
            />
          </div>
          
          <figcaption className="flex flex-col items-center">
            {/* Username and Title */}
            <Text variant="h5" className="text-dld-white mb-1">
              @{username}
            </Text>
            <Text variant="bodyM" className="text-dld-white/80 mb-2">
              {title} · Since {since}
            </Text>
          </figcaption>
        </figure>
        
        {/* Stats */}
        <div className="flex gap-4 mb-3">
          <div className="flex items-center gap-1">
            <Icon variant="award" className="w-4 h-4 text-dld-white" />
            <Text variant="bodyM" className="text-dld-white">{stats.medals}</Text>
          </div>
          <div className="flex items-center gap-1">
            <Icon variant="star" className="w-4 h-4 text-dld-white" />
            <Text variant="bodyM" className="text-dld-white">{stats.rating}</Text>
          </div>
          <div className="flex items-center gap-1">
            <Icon variant="view" className="w-4 h-4 text-dld-white" />
            <Text variant="bodyM" className="text-dld-white">{stats.views}</Text>
          </div>
        </div>
        
        {/* Badges */}
        <div className="mb-3 px-2 w-full">
          <TagGroup
            tags={badges}
            variant="default"
            size="sm"
            layout="wrap"
            alignment="center"
          />
        </div>
        
        {/* Latest Success */}
        <div className="backdrop-blur-sm bg-dld-white/10 rounded-2xl px-4 py-6 w-full">
          <div className="flex justify-between items-start mb-2">
            <div className="flex items-center gap-1">
              <Icon variant="check2" className="w-3 h-3 text-dld-white" />
              <Text variant="bodyS" className="text-dld-white font-semibold">
                LATEST SUCCESS
              </Text>
            </div>
            <Text variant="bodyS" className="text-dld-white/80">
              {latestSuccess.timeAgo}
            </Text>
          </div>
          <Text variant="bodyM" className="text-dld-white">
            {latestSuccess.title}
          </Text>
        </div>
      </div>
    </div>
  );
};

export default FanCard;

