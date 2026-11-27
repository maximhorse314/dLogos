import React from "react";
import { IconProps } from "../Icon";

export const Crown: React.FC<IconProps> = ({ className }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="21"
      height="19"
      fill="none"
      viewBox="0 0 21 19"
      className={className}
    >
      <path
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.497 18.493h14M10.06.759a.5.5 0 0 1 .875 0l2.952 5.604a1 1 0 0 0 1.516.294l4.277-3.664a.5.5 0 0 1 .799.519l-2.834 10.246a1 1 0 0 1-.956.734H4.307a1 1 0 0 1-.957-.734L.517 3.513a.5.5 0 0 1 .798-.52l4.276 3.665a1 1 0 0 0 1.516-.294z"
      />
    </svg>
  );
};

