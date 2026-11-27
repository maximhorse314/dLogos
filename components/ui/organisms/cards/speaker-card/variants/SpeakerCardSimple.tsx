import * as React from "react";
import Image from "next/image";
import { cn } from "utils/utils";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { BaseSpeakerCardProps } from "../SpeakerCard.types";
import { getSizeClass, getSizeValues } from "../utils/imageSizeClasses";

export interface SpeakerCardSimpleProps extends Pick<BaseSpeakerCardProps, "primaryImage" | "secondaryTitle" | "secondaryImage" | "className"> {}

export const SpeakerCardSimple: React.FC<SpeakerCardSimpleProps> = ({
  primaryImage,
  secondaryTitle,
  secondaryImage,
  className,
}) => {
  const primarySizeClass = getSizeClass(primaryImage.size, "md");
  const primarySizeValues = getSizeValues(primaryImage.size, "md");
  const secondarySizeClass = getSizeClass(secondaryImage.size, "lg");
  const secondarySizeValues = getSizeValues(secondaryImage.size, "lg");

  return (
    <div className={cn(
      "flex items-center justify-center gap-4",
      className
    )}>
      {/* Primary Image (Speaker) */}
      <div className="relative">
        <div 
          className={cn(
            "rounded-full overflow-hidden relative after:absolute after:inset-0 after:bg-gradient-to-r after:from-dld-gold1 after:via-dld-gold2 after:to-dld-gold3 after:p-[2px] after:[mask:linear-gradient(rgb(var(--dld-white))_0_0)_content-box,linear-gradient(rgb(var(--dld-white))_0_0)] after:![mask-composite:exclude] after:rounded-full p-[5px]",
            primarySizeClass
          )}
        >
          <Image
            src={primaryImage.src}
            alt={primaryImage.alt}
            width={primarySizeValues.width}
            height={primarySizeValues.height}
            className="w-full h-full object-cover rounded-full"
          />
        </div>
      </div>

      {/* Arrow Separator */}
      <div className="flex items-center">
        <Icon variant="doubleRightArrow" className="w-6 h-6 text-dld-white/60" />
      </div>

      {/* Secondary Image (Media/Podcast) */}
      <div className="relative">
        <div 
          className={cn(
            "rounded-lg overflow-hidden",
            secondarySizeClass
          )}
        >
          <Image
            src={secondaryImage.src}
            alt={secondaryTitle}
            width={secondarySizeValues.width}
            height={secondarySizeValues.height}
            className="w-full h-full object-cover"
          />
        </div>
      </div>
    </div>
  );
};

export default SpeakerCardSimple;
