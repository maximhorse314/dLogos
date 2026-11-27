import * as React from "react";

export const Trending = React.forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  (props, ref) => {
    const gradientId = React.useId();
    
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="21"
        fill="none"
        viewBox="0 0 16 21"
        {...props}
      >
        <path
          stroke={`url(#${gradientId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.5"
          d="M8 1q1 4 4 6.5t3 5.5a7 7 0 1 1-14 0 5 5 0 0 1 1-3 2.5 2.5 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"
        />
        <defs>
          <linearGradient id={gradientId} x1="-2.461" x2="17.994" y1="10.5" y2="10.5" gradientUnits="userSpaceOnUse">
            <stop stopColor="#947845" />
            <stop offset=".4" stopColor="#ffcc5f" />
            <stop offset=".7" stopColor="#e0c995" />
            <stop offset=".9" stopColor="#fff" />
          </linearGradient>
        </defs>
      </svg>
    );
  }
);
Trending.displayName = "Trending";

export default Trending;
