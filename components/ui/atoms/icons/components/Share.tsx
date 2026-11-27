import * as React from "react";

export const Share = React.forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  (props, ref) => {
    const gradientId = React.useId();
    
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width="22"
        height="14"
        fill="none"
        viewBox="0 0 22 14"
        {...props}
      >
        <path
          stroke={`url(#${gradientId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          d="m1 4 3-3m0 0 3 3M4 1v10a2 2 0 0 0 2 2h6m9-3-3 3m0 0-3-3m3 3V3a2 2 0 0 0-2-2h-6"
        />
        <defs>
          <linearGradient id={gradientId} x1="-3.5" x2="21" y1="7" y2="7" gradientUnits="userSpaceOnUse">
            <stop stopColor="#947845" />
            <stop offset=".5" stopColor="#ffcc5f" />
            <stop offset=".75" stopColor="#e0c995" />
            <stop offset="1" stopColor="#fff" />
          </linearGradient>
        </defs>
      </svg>
    );
  }
);
Share.displayName = "Share";

export default Share;
