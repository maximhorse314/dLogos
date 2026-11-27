import React from "react";
import Link from "next/link";
import Image from "next/image";
import { Grid } from "@/components/ui/atoms/grid/Grid";
import { Text } from "@/components/ui/atoms/typography/Text";
import { Button } from "@/components/ui/atoms/button/Button";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { cn } from "@/utils/utils";
import {
  FeaturesBannerProps,
  FeatureItem,
} from "./FeaturesBanner.types";

export const FeaturesBanner: React.FC<FeaturesBannerProps> = ({
  title,
  features,
  ctaButton,
  backgroundImage = "/images/purple_bg.png",
  className = "",
}) => {
  return (
    <div
      className={cn(
        "w-full rounded-[47px] py-16 lg:py-20 relative overflow-hidden",
        className
      )}
    >
      {/* Background Image */}
      <div className="absolute inset-0 z-0">
        <Image
          src={backgroundImage}
          alt=""
          fill
          className="object-cover"
          priority
        />
      </div>

      <Grid width="full" className="relative z-10">
        {/* Title */}
        <div className="md:col-span-12 col-span-2 text-center mb-16 lg:mb-20">
          <Text as="h2" variant="h3" className="text-white">
            {title}
          </Text>
        </div>

        {/* Features Grid */}
        <div className="md:col-span-12 col-span-2 grid grid-cols-1 md:grid-cols-[repeat(2,280px)] lg:grid-cols-[repeat(3,280px)] gap-8 md:gap-12 lg:gap-20 mb-16 justify-center justify-items-center">
          {features.map((feature, index) => (
            <FeatureCard key={index} feature={feature} />
          ))}
        </div>

        {/* CTA Button */}
        {ctaButton && (
          <div className="md:col-span-12 col-span-2 flex justify-center">
            <Button
              variant={ctaButton.variant || "primary"}
              size="lg"
              className="min-w-[200px]"
              asChild
            >
              <Link
                href={ctaButton.url}
                target={ctaButton.openInNewTab ? "_blank" : undefined}
                rel={ctaButton.openInNewTab ? "noopener noreferrer" : undefined}
                onClick={ctaButton.onClick}
              >
                {ctaButton.text}
              </Link>
            </Button>
          </div>
        )}
      </Grid>
    </div>
  );
};

const FeatureCard: React.FC<{ feature: FeatureItem }> = ({ feature }) => {
  return (
    <div className="flex flex-col items-center text-center w-full max-w-[280px]">
      {/* Icon */}
      <div className="w-20 h-20 rounded-[24px] bg-dld-darkGrey flex items-center justify-center mb-8">
        <Icon variant={feature.icon} className="w-10 h-10 lg:w-12 lg:h-12 text-dld-amber" />
      </div>

      {/* Title with Step Number */}
      <Text variant="h5" className="text-white mb-4">
        {feature.step && `${feature.step}. `}
        {feature.title}
      </Text>

      {/* Description */}
      <Text variant="bodyM" className="text-white/80">
        {feature.description}
      </Text>
    </div>
  );
};

export default FeaturesBanner;

