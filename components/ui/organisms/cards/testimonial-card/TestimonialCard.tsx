import React from "react";
import { Text } from "@/components/ui/atoms/typography/Text";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { cn } from "@/utils/utils";
import { TestimonialCardProps } from "./TestimonialCard.types";

export const TestimonialCard: React.FC<TestimonialCardProps> = ({
  avatar,
  name,
  title,
  quote,
  className = "",
}) => {
  return (
    <div
      className={cn(
        "rounded-3xl p-8 flex flex-col items-start justify-between",
        "bg-[linear-gradient(163.34deg,_rgb(var(--dld-violet))_-87.98%,_rgb(var(--dld-black))_162.33%)]",
        className
      )}
    >
      <div>
        <figure className="flex flex-col items-start">
          {/* Avatar */}
          <Avatar
            src={avatar}
            alt={name}
            size="xl"
            variant="hexagon"
            className="mb-2"
          />

          {/* Name and Title */}
          <figcaption className="mb-6">
            <Text variant="h6" className="text-white">
              {name}
            </Text>
            <Text variant="bodyS" className="text-white/80">
              {title}
            </Text>
          </figcaption>
        </figure>
      </div>

      {/* Quote */}
      <Text variant="bodyL" className="text-white/90">
        &ldquo;{quote}&rdquo;
      </Text>
    </div>
  );
};

export default TestimonialCard;

