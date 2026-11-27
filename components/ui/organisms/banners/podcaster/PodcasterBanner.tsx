import React from "react";
import Image from "next/image";
import Text from "@/components/ui/atoms/typography/Text";
import { Button } from "@/components/ui/atoms/button/Button";
import { cn } from "utils/utils";
import { Grid } from "@/components/ui/atoms/grid/Grid";
import Link from "next/link";
import { PodcasterBannerProps } from "./PodcasterBanner.types";

export const PodcasterBanner: React.FC<PodcasterBannerProps> = ({ 
  kicker,
  title,
  description,
  primaryButton,
  secondaryButton,
  className 
}) => {
  return (
    <Grid className={cn("relative w-full lg:h-[486px] rounded-2xl overflow-hidden p-10 text-center lg:text-left", className)}>
      {/* Mobile: Violet gradient background */}
      <div className="absolute inset-0 bg-gradient-to-r from-dld-violetDark via-dld-violetMid to-dld-violetLight md:hidden" />
      
      {/* Desktop: Background image */}
      <Image 
        src="/banners/podcasters_banner.png" 
        alt="Podcaster Banner" 
        fill 
        className="object-cover hidden md:block" 
      />
      
      {/* Content Container */}
      <div className="relative z-10 h-full flex flex-col justify-center lg:px-8 md:col-start-6 md:col-end-13 col-span-2">
          {/* Kicker Label */}
          {kicker && (
            <Text variant="caption" className="text-dld-gold6 uppercase tracking-wider mb-4">
              {kicker}
            </Text>
          )}
          
          {/* Main Heading */}
          <Text variant="h3" className="text-white mb-4">
            {title}
          </Text>

          {/* Description */}
          <Text variant="subheadline" className="text-dld-white/80 mb-8">
            {description}
          </Text>

          {/* Call-to-Action Buttons */}
          <div className="flex flex-col gap-2 lg:flex-row lg:gap-2">
            <Button 
              variant={primaryButton.variant || "primaryDark"}
              size="lg"
              className="lg:max-w-[255px] lg:flex-1 w-full"
              asChild
            >
              <Link 
                href={primaryButton.url}
                {...(primaryButton.openInNewTab && { target: "_blank", rel: "noopener noreferrer" })}
              >
                {primaryButton.text}
              </Link>
            </Button>
            {secondaryButton && (
              <Button
                variant={secondaryButton.variant || "secondary"}
                size="lg"
                className="text-dld-white/80 lg:max-w-[180px] lg:flex-1 w-full"
                asChild
              >
                <Link 
                  href={secondaryButton.url}
                  {...(secondaryButton.openInNewTab && { target: "_blank", rel: "noopener noreferrer" })}
                >
                  {secondaryButton.text}
                </Link>
              </Button>
            )}
          </div>
        </div>
    </Grid>
  );
};

export default PodcasterBanner;
