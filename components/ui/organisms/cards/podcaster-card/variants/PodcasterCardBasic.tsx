import * as React from "react";
import Image from "next/image";
import { cn } from "@/utils/utils";
import Text from "@/components/ui/atoms/typography/Text";
import { PodcasterCardProps } from "../PodcasterCard.types";

export interface PodcasterCardBasicProps extends Omit<PodcasterCardProps, "variant"> {}

export const PodcasterCardBasic: React.FC<PodcasterCardBasicProps> = ({
  title,
  image,
  caption,
  className,
  onClick,
  enableHover = true,
  captionClassName,
  titleClassName,
  imageClassName,
}) => {
  return (
    <div
      className={cn("flex flex-col items-center justify-center w-[144px] min-w-[144px] min-h-[154px] rounded-2xl",
        onClick && "cursor-pointer",
        enableHover && "hover:bg-white/10 p-2",
        className,
      )}
      onClick={onClick}
    >
      <figure className="flex flex-col items-center">
        <div className={cn("relative size-16", imageClassName)}>
          <Image
            src={image.src}
            alt={image.alt}
            fill
            className={cn("object-cover rounded-sm")}
            sizes="64px"
          />
        </div>
        <figcaption className="flex flex-col items-center mt-2">
          {/* Name */}
          <Text variant="h7" className={cn("text-center text-dld-white/80", titleClassName)}>
            {title}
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

export default PodcasterCardBasic;

