import React from "react";
import Image from "next/image";
import Text from "@/components/ui/atoms/typography/Text";
import { cn } from "@/utils/utils";

export interface HowItWorksBannerProps {
  // Content
  label: string;
  title: string;
  description?: string;
  
  // Right-side content (flexible!)
  children?: React.ReactNode;
  
  // Styling
  className?: string;
  leftContentClassName?: string;
  backgroundImage?: string;
}

export const HowItWorksBanner: React.FC<HowItWorksBannerProps> = ({
  label,
  title,
  description,
  children,
  className,
  leftContentClassName = "max-w-[410px]",
  backgroundImage = "/images/bg-hiw.webp",
}) => {
  return (
    <div className={cn(
      "relative w-full lg:h-[447px] rounded-2xl overflow-hidden",
      "flex lg:py-12 lg:pl-24 lg:pr-16 px-4 py-8",
      "lg:gap-[88px] gap-8 justify-between lg:flex-row flex-col",
      className
    )}>
      {/* Background Image */}
      <div className="absolute inset-0 z-0">
        <Image
          src={backgroundImage}
          alt="How It Works Banner Background"
          fill
          className="object-cover"
          priority
        />
      </div>
      
      {/* Left Content Container */}
      <div className={cn("flex flex-col justify-center h-full relative z-20", leftContentClassName)}>
        <div className="space-y-4">
          <Text variant="caption" className="text-dld-gold6 uppercase">
            {label}
          </Text>
          <Text variant="h4" className="text-dld-white">
            {title}
          </Text>
          {description && (
            <Text variant="bodyM" className="text-dld-white/80">
              {description}
            </Text>
          )}
        </div>
      </div>
      
      {/* Right Content (flexible - any component!) */}
      {children && (
        <div className="relative z-20 self-center lg:w-auto w-full">
          {children}
        </div>
      )}
    </div>
  );
};

export default HowItWorksBanner;

