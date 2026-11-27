import React from "react";
import Text from "@/components/ui/atoms/typography/Text";
import Button from "@/components/ui/atoms/button/Button";
import { cn } from "@/utils/utils";
import { Link } from "@/components/ui/atoms/typography/Link";

export interface HeroAction {
  label: string;
  url?: string;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "primaryDark";
  openInNewTab?: boolean;
}

export interface HeroProps {
  // Content
  title: string | React.ReactNode;
  subtitle?: string | React.ReactNode;
  
  // Actions
  actions?: {
    primary?: HeroAction;
    secondary?: HeroAction;
  };
  
  // Right side content (carousel, image, video, form, etc.)
  children?: React.ReactNode;
  
  // Layout
  layout?: "standard" | "compact" | "wide" | "centered";
  contentAlign?: "left" | "center";
  reverseOnMobile?: boolean;
  
  // Styling
  className?: string;
  titleClassName?: string;
  subtitleClassName?: string;
  leftColumnClassName?: string;
}

export const Hero: React.FC<HeroProps> = ({
  title,
  subtitle,
  actions,
  children,
  layout = "standard",
  contentAlign = "left",
  reverseOnMobile = false,
  className,
  titleClassName,
  subtitleClassName,
  leftColumnClassName
}) => {
  // Centered layout (no children, centered content)
  if (layout === "centered") {
    return (
      <div className={cn("flex flex-col items-center justify-center gap-8 text-center", className)}>
        <Text variant="h1" className={cn("text-dld-white", titleClassName)}>
          {title}
        </Text>

        {subtitle && (
          <Text variant="bodyL" className="text-dld-white/80 max-w-2xl">
            {subtitle}
          </Text>
        )}

        {actions && (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 w-full sm:w-auto">
            {actions.primary && (
              actions.primary.onClick ? (
                <Button
                  variant={actions.primary.variant || "primary"}
                  className="w-full sm:w-auto min-w-[246px]"
                  onClick={actions.primary.onClick}
                >
                  {actions.primary.label}
                </Button>
              ) : (
                <Button asChild variant={actions.primary.variant || "primary"} className="w-full sm:w-auto min-w-[246px]">
                  <Link
                    href={actions.primary.url!}
                    external={actions.primary.openInNewTab}
                  >
                    {actions.primary.label}
                  </Link>
                </Button>
              )
            )}
            {actions.secondary && (
              actions.secondary.onClick ? (
                <Button
                  variant={actions.secondary.variant || "secondary"}
                  className="w-full sm:w-auto min-w-[246px]"
                  onClick={actions.secondary.onClick}
                >
                  {actions.secondary.label}
                </Button>
              ) : (
                <Button asChild variant={actions.secondary.variant || "secondary"} className="w-full sm:w-auto min-w-[246px]">
                  <Link
                    href={actions.secondary.url!}
                    external={actions.secondary.openInNewTab}
                  >
                    {actions.secondary.label}
                  </Link>
                </Button>
              )
            )}
          </div>
        )}
      </div>
    );
  }

  // Standard layout with optional right-side content
  return (
    <div className={cn(
      "flex flex-col md:flex-row md:justify-between md:items-center gap-8 md:gap-12",
      reverseOnMobile && "flex-col-reverse",
      className
    )}>
      {/* Left Column - Text and Buttons */}
      <div className={cn("flex flex-col gap-8 items-center md:items-start md:flex-[45%]", leftColumnClassName)}>
        <Text 
          variant="h1" 
          className={cn(
            "text-dld-white text-center",
            contentAlign === "left" && "lg:text-left"
          , titleClassName)}
        >
          {title}
        </Text>

        {subtitle && (
          <Text 
            variant="bodyL" 
            className={cn(
              "text-dld-white/80 text-center max-w-lg",
              contentAlign === "left" && "lg:text-left"
            , subtitleClassName)}
          >
            {subtitle}
          </Text>
        )}

        {/* Mobile: Show children between text and buttons */}
        {children && (
          <div className="flex justify-center md:hidden w-full">
            {children}
          </div>
        )}

        {/* Action Buttons */}
        {actions && (
          <div className="flex lg:flex-row flex-col lg:items-center lg:justify-center items-center justify-between gap-4 lg:gap-2 w-full lg:w-auto">
            {actions.primary && (
              actions.primary.onClick ? (
                <Button
                  variant={actions.primary.variant || "primary"}
                  className="w-full xl:min-w-[246px]"
                  onClick={actions.primary.onClick}
                >
                  {actions.primary.label}
                </Button>
              ) : (
                <Button asChild variant={actions.primary.variant || "primary"} className="w-full xl:min-w-[246px]">
                  <Link href={actions.primary.url!} linkClassName="w-full">
                    {actions.primary.label}
                  </Link>
                </Button>
              )
            )}
            {actions.secondary && (
              actions.secondary.onClick ? (
                <Button
                  variant={actions.secondary.variant || "secondary"}
                  className="w-full xl:min-w-[246px]"
                  onClick={actions.secondary.onClick}
                >
                  {actions.secondary.label}
                </Button>
              ) : (
                <Button asChild variant={actions.secondary.variant || "secondary"} className="w-full xl:min-w-[246px]">
                  <Link href={actions.secondary.url!} linkClassName="w-full">
                    {actions.secondary.label}
                  </Link>
                </Button>
              )
            )}
          </div>
        )}
      </div>

      {/* Right Column - ANY content (Desktop only) */}
      {children && (
        <div className="hidden md:flex justify-center md:flex-[55%] md:pt-5">
          {children}
        </div>
      )}
    </div>
  );
};

export default Hero;
