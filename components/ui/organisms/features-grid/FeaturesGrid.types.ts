import { ReactNode } from "react";

export interface FeaturesGridProps {
  title?: string;
  subtitle?: string;
  features: Array<ReactNode>;
  className?: string;
}

