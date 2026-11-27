import * as React from "react";
import { cn } from "@/utils/utils";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import Text from "@/components/ui/atoms/typography/Text";
import { SpeakerCardBasicProps as SpeakerCardBasicPropsType } from "../SpeakerCard.types";

export interface SpeakerCardBasicProps extends Omit<SpeakerCardBasicPropsType, "variant"> {}

export const SpeakerCardBasic: React.FC<SpeakerCardBasicProps> = ({
  name,
  caption,
  imageSrc,
  imageAlt,
  avatarSize = "xl",
  className,
  onClick,
  enableHover = true,
  captionClassName,
  nameClassName,
}) => {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center w-[144px] min-w-[144px] min-h-[154px] rounded-2xl ",
        onClick && "cursor-pointer",
        enableHover && "hover:bg-white/10 p-2",
        className
      )}
      onClick={onClick}
    >
      <figure className="flex flex-col items-center">
        {/* Avatar Image */}
        <Avatar
          src={imageSrc}
          alt={imageAlt}
          size={avatarSize}
          variant="circle"
          clickable={!!onClick}
        />

        <figcaption className="flex flex-col items-center mt-2">
          {/* Name */}
          <Text variant="h7" className={cn("text-center text-dld-white/80", nameClassName)}>
            {name}
          </Text>

          {/* Caption */}
          {caption && (
            <Text
              variant="bodyXS"
              className={cn("text-center text-dld-white/60 mt-1", captionClassName)}
            >
              {caption}
            </Text>
          )}
        </figcaption>
      </figure>
    </div>
  );
};

export default SpeakerCardBasic;

