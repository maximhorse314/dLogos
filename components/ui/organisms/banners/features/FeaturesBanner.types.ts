export interface FeatureItem {
  icon: string;
  title: string | React.ReactNode;
  description: string | React.ReactNode;
  step?: number;
}

export interface FeaturesBannerButton {
  text: string;
  url: string;
  variant?: "primary" | "secondary" | "primaryDark";
  openInNewTab?: boolean;
  onClick?: (e: React.MouseEvent) => void;
}

export interface FeaturesBannerProps {
  title: string | React.ReactNode;
  features: FeatureItem[];
  ctaButton?: FeaturesBannerButton;
  backgroundClassName?: string;
  backgroundImage?: string;
  className?: string;
}

