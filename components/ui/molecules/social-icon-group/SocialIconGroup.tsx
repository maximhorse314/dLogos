import React from "react";
import { cn } from "@/utils/utils";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { SocialIconGroupProps } from "./SocialIconGroup.types";

export const SocialIconGroup: React.FC<SocialIconGroupProps> = ({
  icons,
  className,
}) => {
  return (
    <div className={cn("flex items-center gap-4 justify-center", className)}>
      {icons.map((icon, index) => (
        <div
          key={index}
          className="flex flex-col items-center gap-2"
          title={icon.label}
        >
          <Icon variant={icon.variant} className="w-8 h-8" />
          {icon.label && (
            <span className="text-xs text-dld-white/60 uppercase">
              {icon.label}
            </span>
          )}
        </div>
      ))}
    </div>
  );
};

export default SocialIconGroup;

