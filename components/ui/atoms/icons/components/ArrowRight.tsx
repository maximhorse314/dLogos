import * as React from "react";

export const ArrowRight = React.forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  (props, ref) => {
    // Generate unique gradient ID for each instance
    const gradientId = React.useId();
    
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="8"
        height="13"
        fill="none"
        viewBox="0 0 8 13"
        ref={ref}
        {...props}
      >
        <path
          stroke={`url(#${gradientId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.5"
          d="m.362.345 6 6.316-6 5.684"
        />
        <defs>
          <linearGradient
            id={gradientId}
            x1="-1.121"
            x2="7.646"
            y1="6.345"
            y2="6.345"
            gradientUnits="userSpaceOnUse"
          >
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
ArrowRight.displayName = "ArrowRight";

export default ArrowRight;

