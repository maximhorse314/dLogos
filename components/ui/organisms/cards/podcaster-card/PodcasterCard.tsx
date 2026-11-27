import * as React from "react";
import { PodcasterCardBasic, PodcasterCardBasicProps } from "./variants/PodcasterCardBasic";
import { PodcasterCardStandard, PodcasterCardStandardProps } from "./variants/PodcasterCardStandard";
import { PodcasterCardProps } from "./PodcasterCard.types";

// Re-export the type for convenience
export type { PodcasterCardProps } from "./PodcasterCard.types";

export const PodcasterCard: React.FC<PodcasterCardProps> = (props) => {
  const { variant = "standard", ...restProps } = props;

  if (variant === "basic") {
    return <PodcasterCardBasic {...(restProps as PodcasterCardBasicProps)} />;
  }

  return <PodcasterCardStandard {...(restProps as PodcasterCardStandardProps)} variant={variant} />;
};

export default PodcasterCard;
