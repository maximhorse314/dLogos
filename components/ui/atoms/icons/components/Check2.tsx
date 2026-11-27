import * as React from "react";

export const Check2 = React.forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  (props, ref) => {
    const gradientId = React.useId();
    
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width="18"
        height="13"
        fill="none"
        viewBox="0 0 18 13"
        {...props}
      >
        <path
          stroke={`url(#${gradientId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.5"
          d="m1 6.5 5.333 5L17 1.5"
        />
        <defs>
          <linearGradient id={gradientId} x1="-49.487" x2="36.911" y1="12.5" y2="11.362" gradientUnits="userSpaceOnUse">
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
Check2.displayName = "Check2";

export default Check2;
