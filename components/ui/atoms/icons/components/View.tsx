import * as React from "react";

export const View = React.forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  (props, ref) => {
    const gradientIdA = React.useId();
    const gradientIdB = React.useId();
    
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width="22"
        height="16"
        fill="none"
        viewBox="0 0 22 16"
        {...props}
      >
        <path
          stroke={`url(#${gradientIdA})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M1.063 8.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"
        />
        <path
          stroke={`url(#${gradientIdB})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M11 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6"
        />
        <defs>
          <linearGradient id={gradientIdA} x1="-2" x2="22.5" y1="9" y2="9" gradientUnits="userSpaceOnUse">
            <stop stopColor="#947845" />
            <stop offset=".5" stopColor="#ffcc5f" />
            <stop offset=".75" stopColor="#e0c995" />
            <stop offset="1" stopColor="#fff" />
          </linearGradient>
          <linearGradient id={gradientIdB} x1="-2" x2="22.5" y1="9" y2="9" gradientUnits="userSpaceOnUse">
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
View.displayName = "View";

export default View;
